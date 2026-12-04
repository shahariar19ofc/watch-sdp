import { z } from "zod";
import type { Tx } from "./database.ts";
import type { Actor } from "./identity.ts";
import { audit, available } from "./commerce.ts";
import { can, id, requireThat, type Row } from "./security.ts";

const models =
  " FROM products p JOIN brands b ON b.id=p.brand_id JOIN categories c ON c.id=p.category_id ";
const kindSchema = z.enum(["span", "thickness"]);

export async function fitCatalogue(t: Tx, a: Actor) {
  return t.q(
    `SELECT p.id,p.slug,p.sku,p.name,p.name_bn,p.images,p.specs->>'Size' AS size,b.name AS brand,
    coalesce((SELECT jsonb_object_agg(m.kind,m.mm) FROM watch_measurements m WHERE m.product_id=p.id),'{}') AS measures,
    ARRAY(SELECT r.kind FROM measurement_requests r WHERE r.product_id=p.id AND r.owner=$1) AS requested
    ${models} WHERE ${available} ORDER BY p.featured DESC,p.name`,
    [a.owner],
  );
}

export async function measurementDesk(t: Tx, a: Actor) {
  requireThat(can(a.user, "products.manage"), "Product access required.", 403);
  return t.q(`SELECT p.id,p.name,p.sku,v.kind,m.mm::float AS mm,count(r.owner)::int AS requests
    ${models} CROSS JOIN (VALUES ('span'),('thickness')) v(kind)
    LEFT JOIN watch_measurements m ON m.product_id=p.id AND m.kind=v.kind
    LEFT JOIN measurement_requests r ON r.product_id=p.id AND r.kind=v.kind
    WHERE ${available} GROUP BY p.id,v.kind,m.mm ORDER BY count(r.owner) DESC,p.name,v.kind`);
}

export async function measurementAction(
  t: Tx,
  a: Actor,
  action: string,
  b: Row,
) {
  const publish = action === "measurement.publish";
  if (publish)
    requireThat(
      can(a.user, "products.manage"),
      "Product access required.",
      403,
    );
  const pid = id.parse(b.id),
    kind = kindSchema.parse(b.kind);
  requireThat(
    await t.one(
      "SELECT p.id" +
        models +
        " WHERE " +
        available +
        " AND p.id=$1 FOR UPDATE OF p",
      [pid],
    ),
    "Watch unavailable.",
    404,
  );
  if (publish) {
    const limit = kind === "span" ? 100 : 50;
    const mm = z.coerce.number().min(1).max(limit).multipleOf(0.1).parse(b.mm);
    await t.q(
      `INSERT INTO watch_measurements(product_id,kind,mm) VALUES($1,$2,$3)
      ON CONFLICT(product_id,kind) DO UPDATE SET mm=excluded.mm,updated_at=now()`,
      [pid, kind, mm],
    );
    await t.q(
      "DELETE FROM measurement_requests WHERE product_id=$1 AND kind=$2",
      [pid, kind],
    );
    await audit(t, a, "Watch measured", pid, kind + " " + mm + " mm");
    return { message: "Measurement published." };
  }
  if (
    await t.one(
      "SELECT 1 FROM watch_measurements WHERE product_id=$1 AND kind=$2",
      [pid, kind],
    )
  )
    return { message: "This measurement is now available." };
  await t.q(
    "INSERT INTO measurement_requests(product_id,kind,owner) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
    [pid, kind, a.owner],
  );
  return { message: "Measurement requested." };
}

export async function giftPage(t: Tx, a: Actor, pollId?: string): Promise<Row> {
  if (!pollId)
    return {
      choices: await t.q(
        "SELECT p.id,p.name,p.name_bn,p.images,p.slug,b.name AS brand" +
          models +
          " WHERE " +
          available +
          " ORDER BY p.name",
      ),
      mine: await t.q(
        `SELECT g.id,g.created_at,(SELECT count(*)::int FROM gift_votes v WHERE v.poll_id=g.id) AS votes,
      (SELECT string_agg(p.name,' / ' ORDER BY c.position) FROM gift_choices c JOIN products p ON p.id=c.product_id WHERE c.poll_id=g.id) AS label
      FROM gift_polls g WHERE g.owner=$1 ORDER BY g.created_at DESC`,
        [a.owner],
      ),
    };
  requireThat(id.safeParse(pollId).success, "Shortlist not found.", 404);
  const poll = await t.one("SELECT owner FROM gift_polls WHERE id=$1", [
    pollId,
  ]);
  requireThat(poll, "Shortlist not found.", 404);
  const creator = poll.owner === a.owner;
  const choices = await t.q(
    `SELECT p.id,p.name,p.name_bn,p.slug,p.images,b.name AS brand,
    (${available} AND p.stock>0) AS in_stock,
    CASE WHEN $2::boolean THEN (SELECT count(*)::int FROM gift_votes v WHERE v.poll_id=cg.poll_id AND v.product_id=p.id) END AS votes
    ${models} JOIN gift_choices cg ON cg.product_id=p.id WHERE cg.poll_id=$1 ORDER BY cg.position`,
    [pollId, creator],
  );
  const vote = await t.one(
    "SELECT product_id FROM gift_votes WHERE poll_id=$1 AND voter=$2",
    [pollId, a.owner],
  );
  return { creator, choices, vote: vote?.product_id || null, pollId };
}

