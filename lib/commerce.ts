import { randomBytes } from "node:crypto";
import { gatewayReady } from "./gateway.ts";
import { readSpendOffer, spendOffer } from "./spend-offer.ts";
import { scopedRead } from "./scoped-read.ts";
import { z } from "zod";
import districts from "../content/districts.json" with { type: "json" };
import type { Tx } from "./database.ts";
import type { Actor } from "./identity.ts";
import {
  id,
  str,
  email,
  integer,
  requireThat,
  type Row,
  can,
  workflow,
  transitionGrant,
} from "./security.ts";
export const productView =
  "SELECT p.id,p.slug,p.sku,p.name,p.name_bn,p.description,p.description_bn,p.price,p.sale,p.stock,p.images,p.featured,p.specs,p.warranty,p.family,p.active,p.created_at,b.name AS brand,c.name AS category,COALESCE(r.rating,0)::float AS rating,COALESCE(r.count,0)::int AS reviews FROM products p JOIN brands b ON b.id=p.brand_id JOIN categories c ON c.id=p.category_id LEFT JOIN (SELECT product_id,avg(rating) rating,count(*) count FROM reviews GROUP BY product_id) r ON r.product_id=p.id";
export const available = "p.active AND b.active AND c.active";
// A recipient must be able to open the assigned order in their workspace.
export const orderAssignees = `SELECT id,name,role FROM profiles WHERE active
  AND (role='super-admin' OR (role IN ('admin','employee') AND 'orders.view'=ANY(permissions)))`;
