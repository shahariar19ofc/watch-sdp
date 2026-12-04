import { cookies } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { transaction } from "@/lib/database";
import { actor } from "@/lib/identity";
import { storeData } from "@/lib/read";
import { ShopError, homeFor } from "@/lib/security";
import { gatewayReady } from "@/lib/gateway";
import { Store } from "@/components/Store";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Props = {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
export async function generateMetadata({ params }: Props) {
  const path = (await params).path || [];
  const title = path[path.length - 1]?.replaceAll("-", " ");
  if (path[0] === "gift-vote" && path[1]) return { title: "Gift shortlist", robots: { index: false, follow: false } };
  if (path[0] === "product") {
    const p = await transaction((t) =>
      t.one(
        "SELECT name,description,images,seo_title,seo_description FROM products WHERE slug=$1 AND active",
        [path[1] || ""],
      ),
    );
    if (p)
      return {
        title: p.seo_title || p.name,
        description: p.seo_description || p.description,
        openGraph: {
          title: p.name,
          description: p.description,
          images: p.images,
        },
        alternates: {
          canonical:
            (process.env.WATCH_ZONE_PUBLIC_ORIGIN || "http://localhost:3000") +
            "/product/" +
            path[1],
        },
      };
  }
  return title ? { title: title.charAt(0).toUpperCase() + title.slice(1) } : {};
}
export default async function Page({ params, searchParams }: Props) {
  const [p, query, c] = await Promise.all([params, searchParams, cookies()]);
  const path = p.path || [],
    [page] = path;
  const f = Object.fromEntries(
    Object.entries(query).map(([k, v]) => [
      k,
      Array.isArray(v) ? v[0] : v || "",
    ]),
  );
  const props = await transaction(async (t) => {
    const a = await actor(t, {
      session: c.get("wz_session")?.value,
      guest: c.get("wz_guest")?.value,
    });
    if (
      ["account", "super-admin", "admin", "employee"].includes(page) &&
      !a.user
    )
      redirect("/login");
    if (
      ["super-admin", "admin", "employee"].includes(page) &&
      page !== a.user?.role
    )
      redirect(homeFor(a.user!.role));
    const settings = Object.fromEntries(
      (await t.q("SELECT key,value FROM settings")).map((r) => [
        r.key,
        r.value,
      ]),
    );
    const maintenance =
      settings.maintenance === "true" &&
      ![
        "login",
        "register",
        "account",
        "super-admin",
        "employee",
        "admin",
      ].includes(page) &&
      !a.user?.role?.includes("admin");
    const data = maintenance ? {} : await storeData(t, a, path, f);
    const bag = await t.one(
      "SELECT coalesce(sum(quantity),0)::int n FROM cart_items WHERE owner=$1",
      [a.owner],
    );
    const wish = await t.q(
      "SELECT product_id FROM wishlist_items WHERE owner=$1",
      [a.owner],
    );
    return {
      path: maintenance ? ["maintenance"] : path,
      f,
      data,
      user: a.user,
      settings,
      bag: bag!.n,
      wish: wish.map((r) => r.product_id),
      bn: c.get("wz_lang")?.value === "bn",
      onlinePayment: gatewayReady(),
      remoteAuth: !!process.env.SUPABASE_URL,
    };
  }).catch((e) => {
    if (e instanceof ShopError && e.status === 404) notFound();
    if (e instanceof ShopError && e.status === 403) redirect("/account");
    throw e;
  });
  const serial = JSON.parse(JSON.stringify(props));
  return (
    <>
      {page === "product" && props.data.product && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "Product",
              name: props.data.product.name,
              sku: props.data.product.sku,
              image: props.data.product.images,
              offers: {
                "@type": "Offer",
                priceCurrency: "BDT",
                price: props.data.product.sale ?? props.data.product.price,
                availability: props.data.product.stock
                  ? "https://schema.org/InStock"
                  : "https://schema.org/OutOfStock",
              },
            }).replaceAll("<", "\\u003c"),
          }}
        />
      )}
      <Store {...serial} />
    </>
  );
}