export async function giftAction(t: Tx, a: Actor, action: string, b: Row) {
  if (action === "gift.create") {
    const ids = z.array(id).min(2).max(4).parse(b.ids),
      key = id.parse(b.key);
    requireThat(new Set(ids).size === ids.length, "Choose different watches.");
    const previous = await t.one(
      "SELECT id FROM gift_polls WHERE owner=$1 AND request_key=$2",
      [a.owner, key],
    );
    if (previous) return { redirect: "/gift-vote/" + previous.id };
    const watches = await t.q(
      "SELECT p.id" +
        models +
        " WHERE " +
        available +
        " AND p.id=ANY($1::uuid[]) FOR SHARE OF p",
      [ids],
    );
    requireThat(
      watches.length === ids.length,
      "A selected watch is unavailable.",
    );
    const poll = await t.one(
      `INSERT INTO gift_polls(owner,request_key) VALUES($1,$2)
      ON CONFLICT(owner,request_key) DO NOTHING RETURNING id`,
      [a.owner, key],
    );
    if (!poll) {
      const existing = await t.one(
        "SELECT id FROM gift_polls WHERE owner=$1 AND request_key=$2",
        [a.owner, key],
      );
      return { redirect: "/gift-vote/" + existing!.id };
    }
    await t.q(
      `INSERT INTO gift_choices(poll_id,product_id,position)
      SELECT $1,watch,ordinal FROM unnest($2::uuid[]) WITH ORDINALITY AS selected(watch,ordinal)`,
      [poll.id, ids],
    );
    return { redirect: "/gift-vote/" + poll.id };
  }
  const pollId = id.parse(b.poll),
    chosen = id.parse(b.id);
  const poll = await t.one("SELECT owner FROM gift_polls WHERE id=$1", [
    pollId,
  ]);
  requireThat(poll, "Shortlist not found.", 404);
  requireThat(
    poll.owner !== a.owner,
    "Share this shortlist with your recipient to vote.",
    403,
  );
  requireThat(
    await t.one(
      "SELECT 1 FROM gift_choices WHERE poll_id=$1 AND product_id=$2",
      [pollId, chosen],
    ),
    "Choose a watch on this shortlist.",
  );
  await t.q(
    `INSERT INTO gift_votes(poll_id,product_id,voter) VALUES($1,$2,$3)
    ON CONFLICT(poll_id,voter) DO UPDATE SET product_id=excluded.product_id`,
    [pollId, chosen, a.owner],
  );
  return { message: "Your pick is saved." };
}

export async function followUps(t: Tx, a: Actor) {
  requireThat(
    can(a.user, "orders.view") || can(a.user, "payments.manage"),
    "Order or payment access required.",
    403,
  );
  return t.q(
    `WITH queue AS (
    SELECT o.number,o.status,o.created_at,coalesce(last_event.at,o.created_at) AS since,
      CASE WHEN o.status='Delivery failed' AND $1::boolean THEN 'retry'
           WHEN o.status='Delivered' AND pay.method='COD' AND pay.status IN ('Pending','Failed') AND $2::boolean THEN 'cash'
           WHEN o.status='Pending' AND o.created_at<=now()-interval '24 hours' AND $1::boolean THEN 'confirm'
      END AS reason
    FROM orders o JOIN payments pay ON pay.order_id=o.id
    LEFT JOIN LATERAL (SELECT max(created_at) AS at FROM order_status_history h WHERE h.order_id=o.id) last_event ON true
    WHERE ($3::uuid IS NULL OR o.assigned_to=$3)
  ) SELECT number,status,since,reason FROM queue WHERE reason IS NOT NULL
    ORDER BY CASE reason WHEN 'retry' THEN 1 WHEN 'cash' THEN 2 ELSE 3 END,since,number`,
    [
      can(a.user, "orders.view"),
      can(a.user, "payments.manage"),
      a.user!.role === "employee" ? a.user!.id : null,
    ],
  );
}
