import { type Tx } from "../lib/database.ts";
import { type Actor } from "../lib/identity.ts";
import { shopping, changeStatus } from "../lib/commerce.ts";
import { manage } from "../lib/operations.ts";
import { randomUUID } from "node:crypto";
export async function seedOrders(t: Tx) {
  if (
    !(await t.one(
      "SELECT 1 FROM settings WHERE key='demo' AND value='true'",
    )) ||
    (await t.one("SELECT 1 FROM settings WHERE key='sample_orders'"))
  )
    return;
  const owner = await t.one(
    "SELECT id,name,email,phone,role,permissions FROM profiles WHERE role='super-admin' LIMIT 1",
  );
  const customer = await t.one(
    "SELECT id,name,email,phone,role,permissions FROM profiles WHERE email='shopper@watchzone.test'",
  );
  const emp = await t.one(
    "SELECT id FROM profiles WHERE email='employee@watchzone.test'",
  );
  if (!owner || !customer) return;
  const admin: Actor = { user: owner as Actor["user"], owner: "u:" + owner.id },
    shopper: Actor = {
      user: customer as Actor["user"],
      owner: "u:" + customer.id,
    };
  for (const [sku, status] of [
    ["AV-EL36-IV", "Delivered"],
    ["FA-WM38-OL", "Processing"],
    ["AV-AR28-CH", "Pending"],
  ]) {
    const p = await t.one("SELECT id,stock FROM products WHERE sku=$1", [sku]);
    if (!p?.stock) continue;
    await shopping(t, shopper, "cart", { id: p.id, quantity: 1 });
    const v = await shopping(t, shopper, "checkout", {
      name: "Demo Shopper",
      phone: "01700000000",
      district: "Dhaka",
      area: "Demo area",
      address: "Sample delivery address",
      email: customer.email,
      method: "COD",
      key: randomUUID(),
      instructions: "Demo order. For the local project presentation.",
    });
    const number = v.redirect!.split("/").pop();
    const o = await t.one("SELECT id FROM orders WHERE number=$1", [number]);
    if (emp)
      await manage(t, admin, "assign", { id: o!.id, assigned_to: emp.id });
    for (const next of [
      "Confirmed",
      "Processing",
      "Shipped",
      "Out for delivery",
      "Delivered",
    ]) {
      if (status === "Pending") break;
      await changeStatus(t, admin, {
        id: o!.id,
        status: next,
        note: "Sample fulfilment history",
      });
      if (next === status) break;
    }
    if (status === "Delivered")
      await manage(t, admin, "collection", { id: o!.id });
  }
  await t.q("INSERT INTO settings VALUES('sample_orders','true')");
}
