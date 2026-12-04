import { NextRequest } from "next/server";
import { actor } from "@/lib/identity";
import { transaction } from "@/lib/database";
import { report } from "@/lib/reports";
import { ShopError } from "@/lib/security";
export async function GET(r: NextRequest) {
  try {
    const p = r.nextUrl.searchParams,
      type = p.get("type") || "Orders";
    const rows = await transaction(async (t) =>
      report(
        t,
        await actor(t, { session: r.cookies.get("wz_session")?.value }),
        type,
        p.get("from") || "",
        p.get("to") || "",
      ),
    );
    const keys = Object.keys(rows[0] || {});
    const cell = (v: unknown) => {
      const s = String(v ?? "");
      return (
        '"' +
        (/^[=+@\-\t\r]/.test(s) ? "'" : "") +
        s.replaceAll('"', '""') +
        '"'
      );
    };
    return new Response(
      "\uFEFF" +
        [keys, ...rows.map((x) => keys.map((k) => x[k]))]
          .map((line) => line.map(cell).join(","))
          .join("\r\n"),
      {
        headers: {
          "Content-Type": "text/csv;charset=utf-8",
          "Cache-Control": "no-store",
          "Content-Disposition":
            'attachment; filename="watch-zone-' +
            type.toLowerCase().replaceAll(" ", "-") +
            '.csv"',
        },
      },
    );
  } catch (e) {
    return new Response(
      e instanceof ShopError ? e.message : "Unable to generate report",
      { status: e instanceof ShopError ? e.status : 400 },
    );
  }
}
