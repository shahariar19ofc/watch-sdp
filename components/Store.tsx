"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  Heart,
  ShoppingBag,
  UserRound,
  Menu,
  X,
  Truck,
  MapPin,
  MoveUpRight,
  ChevronDown,
  Compass,
  WalletCards,
  Headphones,
  SlidersHorizontal,
} from "lucide-react";
import {
  ShopContext,
  Brand,
  useShop,
  Grid,
  Empty,
  Form,
  Field,
  type Props,
} from "./ui";
import { Commerce, Auth, Account, OrderView } from "./Customer";
import { Dashboard } from "./Dashboard";
import { FitStudio, GiftVote, WishlistChanges } from "./WatchTools";
import type { Row } from "@/lib/security";
export function Store(props: Props) {
  const router = useRouter();
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(""), 4800);
    return () => clearTimeout(timeout);
  }, [notice]);
  async function run(
    action: string,
    b: Row = {},
    options: { quiet?: boolean; refresh?: boolean } = {},
  ): Promise<Row> {
    try {
      const res = await fetch("/api/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...b }),
      });
      const v = await res.json();
      if (!res.ok) {
        setNotice(v.error || "Request failed.");
        return v;
      }
      if (v.recovery) {
        sessionStorage.setItem("wz-recovery", v.recovery);
      }
      if (v.redirect) {
        router.push(v.redirect);
        router.refresh();
      } else if (options.refresh !== false) router.refresh();
      if (v.message && !options.quiet) setNotice(v.message);
      return v;
    } catch {
      setNotice("Connection interrupted. Please try again.");
      return { error: "Connection interrupted. Please try again." };
    }
  }
  return (
    <ShopContext.Provider value={{ ...props, run, tell: setNotice }}>
      <a href="#main" className="skip">
        Skip to content
      </a>
      <Header />
      <main id="main">
        <Body key={props.path.join("/")} />
      </main>
      <Footer />
      {notice && (
        <div className="toast" role="status">
          {notice}
          <button aria-label="Dismiss" onClick={() => setNotice("")}>
            <X size={15} />
          </button>
        </div>
      )}
    </ShopContext.Provider>
  );
}
function Header() {
  const { bag, user, bn, t, run, settings, path } = useShop();
  const [open, setOpen] = useState("");
  const toggle = (v: string) => setOpen(open === v ? "" : v);
  const links = [
    ["/shop", "Shop watches"],
    ["/categories", "Collections"],
    ["/brands", "Brands"],
    ["/guides", "Journal"],
    ["/fit-studio", "Fit Studio"],
    ["/gift-vote", "Gift Vote"],
  ];
  return (
    <>
      <div className="announcement">
        <div className="shell">
          <span>
            <Truck size={14} />
            {bn ? "সারা বাংলাদেশে ক্যাশ অন ডেলিভারি" : settings.announcement}
          </span>
          <div>
            <a href="/track">{t("Track order")}</a>
            <i />{" "}
            <button
              onClick={() =>
                void run("language", { language: bn ? "en" : "bn" })
              }
            >
              {bn ? "English" : "বাংলা"}
            </button>
          </div>
        </div>
      </div>
      <header className="site-header">
        <div className="shell nav">
          <button
            className="mobile-menu icon"
            aria-label="Menu"
            onClick={() => toggle("menu")}
          >
            <Menu />
          </button>
          <Brand />
          <nav className="main-nav">
            {links.map(([href, label]) => (
              <a
                key={href}
                className={path[0] === href.slice(1) ? "active" : ""}
                href={href}
              >
                {t(label)}
              </a>
            ))}
          </nav>
          <div className="nav-tools">
            <button
              aria-label="Search"
              className="icon"
              onClick={() => toggle("search")}
            >
              <Search />
            </button>
            <a
              href={
                user
                  ? user.role === "customer"
                    ? "/account"
                    : "/" + user.role
                  : "/login"
              }
              aria-label="My account"
              className="icon"
            >
              <UserRound />
            </a>
            <a href="/wishlist" aria-label="Wishlist" className="icon fav-nav">
              <Heart />
            </a>
            <a
              href="/cart"
              aria-label={"Shopping bag, " + bag + " items"}
              className="icon bag-icon"
            >
              <ShoppingBag />
              {bag > 0 && <small>{bag}</small>}
            </a>
          </div>
        </div>
        {open === "menu" && (
          <nav className="mobile-nav">
            {links.map(([href, label]) => (
              <a href={href} key={href}>
                {t(label)}
              </a>
            ))}
            <a href="/wishlist">{t("Wishlist")}</a>
            <a href="/track">{t("Track order")}</a>
          </nav>
        )}
        {open === "search" && (
          <form className="quick-search shell" action="/shop">
            <Search size={18} />
            <input
              autoFocus
              name="q"
              aria-label="Search watches"
              placeholder={t("Search watches") + "…"}
            />
            <button>Search</button>
            <button
              type="button"
              onClick={() => setOpen("")}
              aria-label="Close search"
            >
              <X size={17} />
            </button>
          </form>
        )}
      </header>
    </>
  );
}
function Body() {
  const { path, data, t, bn } = useShop();
  const [p] = path;
  if (!p) return <Home />;
  if (p === "fit-studio") return <FitStudio />;
  if (p === "gift-vote") return <GiftVote />;
  if (p === "shop" || p === "wishlist") return <Catalogue />;
  if (["product", "cart", "checkout", "track"].includes(p)) return <Commerce />;
  if (p === "order")
    return (
      <div className="shell page">
        <OrderView o={data.order} />
      </div>
    );
  if (p === "account") return <Account />;
  if (["login", "register", "forgot-password", "reset-password"].includes(p))
    return <Auth />;
  if (["admin", "super-admin", "employee"].includes(p)) return <Dashboard />;
  if (p === "maintenance")
    return (
      <div className="reading">
        <h1>Back soon</h1>
        <p>The store is currently undergoing maintenance.</p>
      </div>
    );
  if (["brands", "categories", "guides"].includes(p))
    return (
      <div className="shell page">
        <p className="eyebrow">
          <Compass size={15} /> WATCH ZONE
        </p>
        <h1>
          {t(
            p === "brands"
              ? "Brands"
              : p === "guides"
                ? "Watch guides"
                : "Collections",
          )}
        </h1>
        <div className="directory">
          {data.rows.map((v: Row) => (
            <a
              key={v.id || v.slug}
              href={
                p === "guides"
                  ? "/" + v.slug
                  : "/shop?" +
                    (p === "brands" ? "brand" : "category") +
                    "=" +
                    encodeURIComponent(v.name)
              }
            >
              <span>
                {v.image && (
                  <img className="taxonomy-photo" src={v.image} alt="" />
                )}
                {p === "guides" && bn ? v.title_bn : v.name || v.title}
                {v.description && <small>{v.description}</small>}
              </span>
              <MoveUpRight size={19} />
            </a>
          ))}
        </div>
      </div>
    );
  return (
    <article className="reading">
      <a className="eyebrow" href="/">
        WATCH ZONE
      </a>
      <h1>{(bn && data.article.title_bn) || data.article.title}</h1>
      <div className="prose">
        {(bn && data.article.body_bn) || data.article.body}
      </div>
      {p === "contact" && (
        <Form action="contact" label="Send request">
          <Field name="email" label="Email" type="email" required />
          <Field name="message" label="Message" type="textarea" required />
        </Form>
      )}
    </article>
  );
}
function Home() {
  const { settings: s, data, t, bn } = useShop();
  const [filter, setFilter] = useState("All watches");
  const cats = [...new Set<string>(data.rows.map((p: Row) => p.category))];
  const choices = ["All watches", ...cats.slice(0, 3)];
  const rows = (
    filter === "All watches"
      ? data.rows
      : data.rows.filter((p: Row) => p.category === filter)
  ).slice(0, 4);
  return (
    <>
      {s.hero_visible === "true" && (
        <section
          className="hero"
          style={{ backgroundImage: 'url("' + s.hero_image + '")' }}
        >
          <div className="shell hero-inner">
            <div className="hero-copy">
              <div className="hero-kicker">
                <span /> {bn ? "সিগনেচার সংগ্রহ" : "THE SIGNATURE EDIT"}
              </div>
              <h1>
                {s.hero_title === "The Meridian Collection" ? (
                  bn ? (
                    <>
                      মেরিডিয়ান
                      <br />
                      <em>সংগ্রহ</em>
                    </>
                  ) : (
                    <>
                      The Meridian
                      <br />
                      <em>Collection.</em>
                    </>
                  )
                ) : (
                  s.hero_title
                )}
              </h1>
              <p>
                {bn && s.hero_copy.startsWith("Sculpted steel")
                  ? "সবুজ ডায়াল ও ব্রাশড স্টিলের মেলবন্ধন। আমাদের সিগনেচার সংগ্রহ ঘুরে দেখুন।"
                  : s.hero_copy}
              </p>
              <a className="hero-button" href={s.hero_link}>
                {bn ? "সংগ্রহ দেখুন" : s.hero_label}
                <MoveUpRight size={16} />
              </a>
            </div>
          </div>
        </section>
      )}
      <div className="services">
        <div className="shell">
          {[
            [Truck, "Nationwide delivery", "সারা দেশে ডেলিভারি", "/shipping"],
            [WalletCards, "Cash on delivery", "ক্যাশ অন ডেলিভারি", "/faq"],
            [Headphones, "Customer care", "গ্রাহক সেবা", "/contact"],
          ].map(([I, label, bl, href]) => {
            const Icon = I as typeof Truck;
            return (
              <a key={String(href)} href={String(href)}>
                <Icon size={20} strokeWidth={1.4} />
                {String(bn ? bl : label)}
              </a>
            );
          })}
        </div>
      </div>
      {s.featured_visible === "true" && (
        <section className="shell edit">
          <div className="edit-heading">
            <div>
              <p className="eyebrow">
                <span className="rule" />
                {bn ? "নির্বাচিত ঘড়ি" : "CURATED SELECTION"}
              </p>
              <h2>{bn ? "নির্বাচিত ঘড়ি" : "The Watch Edit"}</h2>
            </div>
            <a className="text-link" href="/shop">
              {t("Shop all")}
              <MoveUpRight size={15} />
            </a>
          </div>
          <div className="tabs">
            {choices.map((c) => (
              <button
                key={c}
                className={filter === c ? "selected" : ""}
                onClick={() => setFilter(c)}
              >
                {t(c)}
              </button>
            ))}
          </div>
          <Grid rows={rows} />
        </section>
      )}
      {data.sections?.map((s: Row) => {
        if (s.key === "categories")
          return (
            <section key={s.key} className="shell edit category-section">
              <h2>{t(s.title)}</h2>
              <div className="directory">
                {Array.from(
                  new Set<string>(data.facets.map((r: Row) => r.category)),
                ).map((v) => (
                  <a key={v} href={"/shop?category=" + encodeURIComponent(v)}>
                    {t(v)}
                    <MoveUpRight size={16} />
                  </a>
                ))}
              </div>
            </section>
          );
        if (s.key === "brands")
          return (
            <section key={s.key} className="band">
              <div className="shell">
                <p className="eyebrow">
                  <span className="rule" /> {t(s.title)}
                </p>
                <div className="brand-list">
                  {data.brands.map((b: Row) => (
                    <a
                      key={b.id}
                      href={"/shop?brand=" + encodeURIComponent(b.name)}
                    >
                      {b.name}
                    </a>
                  ))}
                </div>
              </div>
            </section>
          );
        if (s.key === "guides")
          return (
            <section key={s.key} className="shell edit">
              <div className="edit-heading">
                <div>
                  <p className="eyebrow">
                    <span className="rule" />
                    {t("Journal")}
                  </p>
                  <h2>{t(s.title)}</h2>
                </div>
              </div>
              <div className="directory">
                {data.guides.map((g: Row) => (
                  <a key={g.slug} href={"/" + g.slug}>
                    {bn ? g.title_bn : g.title}
                    <MoveUpRight size={18} />
                  </a>
                ))}
              </div>
            </section>
          );
        const items = data.sectionRows[s.key] || [];
        if (!items.length) return null;
        return (
          <section key={s.key} className="shell edit">
            <h2>{t(s.title)}</h2>
            {s.key === "reviews" ? (
              items.map((r: Row) => (
                <blockquote key={r.slug + r.author}>
                  <p>{r.body}</p>
                  <cite>
                    {r.author} · {r.name} · {r.rating}/5
                  </cite>
                </blockquote>
              ))
            ) : (
              <Grid rows={items} />
            )}
          </section>
        );
      })}
    </>
  );
}
function Catalogue() {
  const { data, f, path, t } = useShop();
  const wish = path[0] === "wishlist";
  const [show, setShow] = useState(false);
  const [page] = path;
  const query = (over: Record<string, string>) =>
    "/shop?" + new URLSearchParams({ ...f, ...over }).toString();
  const specs: Record<string, string> = {
    movement: "Movement",
    strap: "Strap",
    dial: "Dial",
    case: "Case",
    water: "Water resistance",
    gender: "Gender",
  };
  return (
    <div className="shell page">
      <p className="eyebrow">
        <span className="rule" /> WATCH ZONE
      </p>
      <h1>{t(wish ? "Wishlist" : "All watches")}</h1>
      {wish && <WishlistChanges/>}
      {!wish && (
        <>
          <form className="catalog-bar" action="/shop">
            {Object.entries(f)
              .filter(([k]) => !["q", "sort", "page"].includes(k))
              .map(([k, v]) => (
                <input key={k} type="hidden" name={k} value={v} />
              ))}
            <label className="searchbox">
              <Search size={18} />
              <input
                name="q"
                aria-label="Search watches"
                defaultValue={f.q}
                placeholder={t("Search watches")}
              />
            </label>
            <button
              type="button"
              className="outline"
              onClick={() => setShow(!show)}
            >
              <SlidersHorizontal size={16} />
              {t("Filters")}
            </button>
            <select
              name="sort"
              aria-label="Sort by"
              defaultValue={f.sort || "featured"}
              onChange={(e) => e.currentTarget.form?.requestSubmit()}
            >
              {Object.entries({
                featured: "Featured",
                newest: "Newest",
                low: "Price: low to high",
                high: "Price: high to low",
                best: "Best sellers",
                rating: "Highest rated",
              }).map(([v, l]) => (
                <option key={v} value={v}>
                  {t(l)}
                </option>
              ))}
            </select>
            <button className="button small">{t("Search")}</button>
          </form>
          {show && (
            <form className="filters" action="/shop">
              <input type="hidden" name="q" value={f.q || ""} />
              <input type="hidden" name="sort" value={f.sort || "featured"} />
              {Object.entries({
                brand: "Brand",
                category: "Category",
                ...specs,
              }).map(([key, label]) => (
                <Field
                  key={key}
                  name={key}
                  label={label}
                  defaultValue={f[key] || ""}
                  options={[
                    { value: "", label: "All" },
                    ...Array.from(
                      new Set<string>(
                        data.facets
                          .map((r: Row) => r[key] || r.specs[label])
                          .filter(Boolean),
                      ),
                    ),
                  ]}
                />
              ))}
              <Field
                name="min"
                label="Minimum price"
                type="number"
                min={0}
                defaultValue={f.min}
              />
              <Field
                name="max"
                label="Maximum price"
                type="number"
                min={0}
                defaultValue={f.max}
              />
              <label>
                <input
                  type="checkbox"
                  name="stock"
                  defaultChecked={!!f.stock}
                />{" "}
                {t("In stock")}
              </label>
              <label>
                <input type="checkbox" name="sale" defaultChecked={!!f.sale} />{" "}
                Special offers
              </label>
              <button className="button">{t("Apply")}</button>
            </form>
          )}
          <div className="results">
            <span>{data.count} {data.count===1?"watch":"watches"}</span>
            {Object.entries(f)
              .filter(([k, v]) => !!v && !["page", "sort"].includes(k))
              .map(([k, v]) => (
                <a href={query({ [k]: "", page: "1" })} key={k}>
                  {k} · {v} ×
                </a>
              ))}
            {Object.values(f).some(Boolean) && (
              <a href="/shop">{t("Clear all")}</a>
            )}
          </div>
        </>
      )}
      {data.rows.length ? (
        <Grid rows={data.rows} />
      ) : (
        <Empty
          title={
            wish ? (data.changes?.length ? "Saved watches are currently unavailable" : "Your wishlist is empty") : "No watches match these filters"
          }
          shop
        />
      )}
      {page === "shop" && data.pages > 1 && (
        <div className="tabs">
          {Array.from({ length: data.pages }, (_, i) => (
            <a href={query({ page: String(i + 1) })} key={i}>
              {i + 1}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
function Footer() {
  const { t, settings, bn, run } = useShop();
  return (
    <footer>
      <div className="shell footer-content">
        <div>
          <Brand />
          <p>{bn ? "ঢাকা, বাংলাদেশ" : "Dhaka, Bangladesh"}</p>
          {settings.demo === "true" && <small>Local demonstration store</small>}
        </div>
        <div>
          <b>{t("Shop")}</b>
          {[
            ["/shop", "All watches"],
            ["/brands", "Brands"],
            ["/shop?sort=newest", "New arrivals"],
            ["/shop?sort=best", "Best sellers"],
            ["/shop?sale=1", "Special offers"],
          ].map(([h, l]) => (
            <a key={h} href={h}>
              {t(l)}
            </a>
          ))}
        </div>
        <div>
          <b>{t("Customer care")}</b>
          {[
            "track",
            "contact",
            "faq",
            "shipping",
            "returns",
            "warranty",
            "authenticity",
          ].map((v, i) => (
            <a key={v} href={"/" + v}>
              {t(
                [
                  "Track order",
                  "Contact",
                  "FAQ",
                  "Shipping",
                  "Returns",
                  "Warranty",
                  "Authenticity",
                ][i],
              )}
            </a>
          ))}
        </div>
        {settings.newsletter_visible === "true" && (
          <div>
            <b>{bn ? "নিউজলেটার" : "Collection updates"}</b>
            <form
              className="newsletter"
              onSubmit={async (e) => {
                e.preventDefault();
                const el = e.currentTarget;
                const v = await run("newsletter", {
                  email: new FormData(el).get("email"),
                });
                if (!v.error) el.reset();
              }}
            >
              <input
                aria-label="Email for newsletter"
                name="email"
                type="email"
                placeholder={t("Email")}
                required
              />
              <button aria-label="Subscribe">
                <MoveUpRight size={20} />
              </button>
            </form>
          </div>
        )}
      </div>
      <div className="shell footline">
        <span>© Watch Zone</span>
        <div>
          {["about", "privacy", "terms"].map((v) => (
            <a key={v} href={"/" + v}>
              {t(v[0].toUpperCase() + v.slice(1))}
            </a>
          ))}
          {settings.instagram && <a href={settings.instagram}>Instagram</a>}
        </div>
      </div>
    </footer>
  );
}
