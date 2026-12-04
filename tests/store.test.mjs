import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
process.env.WATCH_ZONE_DATA = await mkdtemp(
  path.join(tmpdir(), "watch-zone-test-"),
);
process.env.WATCH_ZONE_DEMO = "1";
for (const key of ["DATABASE_URL", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"])
  delete process.env[key];
const { transaction } = await import("../lib/database.ts");
const { actor, authAction } = await import("../lib/identity.ts");
const { storeData, catalogue, adminRead } = await import("../lib/read.ts");
const { quote, shopping, orderDetail, changeStatus } =
  await import("../lib/commerce.ts");
const { customerAction, manage } = await import("../lib/operations.ts");
const { report } = await import("../lib/reports.ts");
const { scopedRead } = await import("../lib/scoped-read.ts");
const { fitCatalogue, measurementDesk, measurementAction, giftPage, giftAction, followUps } = await import("../lib/watch-tools.ts");
const tx = transaction;
const guest = { user: null, owner: "g:guest-test" };
const req = {
  key: randomUUID(),
  method: "COD",
  name: "Test customer",
  phone: "+8801700000001",
  district: "Dhaka",
  area: "Test area",
  address: "Integration test address",
  coupon: "WELCOME10",
};
await tx((t) => t.one("SELECT 1"));
const accounts = await readFile(
  path.join(process.env.WATCH_ZONE_DATA, "LOCAL-ACCOUNTS.txt"),
  "utf8",
);
async function signIn(role) {
  const [_, address, pass] = accounts
    .split("\n")
    .find((l) => l.startsWith(role + "  |"))
    .split("  |  ");
  const logged = await tx((t) =>
    authAction(
      t,
      "login",
      { email: address, password: pass },
      { guest: "original" },
    ),
  );
  return tx((t) => actor(t, { session: logged.session }));
}
const owner = await signIn("super-admin"),
  employee = await signIn("employee"),
  manager = await signIn("admin");
const p = await tx((t) =>
  t.one("SELECT * FROM products WHERE slug='meridian-automatic'"),
);
const unit = p.sale ?? p.price;
test("spending tiers use inclusive boundaries, floor taka and stop at the highest tier", async () => {
  const { spendOffer, readSpendOffer } = await import("../lib/spend-offer.ts");
  const { tiers } = await tx(readSpendOffer);
  for (const [subtotal, amount, next] of [[0,0,10000],[9999,0,10000],[10000,500,25000],[24999,1249,25000],[25000,2500,50000],[49999,4999,50000],[50000,7500,null],[60000,9000,null]]) {
    const quote = spendOffer(subtotal,tiers);
    assert.equal(quote.amount,amount);
    assert.equal(quote.next?.minimum ?? null,next);
  }
});
test("staff can edit and disable offers, with stale writes and non-increasing rates rejected", async () => {
  const config = (await tx(t=>adminRead(t,owner,"coupons",{}))).spendOffer;
  const save = (staff,tiers,revision)=>tx(t=>manage(t,staff,"spend-offer",{tiers,revision}));
  const alternate=[{minimum:2000,percent:2},{minimum:5000,percent:4}];
  await assert.rejects(save(employee,alternate,config.revision));
  await assert.rejects(save(owner,[alternate[0],{minimum:5000,percent:1}],config.revision));
  await save(owner,alternate,config.revision);
  await assert.rejects(save(owner,[],config.revision));
  await save(owner,[],config.revision+1);
  assert.deepEqual((await tx(t=>adminRead(t,owner,"coupons",{}))).spendOffer.tiers,[]);
  await save(owner,config.tiers,config.revision+2);
});
test("a stronger merchandise coupon wins, and a shipping coupon can accompany a tier",async()=>{
  const buyer={owner:"g:tier-interaction",user:null};
  await tx(t=>shopping(t,buyer,"cart",{id:p.id,quantity:1}));
  const quoted=await tx(t=>quote(t,buyer,"Dhaka","WELCOME10"));
  assert.equal(quoted.appliedCoupon,"WELCOME10");
  assert.equal(quoted.discount,1500);
  assert.equal(quoted.appliedTier,null);
  await tx(t=>t.q("INSERT INTO coupons(code,kind,amount) VALUES('SHIPTEST','shipping',0)"));
  const shipping=await tx(t=>quote(t,buyer,"Dhaka","SHIPTEST"));
  assert.equal(shipping.appliedCoupon,"SHIPTEST");
  assert.equal(shipping.shipping,0);
  assert.equal(shipping.appliedTier.percent,5);
  assert.equal(shipping.total,unit-Math.floor(unit*0.05));
  await assert.rejects(tx(t=>shopping(t,buyer,"checkout",{...req,expectedTotal:1})),/total changed/);
});
test("requested measurements deduplicate, enforce staff access and reach the fit studio", async () => {
  const ask={id:p.id,kind:"span"};
  for (let i=0;i<2;i++) await tx(t=>measurementAction(t,guest,"measurement.request",ask));
  let rows=await tx(t=>measurementDesk(t,owner));
  assert.equal(rows.find(r=>r.id===p.id && r.kind==="span").requests,1);
  await assert.rejects(tx(t=>measurementAction(t,guest,"measurement.publish",{...ask,mm:44})));
  await assert.rejects(tx(t=>measurementAction(t,owner,"measurement.publish",{...ask,mm:0})));
  await tx(t=>measurementAction(t,owner,"measurement.publish",{...ask,mm:44.3}));
  await tx(t=>measurementAction(t,guest,"measurement.request",ask));
  rows=await tx(t=>fitCatalogue(t,guest));
  assert.equal(rows.find(r=>r.id===p.id).measures.span,44.3);
  assert.equal((await tx(t=>measurementDesk(t,owner))).find(r=>r.id===p.id&&r.kind==="span").requests,0);
});
test("gift links hide prices, allow a changed vote and reserve totals for the creator", async () => {
  const ids=(await tx(t=>fitCatalogue(t,guest))).map(v=>v.id);
  const spec={ids:ids.slice(0,2),key:randomUUID()};
  const created=await tx(t=>giftAction(t,guest,"gift.create",spec));
  assert.deepEqual(await tx(t=>giftAction(t,guest,"gift.create",spec)),created);
  const poll=created.redirect.split("/").pop(),friend={user:null,owner:"g:friend"};
  await assert.rejects(tx(t=>giftAction(t,guest,"gift.vote",{poll,id:ids[0]})));
  await assert.rejects(tx(t=>giftAction(t,friend,"gift.vote",{poll,id:ids[2]})));
  for(const id of spec.ids)await tx(t=>giftAction(t,friend,"gift.vote",{poll,id}));
  const publicView=await tx(t=>giftPage(t,friend,poll));
  assert.equal(publicView.vote,ids[1]);assert.ok(publicView.choices.every(p=>p.price===undefined && p.sale===undefined && p.votes===null));
  const results=await tx(t=>giftPage(t,guest,poll));
  assert.deepEqual(results.choices.map(v=>v.votes),[0,1]);
});
test("wishlist preserves the original price and availability after catalogue edits", async()=>{
  const shopper={user:null,owner:"g:wishlist-snapshot"};
  await tx(async t=>{
    await shopping(t,shopper,"wishlist",{id:p.id});
    await t.q("UPDATE products SET sale=$1,stock=0 WHERE id=$2",[unit-100,p.id]);
    const {changes}=await storeData(t,shopper,["wishlist"],{});
    assert.equal(changes[0].saved_price,unit);assert.equal(changes[0].current_price,unit-100);
    assert.ok(changes[0].saved_stock>0);assert.equal(changes[0].current_stock,0);
    await t.q("UPDATE products SET sale=$1,stock=$2 WHERE id=$3",[p.sale,p.stock,p.id]);
  });
});
test("follow-ups identify delivery, cash and ageing exceptions and respect staff assignments",async()=>{
  await assert.rejects(tx(t=>followUps(t,guest)));
  await tx(async t=>{
    const ids=await t.q("SELECT id,number FROM orders ORDER BY number LIMIT 3");
    assert.equal(ids.length,3);
    const states=["Delivery failed","Delivered","Pending"];
    for(const [i,o] of ids.entries()){
      await t.q("UPDATE orders SET status=$1,assigned_to=NULL,created_at=now()-interval '2 days' WHERE id=$2",[states[i],o.id]);
      await t.q("UPDATE payments SET method='COD',status='Pending' WHERE order_id=$1",[o.id]);
    }
    const rows=await followUps(t,owner);
    assert.deepEqual(ids.map(o=>rows.find(r=>r.number===o.number)?.reason),["retry","cash","confirm"]);
    const staff=await followUps(t,employee);assert.ok(ids.every(o=>!staff.some(r=>r.number===o.number)));
    await t.q("UPDATE payments SET status='Paid' WHERE order_id=$1",[ids[1].id]);
    assert.ok(!(await followUps(t,owner)).some(r=>r.number===ids[1].number));
    throw new Error("rollback follow-up fixtures");
  }).catch(e=>{if(e.message!=="rollback follow-up fixtures")throw e;});
});
let customer, other, order;
test("owner dashboard modules and employee overview load with seeded orders", async () => {
  for (const page of [
    "overview",
    "orders",
    "tasks",
    "products",
    "inventory",
    "brands",
    "categories",
    "coupons",
    "customers",
    "team",
    "shipping",
    "content",
    "settings",
    "reports",
    "support",
    "notifications",
    "activity",
    "payments",
  ]) {
    const result = await tx((t) => adminRead(t, owner, page, {}));
    assert.ok(result, page);
  }
  const own = await tx((t) => adminRead(t, employee, "overview", {}));
  assert.equal(own.money, null);
});

test("database catalogue, search, filters and public product information", async () => {
  assert.equal((await tx((t) => catalogue(t, {}))).count, 6);
  assert.equal(
    (
      await tx((t) =>
        catalogue(t, { q: "Meridian", category: "Automatic", min: "100" }),
      )
    ).rows[0].id,
    p.id,
  );
  assert.equal((await tx((t) => catalogue(t, { q: "nonexistent" }))).count, 0);
  const detail = await tx((t) => storeData(t, guest, ["product", p.slug], {}));
  assert.equal(detail.product.cost, undefined);
});
test("registration merges the guest bag and wishlist, authenticates and recovers access", async () => {
  await tx((t) =>
    shopping(t, guest, "cart", { id: p.id, quantity: 1, mode: "add" }),
  );
  await tx((t) => shopping(t, guest, "wishlist", { id: p.id }));
  const b = {
    name: "Test customer",
    email: "customer@example.test",
    password: "A-long-test-password",
    role: "super-admin",
  };
  const account = await tx((t) =>
    authAction(t, "register", b, { guest: "guest-test" }),
  );
  customer = await tx((t) => actor(t, { session: account.session }));
  assert.equal(customer.user.role, "customer");
  assert.equal(
    (await tx((t) => quote(t, customer, "Dhaka", ""))).items.length,
    1,
  );
  assert.equal(
    (await tx((t) => storeData(t, customer, ["wishlist"], {}))).rows.length,
    1,
  );
  await assert.rejects(
    tx((t) =>
      authAction(t, "login", { ...b, password: "a-false-password" }, {}),
    ),
  );
  const second = await tx((t) =>
    authAction(t, "register", { ...b, email: "second@example.test" }, {}),
  );
  const reset = await tx((t) =>
    authAction(
      t,
      "recover",
      {
        email: "second@example.test",
        password: "another-correct-password",
        recovery: second.recovery,
      },
      {},
    ),
  );
  assert.ok(reset.recovery);
  assert.equal(
    (await tx((t) => actor(t, { session: second.session }))).user,
    null,
  );
  const login = await tx((t) =>
    authAction(
      t,
      "login",
      { email: "second@example.test", password: "another-correct-password" },
      {},
    ),
  );
  other = await tx((t) => actor(t, { session: login.session }));
});
test("COD checkout snapshots server prices, rejects online status and replays without another deduction", async () => {
  await tx((t) => shopping(t, customer, "cart", { id: p.id, quantity: 2 }));
  await assert.rejects(
    tx((t) => shopping(t, customer, "checkout", { ...req, method: "paid" })),
  );
  const result = await tx((t) =>
    shopping(t, customer, "checkout", {
      ...req,
      total: 1,
      price: 1,
      payment_status: "Paid",
    }),
  );
  assert.deepEqual(
    await tx((t) => shopping(t, customer, "checkout", req)),
    result,
  );
  const number = result.redirect.split("/").pop();
  order = await tx((t) => orderDetail(t, customer, number));
  assert.equal(order.items[0].unit_price, unit);
  assert.equal(order.total, 2 * unit - Math.floor(2 * unit * 0.10));
  assert.equal(order.spend_percent,10);
  assert.equal(order.spend_minimum,25000);
  assert.equal(order.coupon,null);
  assert.equal((await tx(t=>t.one("SELECT amount FROM payments WHERE order_id=$1",[order.id]))).amount,order.total);
  assert.equal(order.payment_status, "Pending");
  assert.equal(order.internal_note, undefined);
  assert.equal(
    (await tx((t) => t.one("SELECT stock FROM products WHERE id=$1", [p.id])))
      .stock,
    p.stock - 2,
  );
  await assert.rejects(tx((t) => orderDetail(t, other, number)));
  await assert.rejects(tx((t) => orderDetail(t, guest, number, "01799999999")));
  assert.equal(
    (await tx((t) => orderDetail(t, guest, number, "01700000001"))).id,
    order.id,
  );
  assert.equal(
    (
      await tx((t) =>
        scopedRead(t, other, () =>
          t.q("SELECT number FROM orders WHERE id=$1", [order.id]),
        ),
      )
    ).length,
    0,
  );
  assert.equal(
    (
      await tx((t) =>
        scopedRead(t, customer, () =>
          t.q("SELECT number FROM orders WHERE id=$1", [order.id]),
        ),
      )
    ).length,
    1,
  );
  await assert.rejects(
    tx((t) => scopedRead(t, customer, () => t.q("UPDATE orders SET total=0"))),
  );
});
test("owner and moderator can assign a manual rider privately without creating an account", async () => {
  const save=(staff,version,name,phone)=>tx(t=>manage(t,staff,"rider.save",{id:order.id,version,name,phone}));
  const view=who=>tx(t=>adminRead(t,who,"order",{number:order.number}));
  const before=await view(manager);
  assert.equal(before.rider,null);
  assert.ok([owner,manager,employee].every(a=>before.staff.some(s=>s.id===a.user.id)));
  await assert.rejects(save(employee,null,"Test rider","01700000002"),/Permission denied/);
  await assert.rejects(save(guest,null,"Test rider","01700000002"));
  await assert.rejects(save(owner,null,"Test rider","123"),/mobile number/);
  await save(manager,null,"Test rider","+8801700000002");
  const saved=(await view(owner)).rider;
  assert.equal(saved.name,"Test rider"); assert.equal(saved.phone,"01700000002");
  assert.equal((await tx(t=>adminRead(t,owner,"orders",{status:"Pending"}))).rows.find(r=>r.id===order.id).delivery_person,"Test rider");
  const tracked=await tx(t=>orderDetail(t,guest,order.number,order.phone));
  assert.ok(!JSON.stringify(tracked).includes("01700000002"));
  await tx(t=>manage(t,owner,"assign",{id:order.id,assigned_to:owner.user.id}));
  await assert.rejects(tx(t=>manage(t,manager,"assign",{id:order.id,assigned_to:customer.user.id})));
  await tx(t=>manage(t,manager,"assign",{id:order.id,assigned_to:manager.user.id}));
  assert.equal((await view(owner)).rider.version,saved.version);
  await save(owner,saved.version,"Second rider","01800000003");
  await assert.rejects(save(manager,saved.version,"Other rider","01900000004"),/updated the delivery person/);
  const next=(await view(manager)).rider;
  await tx(t=>manage(t,manager,"rider.remove",{id:order.id,version:next.version}));
  assert.equal((await view(owner)).rider,null);
  await tx(t=>manage(t,owner,"assign",{id:order.id,assigned_to:""}));
});
test("assignment, employee permission boundaries, fulfilment, verified reviews, returns and recorded refunds", async () => {
  await assert.rejects(
    tx((t) => orderDetail(t, employee, order.number, undefined, true)),
  );
  await assert.rejects(
    tx((t) =>
      manage(t, employee, "staff", { id: employee.user.id, role: "admin" }),
    ),
  );
  await tx((t) =>
    manage(t, owner, "assign", { id: order.id, assigned_to: employee.user.id }),
  );
  assert.equal(
    (await tx((t) => orderDetail(t, employee, order.number, undefined, true)))
      .id,
    order.id,
  );
  await assert.rejects(
    tx((t) => changeStatus(t, employee, { id: order.id, status: "Confirmed" })),
  );
  await tx((t) =>
    changeStatus(t, manager, { id: order.id, status: "Confirmed" }),
  );
  for (const status of [
    "Processing",
    "Shipped",
    "Out for delivery",
    "Delivered",
  ])
    await tx((t) => changeStatus(t, employee, { id: order.id, status }));
  await assert.rejects(
    tx((t) => changeStatus(t, owner, { id: order.id, status: "Pending" })),
  );
  await tx((t) => manage(t, owner, "collection", { id: order.id }));
  await assert.rejects(
    tx((t) => manage(t, owner, "collection", { id: order.id })),
  );
  await tx((t) =>
    customerAction(t, customer, "review", {
      id: p.id,
      rating: 5,
      body: "Integration test review.",
    }),
  );
  await tx((t) =>
    customerAction(t, customer, "return", {
      id: order.id,
      reason: "Testing the return workflow.",
    }),
  );
  for (const status of ["Approved", "Received"])
    await tx((t) =>
      manage(t, owner, "returnDecision", { id: order.id, status }),
    );
  await assert.rejects(
    tx((t) =>
      manage(t, owner, "returnDecision", { id: order.id, status: "Received" }),
    ),
  );
  await tx((t) =>
    manage(t, owner, "refund", { id: order.id, amount: order.total }),
  );
  assert.equal(
    (await tx((t) => orderDetail(t, customer, order.number))).payment_status,
    "Refunded",
  );
  assert.equal(
    (
      await tx((t) =>
        t.one("SELECT count(*)::int n FROM payment_events WHERE order_id=$1", [
          order.id,
        ]),
      )
    ).n,
    2,
  );
  assert.equal(
    (await tx((t) => t.one("SELECT stock FROM products WHERE id=$1", [p.id])))
      .stock,
    p.stock,
  );
});
test("competing checkouts cannot oversell, cancellation restores stock exactly once", async () => {
  const product = await tx((t) =>
    t.one("SELECT * FROM products WHERE id<>$1 ORDER BY sku LIMIT 1", [p.id]),
  );
  await tx((t) =>
    manage(t, owner, "stock", {
      id: product.id,
      delta: 1 - product.stock,
      reason: "Single remaining unit",
    }),
  );
  const a = { user: null, owner: "g:a" },
    b = { user: null, owner: "g:b" };
  for (const who of [a, b])
    await tx((t) => shopping(t, who, "cart", { id: product.id, quantity: 1 }));
  const results = await Promise.allSettled(
    [a, b].map((who) =>
      tx((t) =>
        shopping(t, who, "checkout", { ...req, key: randomUUID(), coupon: "" }),
      ),
    ),
  );
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const successful = results.findIndex((r) => r.status === "fulfilled");
  const who = [a, b][successful];
  const o = await tx((t) =>
    orderDetail(t, who, results[successful].value.redirect.split("/").pop()),
  );
  await tx((t) =>
    changeStatus(t, owner, {
      id: o.id,
      status: "Cancelled",
      note: "Customer request",
    }),
  );
  await assert.rejects(
    tx((t) =>
      changeStatus(t, owner, { id: o.id, status: "Cancelled", note: "Repeat" }),
    ),
  );
  assert.equal(
    (
      await tx((t) =>
        t.one("SELECT stock FROM products WHERE id=$1", [product.id]),
      )
    ).stock,
    1,
  );
});
test("staff invitations, catalogue changes, promotions, CMS, reports, and audit", async () => {
  await tx((t) => manage(t, owner, "brand", { name: "Test brand" }));
  await tx((t) => manage(t, owner, "category", { name: "Test category" }));
  const draft = {
    ...p,
    id: null,
    name: "Test model",
    slug: "test-model",
    sku: "TEST-001",
    active: true,
    stock: 3,
  };
  await tx((t) => manage(t, manager, "product", draft));
  const created = await tx((t) =>
    t.one("SELECT * FROM products WHERE slug=$1", [draft.slug]),
  );
  await tx((t) => manage(t, owner, "product", { ...created, price: 21900 }));
  await tx((t) => manage(t, owner, "archive", { id: created.id }));
  assert.equal((await tx((t) => catalogue(t, { q: "TEST-001" }))).count, 0);
  await tx((t) =>
    manage(t, owner, "coupon", {
      code: "TEST100",
      kind: "fixed",
      amount: 100,
      active: true,
      product_id: p.id,
    }),
  );
  await tx((t) =>
    manage(t, owner, "settings", {
      key: "announcement",
      value: "Test announcement",
    }),
  );
  const inv = await tx((t) =>
    manage(t, owner, "invite", {
      email: "newstaff@example.test",
      role: "employee",
      permissions: ["orders.view"],
    }),
  );
  const link = new URL(inv.invite, "http://localhost:3000");
  const b = {
    email: "newstaff@example.test",
    name: "Test staff",
    password: "Another-test-password",
    invite: link.searchParams.get("invite"),
  };
  const accepted = await tx((t) => authAction(t, "invite.accept", b, {}));
  const staff = await tx((t) => actor(t, { session: accepted.session }));
  assert.equal(staff.user.role, "employee");
  assert.deepEqual(staff.user.permissions, ["orders.view"]);
  await assert.rejects(
    tx((t) =>
      manage(t, staff, "stock", { id: p.id, delta: 1, reason: "Test" }),
    ),
  );
  await assert.rejects(tx((t) => adminRead(t, staff, "team", {})));
  for (const type of [
    "Orders",
    "Daily receipts",
    "Monthly receipts",
    "Yearly receipts",
    "Merchandise margin",
    "Inventory",
    "Brands",
    "Refunds",
    "Cancellations",
  ])
    assert.ok(Array.isArray(await tx((t) => report(t, owner, type))));
  await assert.rejects(tx((t) => report(t, employee, "Payments")));
  assert.ok((await tx((t) => adminRead(t, owner, "activity", {}))).rows.length);
});

test("COD status changes keep receipts, cancellations and refunds consistent", async () => {
  const buyer = { user: null, owner: "g:payment-status-test" };
  await tx(t => shopping(t, buyer, "cart", { id: p.id, quantity: 1 }));
  const placed = await tx(t => shopping(t, buyer, "checkout", { ...req, key: randomUUID(), coupon: "" }));
  const number = placed.redirect.split("/").pop();
  const { id, total } = await tx(t => orderDetail(t, buyer, number));
  const update = (status, revision, staff = manager) =>
    tx(t => manage(t, staff, "payment.status", { id, status, revision }));
  const overview = () => tx(async t => (await adminRead(t, owner, "overview", {})).money);
  const initial = await overview();
  await assert.rejects(update("Paid", 0, employee), /Permission denied/);
  await assert.rejects(update("Refunded", 0), /unavailable/);
  await update("Failed", 0);
  await update("Pending", 1);
  await assert.rejects(update("Paid", 0), /changed/);
  await update("Cancelled", 2);
  assert.equal((await overview()).pending, initial.pending - total);
  assert.equal((await tx(t => orderDetail(t, buyer, number))).status, "Pending");
  await update("Pending", 3);
  await update("On hold", 4);
  assert.equal((await overview()).pending, initial.pending);
  await update("Paid", 5);
  await update("Paid", 5);
  const collected = await overview();
  assert.equal(collected.pending, initial.pending - total);
  assert.equal(collected.collected, initial.collected + total);
  await assert.rejects(update("Cancelled", 6), /unavailable/);
  const events = await tx(t => t.q("SELECT kind,amount FROM payment_events WHERE order_id=$1", [id]));
  assert.deepEqual(events, [{ kind: "Collection", amount: total }]);
  await tx(t => changeStatus(t, owner, { id, status: "Cancelled", note: "Order cancelled after cash was received" }));
  assert.equal((await tx(t => orderDetail(t, buyer, number))).payment_status, "Paid");
  const refund = (amount, previous_refunded) => tx(t => manage(t, owner, "refund", { id, amount, previous_refunded }));
  await refund(100, 0);
  await assert.rejects(refund(100, 0));
  await refund(total - 100, 100);
  assert.equal((await tx(t => orderDetail(t, buyer, number))).payment_status, "Refunded");
  assert.equal((await overview()).refunds, initial.refunds + total);
});

test("gateway payments stay provider-verified and cancelling a held order closes collection", async () => {
  const buyer = { user: null, owner: "g:held-order-test" };
  await tx(t => shopping(t, buyer, "cart", { id: p.id, quantity: 1 }));
  const placed = await tx(t => shopping(t, buyer, "checkout", { ...req, key: randomUUID(), coupon: "" }));
  const number = placed.redirect.split("/").pop();
  const { id } = await tx(t => orderDetail(t, buyer, number));
  const update = (status, revision) => tx(t => manage(t, owner, "payment.status", { id, status, revision }));
  await tx(t => t.q("UPDATE payments SET method='SSLCOMMERZ' WHERE order_id=$1", [id]));
  await assert.rejects(update("Paid", 0), /manual changes/);
  await tx(t => t.q("UPDATE payments SET method='COD' WHERE order_id=$1", [id]));
  await update("On hold", 0);
  await tx(t => changeStatus(t, owner, { id, status: "Cancelled", note: "Customer cancelled" }));
  assert.equal((await tx(t => orderDetail(t, buyer, number))).payment_status, "Cancelled");
  await assert.rejects(update("Pending", 2), /manual changes/);
});
