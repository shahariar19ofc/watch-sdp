import { test } from "node:test";
import assert from "node:assert/strict";
import { gatewayReady, verifiedPayment, reconcile } from "../lib/gateway.ts";
test("gateway is disabled without merchant configuration", () => {
  delete process.env.SSLCOMMERZ_STORE_ID;
  assert.equal(gatewayReady(), false);
});
test("gateway verification checks reference, order, eligibility, value, risk and BDT", () => {
  const order = { number: "WZ-TEST", total: 2100 };
  const verified = {
    val_id: "validation123",
    tran_id: order.number,
    status: "VALID",
    amount: "2100.00",
    currency: "BDT",
    risk_level: "0",
  };
  assert.doesNotThrow(() => verifiedPayment(verified, order, "validation123"));
  for (const patch of [
    { currency: "USD" },
    { val_id: "unrelated" },
    { tran_id: "OTHER" },
    { amount: "2099.99" },
    { risk_level: "1" },
    { status: "FAILED" },
  ])
    assert.throws(() =>
      verifiedPayment({ ...verified, ...patch }, order, "validation123"),
    );
});
test("a repeated provider verification leaves the payment ledger unchanged", async () => {
  const order = {
    id: "order-id",
    number: "WZ-TEST",
    total: 2100,
    payment_status: "Paid",
    provider_reference: "existing",
  };
  let writes = 0;
  const t = {
    one: async () => order,
    q: async () => {
      writes++;
      return [];
    },
  };
  assert.equal(
    await reconcile(
      t,
      {
        val_id: "existing",
        tran_id: order.number,
        status: "VALIDATED",
        amount: 2100,
        currency: "BDT",
        risk_level: "0",
      },
      "existing",
    ),
    order.number,
  );
  assert.equal(writes, 0);
});
