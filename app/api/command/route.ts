import { saveImage } from "@/lib/media";
import { startPayment } from "@/lib/gateway";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { transaction } from "@/lib/database";
import { actor, authAction, throttle } from "@/lib/identity";
import { shopping, orderDetail, normalizePhone } from "@/lib/commerce";
import { customerAction, manage } from "@/lib/operations";
import { measurementAction, giftAction } from "@/lib/watch-tools";
import { token, requireThat, ShopError, type Row, can } from "@/lib/security";
export const runtime = "nodejs";
export async function POST(req: NextRequest) {
  try {
    const origin = req.headers.get("origin");
    requireThat(
      !origin ||
        new URL(origin).host ===
          (process.env.WATCH_ZONE_PUBLIC_ORIGIN
            ? new URL(process.env.WATCH_ZONE_PUBLIC_ORIGIN).host
            : req.headers.get("host")),
      "Origin check failed.",
      403,
    );
    requireThat(
      req.headers.get("content-type")?.startsWith("application/json"),
      "Send a JSON request.",
      415,
    );
    const raw = await req.text();
    requireThat(raw.length < 4000000, "File or request is too large.", 413);
    const { action, ...b } = JSON.parse(raw);
    requireThat(typeof action === "string", "Missing action.");
    const session = req.cookies.get("wz_session")?.value,
      guest = req.cookies.get("wz_guest")?.value || token();
    if (
      [
        "register",
        "login",
        "recover",
        "invite.accept",
        "track",
        "contact",
        "newsletter",
        "gift.create",
        "gift.vote",
        "measurement.request",
        "remote.reset",
      ].includes(action)
    )
      await throttle(
        action + ":" + (req.headers.get("x-real-ip") || "local"),
        action === "track" ? 30 : 20,
      );
    const result: Row = await transaction(async (t) => {
      if (
        [
          "login",
          "logout",
          "register",
          "recover",
          "password",
          "invite.accept",
        ].includes(action)
      )
        return authAction(t, action, b, { session, guest });
      const a = await actor(t, { session, guest });
      if (action === "measurement.request" || action === "measurement.publish")
        return measurementAction(t,a,action,b);
      if (action === "gift.create" || action === "gift.vote")
        return giftAction(t,a,action,b);
      if (action === "payment.start")
        return startPayment(t, a, z.string().max(30).parse(b.number));
      if (action === "language")
        return { language: z.enum(["en", "bn"]).parse(b.language) };
      if (action === "track")
        return {
          order: await orderDetail(
            t,
            { user: null, owner: "none" },
            z.string().max(40).parse(b.number).trim().toUpperCase(),
            normalizePhone(b.phone),
          ),
        };
      if (action === "remote.reset") {
        requireThat(
          process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY,
          "Email recovery is unavailable.",
        );
        const { createClient } = await import("@supabase/supabase-js");
        const provider = createClient(
          process.env.SUPABASE_URL,
          process.env.SUPABASE_PUBLISHABLE_KEY,
          { auth: { persistSession: false } },
        );
        const s = await provider.auth.setSession({
          access_token: z.string().max(8000).parse(b.access_token),
          refresh_token: z.string().max(2000).parse(b.refresh_token),
        });
        requireThat(s.data.user, "Recovery link expired.");
        const p = await provider.auth.updateUser({
          password: z.string().min(10).max(200).parse(b.password),
        });
        requireThat(!p.error, "Password update failed.");
        await t.q("DELETE FROM sessions WHERE user_id=$1", [s.data.user.id]);
        return { message: "Password updated. You can now sign in." };
      }
      if (action === "upload") {
        requireThat(
          can(a.user, "products.manage") || can(a.user, "settings.manage"),
          "Permission denied.",
          403,
        );
        const image = z.string().max(3600000).parse(b.image);
        const buf = Buffer.from(image, "base64");
        const jpeg = buf[0] === 255 && buf[1] === 216 && buf[2] === 255,
          png = buf
            .subarray(0, 8)
            .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
          webp =
            buf.toString("ascii", 0, 4) === "RIFF" &&
            buf.toString("ascii", 8, 12) === "WEBP";
        requireThat(jpeg || png || webp, "Use a JPEG, PNG, or WebP image.");
        return saveImage(t,buf);
      }
      if (["cart", "wishlist", "checkout", "quote"].includes(action))
        return shopping(t, a, action, b);
      if (
        [
          "profile",
          "address",
          "address.remove",
          "review",
          "return",
          "contact",
          "newsletter",
        ].includes(action)
      )
        return customerAction(t, a, action, b);
      return manage(t, a, action, b);
    });
    const { session: newSession, clear, language, ...out } = result;
    const res = NextResponse.json(out);
    const options = {
      httpOnly: true,
      sameSite: "lax" as const,
      secure:
        process.env.WATCH_ZONE_PUBLIC_ORIGIN?.startsWith("https://") || false,
      path: "/",
    };
    if (!req.cookies.get("wz_guest") || clear)
      res.cookies.set("wz_guest", clear ? token() : guest, {
        ...options,
        maxAge: 86400 * 90,
      });
    if (newSession)
      res.cookies.set("wz_session", newSession, {
        ...options,
        maxAge: 86400 * 7,
      });
    if (clear) res.cookies.delete("wz_session");
    if (language)
      res.cookies.set("wz_lang", language, { ...options, maxAge: 31536000 });
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (e) {
    let message = "The request could not be completed.",
      status = 500;
    if (e instanceof ShopError) {
      message = e.message;
      status = e.status;
    } else if (e instanceof z.ZodError) {
      message = e.issues
        .map(
          (i) => (i.path.join(".") ? i.path.join(".") + " · " : "") + i.message,
        )
        .join(" ");
      status = 400;
    } else if (e instanceof SyntaxError) {
      message = "Invalid request format.";
      status = 400;
    } else if (e && typeof e === "object" && "code" in e) {
      if (e.code === "23505") {
        message = "This record already exists.";
        status = 409;
      } else if (
        ["23503", "23514", "22007", "22P02"].includes(String(e.code))
      ) {
        message = "Please check your values and selected records.";
        status = 400;
      }
    }
    if (status === 500)
      console.error(
        "WATCH ZONE command error",
        e instanceof Error ? e.message : "unknown",
      );
    return NextResponse.json({ error: message }, { status });
  }
}
