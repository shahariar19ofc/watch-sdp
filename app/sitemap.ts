import { transaction } from "@/lib/database";
export const dynamic = "force-dynamic";
export default async function sitemap() {
  const base = process.env.WATCH_ZONE_PUBLIC_ORIGIN || "http://localhost:3000";
  const rows = await transaction((t) =>
    t.q(
      "SELECT '/product/'||slug path FROM products WHERE active UNION ALL SELECT '/'||slug FROM pages",
    ),
  );
  return ["", "/shop", "/brands", "/guides", ...rows.map((r) => r.path)].map(
    (p) => ({ url: base + p }),
  );
}
