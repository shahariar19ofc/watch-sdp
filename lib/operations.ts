import { z } from "zod";
import { saveSpendOffer } from "./spend-offer.ts";
import { paymentLabel, paymentOptions } from "./payment-status.ts";
import { type Actor } from "./identity.ts";
import type { Tx } from "./database.ts";
import {
  id,
  str,
  integer,
  email,
  requireThat,
  can,
  grants,
  employeeGrants,
  digest,
  token,
  type Row,
} from "./security.ts";
import {
  stock,
  audit,
  notify,
  changeStatus,
  orderAssignees,
  normalizePhone,
} from "./commerce.ts";
const permitted: Record<string, string> = {
  "spend-offer": "coupons.manage",
  product: "products.manage",
  archive: "products.manage",
  duplicate: "products.manage",
  brand: "products.manage",
  category: "products.manage",
  stock: "inventory.manage",
  coupon: "coupons.manage",
  shipping: "settings.manage",
  settings: "settings.manage",
  page: "content.manage",
  customer: "customers.manage",
  assign: "orders.assign",
  "rider.save": "orders.assign",
  "rider.remove": "orders.assign",
  collection: "payments.manage",
  "payment.status": "payments.manage",
  refund: "payments.manage",
  returnDecision: "payments.manage",
  ticket: "support.manage",
  delivery: "orders.ship",
  import: "products.manage",
  bulkArchive: "products.manage",
  bulkStock: "inventory.manage",
  section: "content.manage",
  task: "orders.assign",
  taskDone: "orders.view",
};
const truth = (v: unknown) => v === true || v === "true" || v === "on";
export const safeImage = (s: string) =>
  /^\/(?:images\/[\w.-]+\.(?:webp|png|jpe?g)|api\/images\/[\da-f-]{36})$/.test(
    s,
  );
