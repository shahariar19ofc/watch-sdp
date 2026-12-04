import { z } from "zod";
import { requireThat, type Row } from "./security.ts";
import type { Tx } from "./database.ts";
import type { Actor } from "./identity.ts";
export function gatewayReady() {
  return !!(
    process.env.SSLCOMMERZ_STORE_ID &&
    process.env.SSLCOMMERZ_STORE_PASSWORD &&
    process.env.WATCH_ZONE_PUBLIC_ORIGIN?.startsWith("https://") &&
    ["sandbox", "live"].includes(process.env.SSLCOMMERZ_MODE || "")
  );
}
const host = () =>
  process.env.SSLCOMMERZ_MODE === "live"
    ? "https://securepay.sslcommerz.com"
    : "https://sandbox.sslcommerz.com";
export async function startPayment(t: Tx, a: Actor, number: string) {
  requireThat(gatewayReady(), "Online payments are unavailable.", 503);
  const o = await t.one(
    "SELECT o.*,p.status payment_status,p.method,p.gateway_url FROM orders o JOIN payments p ON p.order_id=o.id WHERE o.number=$1 AND o.owner=$2 FOR UPDATE OF p",
    [number, a.owner],
  );
  requireThat(
    o &&
      o.status === "Pending" &&
      o.method === "SSLCOMMERZ" &&
      o.payment_status === "Pending",
    "This order is unavailable for online payment.",
    409,
  );
  if (o.gateway_url) return { gateway: o.gateway_url };
  const base = process.env.WATCH_ZONE_PUBLIC_ORIGIN!.replace(/\/$/, "");
  const params = new URLSearchParams({
    store_id: process.env.SSLCOMMERZ_STORE_ID!,
    store_passwd: process.env.SSLCOMMERZ_STORE_PASSWORD!,
    total_amount: String(o.total),
    currency: "BDT",
    tran_id: o.number,
    success_url: base + "/api/payments/return",
    fail_url: base + "/api/payments/return",
    cancel_url: base + "/api/payments/return",
    ipn_url: base + "/api/payments/ipn",
    cus_name: o.name,
    cus_email: o.email,
    cus_add1: o.address,
    cus_city: o.area,
    cus_state: o.district,
    cus_country: "Bangladesh",
    cus_phone: o.phone,
    shipping_method: "Courier",
    ship_name: o.name,
    ship_add1: o.address,
    ship_city: o.area,
    ship_state: o.district,
    ship_country: "Bangladesh",
    product_name: "Watch Zone order " + o.number,
    product_category: "Watches",
    product_profile: "general",
  });
  const res = await fetch(host() + "/gwprocess/v4/api.php", {
    method: "POST",
    body: params,
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
  });
  requireThat(res.ok, "Payment provider unavailable.", 502);
  const payload = await res.json();
  requireThat(
    payload.status === "SUCCESS" && typeof payload.GatewayPageURL === "string",
    "The provider could not open a payment session.",
    502,
  );
  const url = new URL(payload.GatewayPageURL);
  requireThat(
    url.protocol === "https:" &&
      (url.hostname === "sslcommerz.com" ||
        url.hostname.endsWith(".sslcommerz.com")),
    "Unexpected payment destination.",
    502,
  );
  await t.q("UPDATE payments SET gateway_url=$1 WHERE order_id=$2", [
    url.href,
    o.id,
  ]);
  return { gateway: url.href };
}
export function verifiedPayment(response: Row, expected: Row, valId: string) {
  requireThat(
    ["VALID", "VALIDATED"].includes(response.status) &&
      response.val_id === valId &&
      response.tran_id === expected.number &&
      response.currency === "BDT" &&
      Number(response.amount) === expected.total &&
      String(response.risk_level) === "0",
    "Payment could not be verified.",
    422,
  );
}
export async function readVerification(valId: string) {
  requireThat(gatewayReady(), "Online payments are unavailable.", 503);
  z.string()
    .regex(/^[\w.-]{1,100}$/)
    .parse(valId);
  const params = new URLSearchParams({
    val_id: valId,
    store_id: process.env.SSLCOMMERZ_STORE_ID!,
    store_passwd: process.env.SSLCOMMERZ_STORE_PASSWORD!,
    format: "json",
    v: "1",
  });
  const res = await fetch(
    host() + "/validator/api/validationserverAPI.php?" + params,
    { cache: "no-store", signal: AbortSignal.timeout(12000) },
  );
  requireThat(res.ok, "Payment verification service unavailable.", 502);
  return res.json();
}
export async function reconcile(t: Tx, response: Row, valId: string) {
  const o = await t.one(
    "SELECT o.id,o.number,o.total,o.status,o.user_id,p.status payment_status,p.provider_reference FROM orders o JOIN payments p ON p.order_id=o.id WHERE o.number=$1 AND p.method='SSLCOMMERZ' FOR UPDATE OF p",
    [response.tran_id || ""],
  );
  requireThat(o, "Unknown payment.", 404);
  verifiedPayment(response, o, valId);
  if (o.provider_reference === valId) return o.number;
  requireThat(
    !o.provider_reference &&
      o.payment_status === "Pending" &&
      o.status !== "Cancelled",
    "Payment requires merchant reconciliation.",
    409,
  );
  await t.q(
    "UPDATE payments SET status='Paid',provider_reference=$2,updated_at=now() WHERE order_id=$1",
    [o.id, valId],
  );
  if (o.user_id)
    await t.q("INSERT INTO notifications(user_id,message) VALUES($1,$2)", [
      o.user_id,
      o.number + " · Payment confirmed",
    ]);
  await t.q(
    "INSERT INTO audit_logs(action,resource,details) VALUES('Verified gateway payment',$1,$2)",
    [o.number, valId],
  );
  return o.number;
}