export async function audit(
  t: Tx,
  a: Actor,
  action: string,
  resource: string,
  details = "",
) {
  await t.q(
    "INSERT INTO audit_logs(actor,action,resource,details) VALUES($1,$2,$3,$4)",
    [a.user?.id || null, action, resource, details],
  );
}
export async function notify(t: Tx, user: string | null, message: string) {
  if (user)
    await t.q("INSERT INTO notifications(user_id,message) VALUES($1,$2)", [
      user,
      message,
    ]);
}
export async function stock(
  t: Tx,
  a: Actor,
  p: string,
  delta: number,
  reason: string,
) {
  const ok = await t.one(
    "UPDATE products SET stock=stock+$2 WHERE id=$1 AND stock+$2>=0 RETURNING id",
    [p, delta],
  );
  requireThat(
    ok,
    "Available stock has changed. Please check the quantity.",
    409,
  );
  await t.q(
    "INSERT INTO inventory_movements(product_id,delta,reason,actor) VALUES($1,$2,$3,$4)",
    [p, delta, reason, a.user?.id || null],
  );
}
export async function quote(
  t: Tx,
  a: Actor,
  district: string,
  code: string,
  lock = false,
) {
  const items = await t.q(
    "SELECT p.id,p.name,p.slug,p.sku,p.images,p.brand_id,p.category_id,p.price,p.sale,p.cost,p.stock,i.quantity,(p.active AND b.active AND c.active) AS available FROM cart_items i JOIN products p ON p.id=i.product_id JOIN brands b ON b.id=p.brand_id JOIN categories c ON c.id=p.category_id WHERE i.owner=$1 ORDER BY p.id" +
      (lock ? " FOR UPDATE OF p,i" : ""),
    [a.owner],
  );
  const subtotal = items.reduce(
    (s, p) => s + (p.sale ?? p.price) * p.quantity,
    0,
  );
  const zone = await t.one("SELECT * FROM shipping_zones WHERE name=$1", [
    district === "Dhaka" ? "Dhaka" : "Outside Dhaka",
  ]);
  const { tiers } = await readSpendOffer(t);
  const offer = spendOffer(subtotal, tiers);
  let fee =
      subtotal && !(zone!.threshold > 0 && subtotal >= zone!.threshold)
        ? zone!.fee
        : 0,
    couponDiscount = 0;
  let shippingCoupon = false;
  if (code) {
    const c = await t.one(
      "SELECT * FROM coupons WHERE code=$1 AND active AND (starts IS NULL OR starts<=(now() AT TIME ZONE 'Asia/Dhaka')::date) AND (ends IS NULL OR ends>=(now() AT TIME ZONE 'Asia/Dhaka')::date)" +
        (lock ? " FOR UPDATE" : ""),
      [code],
    );
    requireThat(c, "Coupon is invalid or expired.");
    requireThat(subtotal >= c.minimum, "The cart is below the coupon minimum.");
    const used = await t.one(
      "SELECT count(*)::int n,count(*) FILTER(WHERE owner=$2)::int mine FROM orders WHERE coupon=$1 AND status<>'Cancelled'",
      [code, a.owner],
    );
    requireThat(
      (!c.usage_limit || used!.n < c.usage_limit) &&
        (!c.per_customer || used!.mine < c.per_customer),
      "Coupon usage limit reached.",
    );
    const eligible = items
      .filter(
        (i) =>
          (!c.product_id || c.product_id === i.id) &&
          (!c.brand_id || c.brand_id === i.brand_id) &&
          (!c.category_id || c.category_id === i.category_id),
      )
      .reduce((sum, i) => sum + (i.sale ?? i.price) * i.quantity, 0);
    requireThat(
      eligible > 0,
      "This coupon does not apply to the watches in your bag.",
    );
    if (c.kind === "shipping") {
      shippingCoupon = true;
      fee = 0;
    }
    else
      couponDiscount = Math.min(
        eligible,
        c.maximum || eligible,
        c.kind === "fixed" ? c.amount : Math.floor((eligible * c.amount) / 100),
      );
  }
  const tierWins = offer.amount > 0 && offer.amount >= couponDiscount;
  const discount = Math.max(offer.amount, couponDiscount);
  return {
    items,
    subtotal,
    shipping: fee,
    discount,
    appliedTier: tierWins ? offer.tier : null,
    nextTier: offer.next,
    appliedCoupon: shippingCoupon || (couponDiscount > 0 && !tierWins) ? code : null,
    total: subtotal + fee - discount,
    estimate: zone!.estimate,
  };
}
export function publicQuote(q: Awaited<ReturnType<typeof quote>>) {
  return { ...q, items: q.items.map(({ cost, ...item }) => item) };
}
export async function orderDetail(
  t: Tx,
  a: Actor,
  number: string,
  phone?: string,
  operator = false,
) {
  const get = () =>
    t.one(
      "SELECT o.*,p.status AS payment_status,p.status_revision AS payment_revision,p.method,p.refunded FROM orders o JOIN payments p ON p.order_id=o.id WHERE o.number=$1",
      [number],
    );
  const o =
    !phone && (!operator || a.user?.role === "employee")
      ? await scopedRead(t, a, get)
      : await get();
  const valid =
    o &&
    (operator
      ? can(a.user, "orders.view") &&
        (a.user!.role !== "employee" || o.assigned_to === a.user!.id)
      : o.owner === a.owner ||
        (!!a.user && o.user_id === a.user.id) ||
        (!!phone && phone === o.phone));
  requireThat(valid, "No matching order was found.", 404);
  const items = await t.q(
    "SELECT product_id,sku,name,quantity,unit_price,regular_price FROM order_items WHERE order_id=$1",
    [o.id],
  );
  const history = await t.q(
    "SELECT status,note,created_at FROM order_status_history WHERE order_id=$1 ORDER BY created_at",
    [o.id],
  );
  const ret = await t.one(
    "SELECT status,reason FROM returns WHERE order_id=$1",
    [o.id],
  );
  const detail: Row = { ...o, items, history, return: ret };
  if (!operator) {
    delete detail.payment_revision;
    delete detail.internal_note;
    delete detail.assigned_to;
    delete detail.checkout_key;
    delete detail.owner;
  }
  return detail;
}
export function normalizePhone(v: unknown) {
  const phone = str(24)
    .parse(v)
    .replace(/[\s()-]/g, "")
    .replace(/^(?:\+?88)(01)/, "$1");
  requireThat(
    /^01[3-9]\d{8}$/.test(phone),
    "Enter a valid Bangladesh mobile number.",
  );
  return phone;
}
export async function shopping(t: Tx, a: Actor, action: string, b: Row) {
  if (action === "wishlist") {
    const pid = id.parse(b.id);
    const p = await t.one("SELECT id FROM products WHERE id=$1 AND active", [
      pid,
    ]);
    requireThat(p, "Watch unavailable.");
    const existing = await t.one(
      "DELETE FROM wishlist_items WHERE owner=$1 AND product_id=$2 RETURNING product_id",
      [a.owner, pid],
    );
    if (!existing)
      await t.q(
        "INSERT INTO wishlist_items(owner,product_id,saved_price,saved_stock) SELECT $1,id,coalesce(sale,price),stock FROM products WHERE id=$2 ON CONFLICT DO NOTHING",
        [a.owner, pid],
      );
    return {
      message: existing ? "Removed from wishlist." : "Saved to wishlist.",
    };
  }
  if (action === "cart") {
    const pid = id.parse(b.id),
      n = integer(0, 99).parse(b.quantity);
    const p = await t.one(
      "SELECT p.stock,(" +
        available +
        ") active FROM products p JOIN brands b ON b.id=p.brand_id JOIN categories c ON c.id=p.category_id WHERE p.id=$1 FOR UPDATE OF p",
      [pid],
    );
    requireThat(p, "Watch unavailable.");
    const prior = await t.one(
      "SELECT quantity FROM cart_items WHERE owner=$1 AND product_id=$2",
      [a.owner, pid],
    );
    const count = b.mode === "add" ? (prior?.quantity || 0) + n : n;
    requireThat(
      !count || (p.active && count <= p.stock && count <= 99),
      "Requested quantity exceeds available stock.",
    );
    if (count)
      await t.q(
        "INSERT INTO cart_items VALUES($1,$2,$3) ON CONFLICT(owner,product_id) DO UPDATE SET quantity=excluded.quantity",
        [a.owner, pid, count],
      );
    else
      await t.q("DELETE FROM cart_items WHERE owner=$1 AND product_id=$2", [
        a.owner,
        pid,
      ]);
    return { message: count ? "Shopping bag updated." : "Item removed." };
  }
  const district = str(80).parse(b.district || "Dhaka"),
    code = str(32, 0)
      .parse(b.coupon || "")
      .toUpperCase();
  requireThat(districts.includes(district), "Choose a Bangladesh district.");
  if (action === "quote")
    return { quote: publicQuote(await quote(t, a, district, code)) };
  const key = id.parse(b.key);
  await t.q("SELECT pg_advisory_xact_lock(hashtext($1))", [a.owner]);
  const previous = await t.one(
    "SELECT number FROM orders WHERE owner=$1 AND checkout_key=$2",
    [a.owner, key],
  );
  if (previous) return { redirect: "/order/" + previous.number };
  requireThat(
    b.method === "COD" || (b.method === "SSLCOMMERZ" && gatewayReady()),
    "This payment method is unavailable.",
  );
  if (b.method === "SSLCOMMERZ") email.parse(b.email);
  const name = str(100, 2).parse(b.name),
    phone = normalizePhone(b.phone),
    area = str(100).parse(b.area),
    address = str(400, 5).parse(b.address),
    contact = b.email ? email.parse(b.email) : "",
    instructions = str(400, 0).parse(b.instructions || "");
  const q = await quote(t, a, district, code, true);
  if (b.expectedTotal !== undefined) requireThat(b.expectedTotal === q.total,
    "Your total changed. Review the updated amount before placing the order.", 409);
  requireThat(q.items.length, "Your bag is empty.");
  requireThat(
    q.items.every((i) => i.available && i.stock >= i.quantity),
    "Availability has changed. Review your bag.",
    409,
  );
  const number = "WZ-" + randomBytes(6).toString("hex").toUpperCase();
  const o = await t.one(
    "INSERT INTO orders(number,checkout_key,owner,user_id,name,phone,email,district,area,address,instructions,subtotal,discount,shipping,total,coupon,spend_percent,spend_minimum) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id",
    [
      number,
      key,
      a.owner,
      a.user?.id || null,
      name,
      phone,
      contact,
      district,
      area,
      address,
      instructions,
      q.subtotal,
      q.discount,
      q.shipping,
      q.total,
      q.appliedCoupon,
      q.appliedTier?.percent ?? 0,
      q.appliedTier?.minimum ?? 0,
    ],
  );
  for (const item of q.items) {
    await stock(t, a, item.id, -item.quantity, number);
    await t.q(
      "INSERT INTO order_items(order_id,product_id,sku,name,quantity,unit_price,cost,regular_price) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        o!.id,
        item.id,
        item.sku,
        item.name,
        item.quantity,
        item.sale ?? item.price,
        item.cost,
        item.price,
      ],
    );
  }
  await t.q("INSERT INTO payments(order_id,amount,method) VALUES($1,$2,$3)", [
    o!.id,
    q.total,
    b.method,
  ]);
  await t.q(
    "INSERT INTO order_status_history(order_id,status,note) VALUES($1,'Pending','Order received')",
    [o!.id],
  );
  await t.q("DELETE FROM cart_items WHERE owner=$1", [a.owner]);
  await notify(t, a.user?.id || null, number + " · Order received");
  await t.q(
    "INSERT INTO notifications(user_id,message) SELECT id,$1 FROM profiles WHERE active AND role IN ('admin','super-admin')",
    [number + " · New order"],
  );
  return { redirect: "/order/" + number };
}
export async function changeStatus(t: Tx, a: Actor, b: Row) {
  const next = str(40).parse(b.status);
  requireThat(can(a.user, transitionGrant[next]), "Permission denied.", 403);
  const o = await t.one("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [
    id.parse(b.id),
  ]);
  requireThat(
    o && (a.user!.role !== "employee" || o.assigned_to === a.user!.id),
    "Order unavailable.",
    404,
  );
  requireThat(
    workflow[o.status]?.includes(next),
    "This order transition is unavailable.",
    409,
  );
  const payment = await t.one(
    "SELECT method,status FROM payments WHERE order_id=$1 FOR UPDATE",
    [o.id],
  );
  if (payment!.method !== "COD") {
    if (next === "Cancelled")
      requireThat(
        payment!.status === "Pending",
        "Paid orders require a return and refund.",
      );
    else
      requireThat(
        payment!.status === "Paid",
        "Online payment must be verified before fulfilment.",
      );
  }
  const note = str(
    400,
    next === "Cancelled" || next === "Delivery failed" ? 1 : 0,
  ).parse(b.note || "");
  if (next === "Cancelled") {
    for (const i of await t.q(
      "SELECT product_id,quantity FROM order_items WHERE order_id=$1 ORDER BY product_id",
      [o.id],
    ))
      await stock(t, a, i.product_id, i.quantity, o.number + " cancellation");
    await t.q(
      "UPDATE payments SET status='Cancelled',status_revision=status_revision+1,updated_at=now() WHERE order_id=$1 AND status IN ('Pending','On hold','Failed')",
      [o.id],
    );
  }
  await t.q("UPDATE orders SET status=$2 WHERE id=$1", [o.id, next]);
  await t.q(
    "INSERT INTO order_status_history(order_id,status,note,actor) VALUES($1,$2,$3,$4)",
    [o.id, next, note, a.user!.id],
  );
  await notify(t, o.user_id, o.number + " · " + next);
  await audit(t, a, "Order status", o.number, o.status + " → " + next);
  return { message: "Order status updated." };
}