async function editProduct(t: Tx, a: Actor, b: Row) {
  const pid = b.id ? id.parse(b.id) : null;
  const slug = str(120)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .parse(b.slug),
    name = str(120).parse(b.name),
    price = integer(1).parse(b.price),
    sale =
      b.sale === "" || b.sale == null ? null : integer(1, price).parse(b.sale);
  const images = z
    .array(
      z
        .string()
        .refine(safeImage, "Choose a catalogue image or upload a photo."),
    )
    .min(1)
    .max(10)
    .parse(
      typeof b.images === "string"
        ? b.images.split(/\s+/).filter(Boolean)
        : b.images,
    );
  let specs: unknown;
  try {
    specs =
      typeof b.specs === "string" ? JSON.parse(b.specs || "{}") : b.specs || {};
  } catch {
    requireThat(false, "Invalid specification JSON.");
  }
  const spec = z.record(str(50), str(100, 0)).parse(specs);
  const previous = pid
    ? await t.one("SELECT * FROM products WHERE id=$1 FOR UPDATE", [pid])
    : null;
  const cost =
    a.user!.role === "employee"
      ? previous?.cost || 0
      : integer().parse(b.cost || 0);
  const values = [
    name,
    slug,
    str(70).parse(b.sku),
    id.parse(b.brand_id),
    id.parse(b.category_id),
    price,
    sale,
    cost,
    str(4000, 0).parse(b.description || ""),
    images,
    JSON.stringify(spec),
    truth(b.featured),
    truth(b.active),
    str(120, 0).parse(b.name_bn || ""),
    str(4000, 0).parse(b.description_bn || ""),
    str(500, 0).parse(b.warranty || ""),
    integer().parse(b.low_stock ?? 3),
  ];
  const fields =
    "name,slug,sku,brand_id,category_id,price,sale,cost,description,images,specs,featured,active,name_bn,description_bn,warranty,low_stock".split(
      ",",
    );
  const p = pid
    ? await t.one(
        "UPDATE products SET " +
          fields.map((f, i) => f + "=$" + (i + 1)).join(",") +
          " WHERE id=$18 RETURNING id",
        [...values, pid],
      )
    : await t.one(
        "INSERT INTO products(" +
          fields.join(",") +
          ") VALUES(" +
          values.map((_, i) => "$" + (i + 1)).join(",") +
          ") RETURNING id",
        values,
      );
  requireThat(p, "Product unavailable.");
  await t.q(
    "UPDATE products SET family=$2,seo_title=$3,seo_description=$4 WHERE id=$1",
    [
      p.id,
      str(80, 0).parse(b.family || ""),
      str(140, 0).parse(b.seo_title || ""),
      str(350, 0).parse(b.seo_description || ""),
    ],
  );
  if (!pid && b.stock) {
    const qty = integer(0, 99999).parse(b.stock);
    if (qty) await stock(t, a, p.id, qty, "Opening inventory");
  }
  await audit(t, a, pid ? "Product edited" : "Product created", p.id, name);
  return p.id;
}
export async function manage(t: Tx, a: Actor, action: string, b: Row) {
  requireThat(
    a.user && a.user.role !== "customer",
    "Staff sign-in required.",
    403,
  );
  if (action === "status") return changeStatus(t, a, b);
  if (["invite", "staff"].includes(action)) {
    requireThat(
      a.user.role === "super-admin",
      "Only the owner can manage staff.",
      403,
    );
    const role = z.enum(["employee", "admin"]).parse(b.role),
      permissions = z.array(z.enum(grants)).parse(b.permissions || []);
    requireThat(
      role === "admin" || permissions.every((p) => employeeGrants.includes(p)),
      "This permission is reserved for administrators.",
    );
    if (action === "invite") {
      const e = email.parse(b.email),
        key = token();
      requireThat(
        !(await t.one("SELECT id FROM profiles WHERE email=$1", [e])),
        "An account already uses this address.",
      );
      await t.q(
        "INSERT INTO invitations(hash,email,role,permissions,expires) VALUES($1,$2,$3,$4,now()+interval '48 hours')",
        [digest(key), e, role, permissions],
      );
      await audit(t, a, "Staff invitation", e, role);
      return {
        invite: "/register?invite=" + key + "&email=" + encodeURIComponent(e),
        message:
          "Invitation created. Give this link to the intended recipient.",
      };
    }
    const target = await t.one(
      "UPDATE profiles SET permissions=$2,active=$3,role=$4 WHERE id=$1 AND role IN ('admin','employee') RETURNING id",
      [id.parse(b.id), permissions, truth(b.active), role],
    );
    requireThat(target, "Staff member unavailable.");
    await t.q("DELETE FROM sessions WHERE user_id=$1", [target.id]);
    await audit(t, a, "Staff access changed", target.id, role);
    return { message: "Staff access updated." };
  }
  requireThat(
    permitted[action] && can(a.user, permitted[action]),
    "Permission denied.",
    403,
  );
  if (action === "spend-offer") await saveSpendOffer(t,b.tiers,b.revision);
  else if (action === "product") await editProduct(t, a, b);
  else if (action === "import") {
    const rows = z
      .array(z.record(z.string(), z.unknown()))
      .min(1)
      .max(250)
      .parse(b.rows);
    for (const row of rows) await editProduct(t, a, row);
  } else if (action === "bulkArchive") {
    const ids = z.array(id).min(1).max(250).parse(b.ids);
    await t.q("UPDATE products SET active=false WHERE id=ANY($1::uuid[])", [
      ids,
    ]);
  } else if (action === "bulkStock") {
    const ids = z.array(id).min(1).max(250).parse(b.ids);
    for (const pid of [...new Set(ids)].sort())
      await stock(
        t,
        a,
        pid,
        integer(-9999, 9999).parse(b.delta),
        str(180).parse(b.reason),
      );
  } else if (action === "archive")
    await t.q("UPDATE products SET active=false WHERE id=$1", [id.parse(b.id)]);
  else if (action === "duplicate") {
    const p = await t.one("SELECT * FROM products WHERE id=$1", [
      id.parse(b.id),
    ]);
    requireThat(p, "Product unavailable.");
    const suffix = token().slice(0, 5).toLowerCase().replace(/_/g, "x");
    await editProduct(t, a, {
      ...p,
      id: null,
      name: p.name + " copy",
      slug: p.slug + "-" + suffix,
      sku: p.sku + "-" + suffix,
      active: false,
      stock: 0,
    });
  } else if (action === "brand" || action === "category") {
    const table = action === "brand" ? "brands" : "categories";
    const name = str(90).parse(b.name),
      description = str(600, 0).parse(b.description || ""),
      image = str(150, 0).parse(b.image || "");
    requireThat(
      !image || safeImage(image),
      "Choose a local or uploaded image.",
    );
    const entry = b.id
      ? await t.one(
          "UPDATE " +
            table +
            " SET name=$2,description=$3,active=$4,image=$5 WHERE id=$1 RETURNING id",
          [id.parse(b.id), name, description, truth(b.active), image],
        )
      : await t.one(
          "INSERT INTO " +
            table +
            "(name,description,image) VALUES($1,$2,$3) RETURNING id",
          [name, description, image],
        );
    requireThat(entry, "Record unavailable.");
    if (action === "category") {
      const parent = b.parent_id ? id.parse(b.parent_id) : null;
      if (parent) {
        const cycle = await t.one(
          "WITH RECURSIVE ancestors AS (SELECT id,parent_id FROM categories WHERE id=$1 UNION SELECT c.id,c.parent_id FROM categories c JOIN ancestors a ON a.parent_id=c.id) SELECT id FROM ancestors WHERE id=$2",
          [parent, entry.id],
        );
        requireThat(!cycle, "A category cannot contain itself.");
      }
      await t.q(
        "UPDATE categories SET parent_id=$2,display_order=$3 WHERE id=$1",
        [entry.id, parent, integer(0, 999).parse(b.display_order || 0)],
      );
    }
  } else if (action === "section")
    await t.q(
      "UPDATE homepage_sections SET title=$2,visible=$3,position=$4 WHERE key=$1",
      [
        str(30).parse(b.key),
        str(80).parse(b.title),
        truth(b.visible),
        integer(0, 999).parse(b.position),
      ],
    );
  else if (action === "task") {
    const employee = await t.one(
      "SELECT id FROM profiles WHERE id=$1 AND role='employee' AND active",
      [id.parse(b.employee_id)],
    );
    requireThat(employee, "Choose an active employee.");
    const title = str(140).parse(b.title);
    await t.q(
      "INSERT INTO tasks(employee_id,title,description) VALUES($1,$2,$3)",
      [employee.id, title, str(800, 0).parse(b.description || "")],
    );
    await notify(t, employee.id, "New task · " + title);
  } else if (action === "taskDone") {
    const done = await t.one(
      "UPDATE tasks SET complete=true WHERE id=$1 AND employee_id=$2 RETURNING id",
      [id.parse(b.id), a.user.id],
    );
    requireThat(done, "Task unavailable.", 404);
  } else if (action === "stock")
    await stock(
      t,
      a,
      id.parse(b.id),
      integer(-99999, 99999).parse(b.delta),
      str(250).parse(b.reason),
    );
  else if (action === "coupon") {
    const kind = z.enum(["percent", "fixed", "shipping"]).parse(b.kind);
    const starts = b.starts || null,
      ends = b.ends || null;
    requireThat(
      !starts || !ends || starts <= ends,
      "Start date must precede the end date.",
    );
    await t.q(
      "INSERT INTO coupons(code,kind,amount,minimum,maximum,usage_limit,per_customer,starts,ends,active) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(code) DO UPDATE SET kind=excluded.kind,amount=excluded.amount,minimum=excluded.minimum,maximum=excluded.maximum,usage_limit=excluded.usage_limit,per_customer=excluded.per_customer,starts=excluded.starts,ends=excluded.ends,active=excluded.active",
      [
        str(32)
          .regex(/^[\w-]+$/)
          .parse(b.code)
          .toUpperCase(),
        kind,
        integer(0, kind === "percent" ? 100 : 999999).parse(b.amount),
        ...["minimum", "maximum", "usage_limit", "per_customer"].map((k) =>
          integer().parse(b[k] || 0),
        ),
        starts,
        ends,
        truth(b.active),
      ],
    );
    await t.q(
      "UPDATE coupons SET product_id=$2,brand_id=$3,category_id=$4 WHERE code=$1",
      [
        b.code.toUpperCase(),
        ...["product_id", "brand_id", "category_id"].map((k) =>
          b[k] ? id.parse(b[k]) : null,
        ),
      ],
    );
  } else if (action === "shipping")
    await t.q(
      "UPDATE shipping_zones SET fee=$2,threshold=$3,estimate=$4 WHERE name=$1",
      [
        z.enum(["Dhaka", "Outside Dhaka"]).parse(b.name),
        integer().parse(b.fee),
        integer().parse(b.threshold),
        str(100).parse(b.estimate),
      ],
    );
  else if (action === "page")
    await t.q(
      "UPDATE pages SET title=$2,body=$3,title_bn=$4,body_bn=$5 WHERE slug=$1",
      [
        str(80).parse(b.slug),
        str(120).parse(b.title),
        str(12000).parse(b.body),
        str(120, 0).parse(b.title_bn || ""),
        str(12000, 0).parse(b.body_bn || ""),
      ],
    );
  else if (action === "settings") {
    const key = z
      .enum([
        "announcement",
        "hero_title",
        "hero_copy",
        "hero_image",
        "hero_link",
        "hero_label",
        "logo_image",
        "hero_visible",
        "featured_visible",
        "newsletter_visible",
        "maintenance",
        "instagram",
      ])
      .parse(b.key);
    const v = str(500, 0).parse(b.value);
    if (key === "hero_image" || key === "logo_image")
      requireThat(
        (key === "logo_image" && !v) || safeImage(v),
        "Use an uploaded image or a local catalogue image.",
      );
    if (key === "hero_link")
      requireThat(
        /^\/(shop|product)(\/|\?|$)/.test(v),
        "Choose a shop or product link.",
      );
    if (key === "instagram" && v)
      requireThat(
        /^https:\/\/(www\.)?instagram\.com\/[a-zA-Z0-9_.]+\/?$/.test(v),
        "Enter an Instagram profile URL.",
      );
    if (key.endsWith("_visible") || key === "maintenance")
      requireThat(["true", "false"].includes(v), "Use true or false.");
    await t.q("UPDATE settings SET value=$2 WHERE key=$1", [key, v]);
  } else if (action === "customer") {
    const u = await t.one(
      "UPDATE profiles SET active=$2,notes=$3 WHERE id=$1 AND role='customer' RETURNING id",
      [id.parse(b.id), truth(b.active), str(500, 0).parse(b.notes || "")],
    );
    requireThat(u, "Customer unavailable.");
    if (!truth(b.active))
      await t.q("DELETE FROM sessions WHERE user_id=$1", [u.id]);
  } else if (action === "assign") {
    const staff = b.assigned_to ? id.parse(b.assigned_to) : null;
    const order = await t.one("SELECT id,number,assigned_to FROM orders WHERE id=$1 FOR UPDATE", [id.parse(b.id)]);
    requireThat(order, "Order unavailable.");
    if (order.assigned_to === staff) return { message: "Assignment is up to date." };
    if ("previous_assignee" in b)
      requireThat(order.assigned_to === b.previous_assignee, "Another staff member changed this assignment. Refresh the order and try again.", 409);
    if (staff)
      requireThat(
        await t.one(orderAssignees + " AND id=$1 FOR SHARE", [staff]),
        "Choose an active staff member with order access.",
      );
    await t.q("UPDATE orders SET assigned_to=$2 WHERE id=$1", [order.id, staff]);
    await notify(t, staff, order.number + " · Assigned to you");
  } else if (action === "rider.save" || action === "rider.remove") {
    const orderId = id.parse(b.id);
    const expectedVersion = id.nullable().parse(b.version);
    requireThat(await t.one("SELECT id FROM orders WHERE id=$1 FOR UPDATE", [orderId]), "Order unavailable.", 404);
    const current = await t.one("SELECT name,phone,version FROM order_delivery_contacts WHERE order_id=$1", [orderId]);
    const remove = action === "rider.remove";
    const name = remove ? "" : str(100, 1).parse(b.name);
    const phone = remove ? "" : normalizePhone(b.phone);
    if (remove && !current) return { message: "Delivery person is already unassigned." };
    if (!remove && current?.name === name && current.phone === phone) return { message: "Delivery assignment is up to date." };
    requireThat((current?.version ?? null) === expectedVersion,
      "Another staff member updated the delivery person. Refresh the order before saving.", 409);
    if (remove) await t.q("DELETE FROM order_delivery_contacts WHERE order_id=$1", [orderId]);
    else await t.q(
      `INSERT INTO order_delivery_contacts(order_id,name,phone) VALUES($1,$2,$3)
       ON CONFLICT(order_id) DO UPDATE SET name=excluded.name,phone=excluded.phone,version=gen_random_uuid()`,
      [orderId,name,phone],
    );
    await audit(t, a, remove ? "Delivery person removed" : "Delivery person assigned", orderId);
    return { message: remove ? "Delivery person removed." : "Delivery assignment saved." };
  } else if (action === "delivery") {
    const o = await t.one(
      "UPDATE orders SET courier=$2,tracking=$3,internal_note=$4 WHERE id=$1 AND ($5::boolean OR assigned_to=$6) RETURNING id",
      [
        id.parse(b.id),
        str(100, 0).parse(b.courier || ""),
        str(120, 0).parse(b.tracking || ""),
        str(500, 0).parse(b.internal_note || ""),
        a.user.role !== "employee",
        a.user.id,
      ],
    );
    requireThat(o, "Order unavailable.", 404);
  } else if (action === "payment.status" || action === "collection") {
    const orderId = id.parse(b.id);
    const o = await t.one("SELECT status,user_id,number FROM orders WHERE id=$1 FOR UPDATE", [orderId]);
    requireThat(o, "Order unavailable.", 404);
    const p = await t.one("SELECT method,status,status_revision FROM payments WHERE order_id=$1 FOR UPDATE", [orderId]);
    requireThat(p, "Payment unavailable.", 404);
    const legacy = action === "collection";
    const next = legacy ? "Paid" : str(30).parse(b.status);
    if (legacy) {
      requireThat(o.status === "Delivered" && p.status === "Pending", "Only delivered, uncollected COD orders are eligible.");
    } else {
      const revision = z.number().int().nonnegative().parse(b.revision);
      requireThat(p.method === "COD" && o.status !== "Cancelled", "This payment is unavailable for manual changes.", 409);
      if (p.status === next) return { message: "Payment status is up to date." };
      requireThat(revision === p.status_revision,
        "This payment changed. Refresh the page before updating it.", 409);
    }
    requireThat(paymentOptions(p.method, p.status, o.status).includes(next),
      "This payment status change is unavailable.", 409);
    await t.q("UPDATE payments SET status=$2,status_revision=status_revision+1,updated_at=now() WHERE order_id=$1", [orderId, next]);
    await audit(t, a, "Payment status", o.number, paymentLabel(p.status) + " → " + paymentLabel(next));
    await notify(t, o.user_id, o.number + " · Payment " + paymentLabel(next).toLowerCase());
    return { message: "Payment status updated." };
  } else if (action === "returnDecision") {
    const next = z.enum(["Approved", "Rejected", "Received"]).parse(b.status);
    const previous = next === "Received" ? "Approved" : "Requested";
    const r = await t.one(
      "UPDATE returns SET status=$2 WHERE order_id=$1 AND status=$3 RETURNING id",
      [id.parse(b.id), next, previous],
    );
    requireThat(r, "Return status has changed.");
    if (next === "Received") {
      for (const i of await t.q(
        "SELECT * FROM order_items WHERE order_id=$1 ORDER BY product_id",
        [b.id],
      ))
        await stock(t, a, i.product_id, i.quantity, "Returned order " + b.id);
    }
  } else if (action === "refund") {
    const amount = integer(1).parse(b.amount);
    const p = await t.one(
      `UPDATE payments SET refunded=refunded+$2,status=CASE WHEN refunded+$2=amount THEN 'Refunded' ELSE 'Partially refunded' END,updated_at=now()
       WHERE order_id=$1 AND status IN ('Paid','Partially refunded') AND refunded+$2<=amount AND ($3::integer IS NULL OR refunded=$3)
       AND (EXISTS(SELECT 1 FROM returns WHERE order_id=$1 AND status='Received')
         OR (method='COD' AND EXISTS(SELECT 1 FROM orders WHERE id=$1 AND status='Cancelled'))) RETURNING id`,
      [id.parse(b.id), amount, b.previous_refunded === undefined ? null : integer().parse(b.previous_refunded)],
    );
    requireThat(
      p,
      "Check the latest refundable balance and confirm the return or order cancellation.",
    );
    const o = await t.one("SELECT number,user_id FROM orders WHERE id=$1", [
      b.id,
    ]);
    await notify(
      t,
      o!.user_id,
      o!.number + " · Refund recorded: BDT " + amount,
    );
  } else if (action === "ticket")
    await t.q("UPDATE tickets SET status=$2 WHERE id=$1", [
      id.parse(b.id),
      z.enum(["Open", "Resolved"]).parse(b.status),
    ]);
  if (action !== "product")
    await audit(
      t,
      a,
      action,
      String(b.id || b.slug || b.key || b.code || b.name || "batch"),
      action === "refund" ? String(b.amount) : "",
    );
  return { message: "Changes saved." };
}
export async function customerAction(t: Tx, a: Actor, action: string, b: Row) {
  if (action === "newsletter") {
    await t.q(
      "INSERT INTO newsletter(email) VALUES($1) ON CONFLICT DO NOTHING",
      [email.parse(b.email)],
    );
    return { message: "Your subscription has been saved." };
  }
  if (action === "contact") {
    await t.q("INSERT INTO tickets(email,message) VALUES($1,$2)", [
      email.parse(b.email),
      str(2000, 5).parse(b.message),
    ]);
    return { message: "Your support request has been received." };
  }
  requireThat(a.user, "Please sign in first.", 401);
  if (action === "profile")
    await t.q("UPDATE profiles SET name=$2,phone=$3 WHERE id=$1", [
      a.user.id,
      str(100).parse(b.name),
      b.phone ? normalizePhone(b.phone) : "",
    ]);
  else if (action === "address") {
    const districts = (
      await import("../content/districts.json", { with: { type: "json" } })
    ).default;
    requireThat(districts.includes(b.district), "Choose a district.");
    await t.q(
      "INSERT INTO customer_addresses(user_id,label,district,area,address) VALUES($1,$2,$3,$4,$5)",
      [
        a.user.id,
        str(60).parse(b.label),
        b.district,
        str(100).parse(b.area),
        str(400, 5).parse(b.address),
      ],
    );
  } else if (action === "address.remove")
    await t.q("DELETE FROM customer_addresses WHERE id=$1 AND user_id=$2", [
      id.parse(b.id),
      a.user.id,
    ]);
  else if (action === "review") {
    const pid = id.parse(b.id);
    requireThat(
      await t.one(
        "SELECT 1 FROM orders o JOIN order_items i ON i.order_id=o.id WHERE o.user_id=$1 AND i.product_id=$2 AND o.status='Delivered'",
        [a.user.id, pid],
      ),
      "Reviews are available after your purchase is delivered.",
    );
    await t.q(
      "INSERT INTO reviews(product_id,user_id,rating,body) VALUES($1,$2,$3,$4) ON CONFLICT(product_id,user_id) DO UPDATE SET rating=excluded.rating,body=excluded.body",
      [
        pid,
        a.user.id,
        integer(1, 5).parse(b.rating),
        str(1000, 3).parse(b.body),
      ],
    );
  } else if (action === "return") {
    const o = await t.one(
      "SELECT id FROM orders WHERE id=$1 AND user_id=$2 AND status='Delivered'",
      [id.parse(b.id), a.user.id],
    );
    requireThat(o, "Only your delivered orders are eligible.");
    await t.q("INSERT INTO returns(order_id,reason) VALUES($1,$2)", [
      o.id,
      str(500, 3).parse(b.reason),
    ]);
  }
  return { message: "Saved." };
}
