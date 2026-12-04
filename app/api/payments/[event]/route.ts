import { NextRequest, NextResponse } from "next/server";
import { gatewayReady, readVerification, reconcile } from "@/lib/gateway";
import { transaction } from "@/lib/database";
import { ShopError } from "@/lib/security";
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ event: string }> },
) {
  const { event } = await params;
  if (!gatewayReady())
    return new Response("Online payments unavailable", { status: 503 });
  if (!["ipn", "return"].includes(event))
    return new Response(null, { status: 404 });
  try {
    const body = await request.formData();
    const val = String(body.get("val_id") || "");
    let number = String(body.get("tran_id") || "");
    if (val) {
      const verified = await readVerification(val);
      number = await transaction((t) => reconcile(t, verified, val));
    } else if (event === "ipn")
      return new Response("Missing validation reference", { status: 400 });
    if (event === "return")
      return NextResponse.redirect(
        new URL(
          /^WZ-[A-F0-9]{12}$/.test(number) ? "/order/" + number : "/track",
          process.env.WATCH_ZONE_PUBLIC_ORIGIN,
        ),
        303,
      );
    return new Response("OK");
  } catch (e) {
    return new Response(
      e instanceof ShopError ? e.message : "Payment verification is pending",
      { status: e instanceof ShopError ? e.status : 503 },
    );
  }
}
