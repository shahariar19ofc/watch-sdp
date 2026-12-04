"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ShoppingBag,
  Heart,
  Minus,
  Plus,
  Truck,
  ChevronRight,
  Expand,
  X,
  PackageCheck,
  MapPin,
  Clock3,
} from "lucide-react";
import {
  useShop,
  Field,
  Form,
  Action,
  Empty,
  Money,
  Grid,
  formValues,
} from "./ui";
import type { Row } from "@/lib/security";
import { paymentLabel } from "@/lib/payment-status";
import districts from "@/content/districts.json";
export function Commerce() {
  const { path } = useShop();
  if (path[0] === "product") return <Product />;
  if (path[0] === "track") return <Track />;
  return <Basket checkout={path[0] === "checkout"} />;
}
function Product() {
  const { data, name, t, bn, run, wish, user } = useShop(),
    p = data.product;
  const [qty, setQty] = useState(1),
    [img, setImg] = useState(0),
    [zoom, setZoom] = useState(false),
    [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState<Row[]>([]);
  const router = useRouter();
  useEffect(() => {
    let list: Row[] = [];
    try {
      list = JSON.parse(localStorage.getItem("wz_recent") || "[]");
      const history = list.filter((v) => v.slug !== p.slug).slice(0, 3);
      queueMicrotask(() => setRecent(history));
      localStorage.setItem(
        "wz_recent",
        JSON.stringify(
          [
            { slug: p.slug, name: p.name },
            ...list.filter((v) => v.slug !== p.slug),
          ].slice(0, 5),
        ),
      );
    } catch {}
  }, [p.slug, p.name]);
  async function add(buy: boolean) {
    setBusy(true);
    const v = await run("cart", { id: p.id, quantity: qty, mode: "add" });
    setBusy(false);
    if (buy && !v.error) router.push("/checkout");
  }
  return (
    <div className="shell page">
      <div className="crumb">
        <a href="/shop">{t("Shop")}</a>
        <ChevronRight size={13} />
        {name(p)}
      </div>
      <div className="product-detail">
        <div>
          <div className="detail-image">
            <img src={p.images[img]} alt={name(p)} />
            <button aria-label="Zoom photo" onClick={() => setZoom(true)}>
              <Expand size={18} />
            </button>
          </div>
          {p.images.length > 1 && (
            <div className="thumbs">
              {p.images.map((im: string, i: number) => (
                <button
                  key={im + i}
                  aria-label={"Show image " + (i + 1)}
                  onClick={() => setImg(i)}
                >
                  <img src={im} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="detail-info">
          <a
            className="eyebrow"
            href={"/shop?brand=" + encodeURIComponent(p.brand)}
          >
            {p.brand}
          </a>
          <h1>{name(p)}</h1>
          <p className="muted">
            {t(p.category)} · {p.specs.Size} · {p.sku}
          </p>
          <Money p={p} />
          <p className="description">
            {(bn && p.description_bn) || p.description}
          </p>
          {data.variants?.length > 1 && (
            <div className="tabs" aria-label="Model variants">
              {data.variants.map((v: Row) => (
                <a
                  key={v.id}
                  className={v.id === p.id ? "selected" : ""}
                  href={"/product/" + v.slug}
                >
                  {v.specs.Dial || v.name} · {v.sku}
                </a>
              ))}
            </div>
          )}
          <p className="stock">
            {p.stock ? t("In stock") + " · " + p.stock : t("Out of stock")}
          </p>
          <div className="quantity-row">
            <label>{t("Quantity")}</label>
            <div className="stepper">
              <button
                aria-label="Decrease quantity"
                disabled={qty <= 1}
                onClick={() => setQty(qty - 1)}
              >
                <Minus size={14} />
              </button>
              <span>{qty}</span>
              <button
                aria-label="Increase quantity"
                disabled={qty >= Math.min(99, p.stock)}
                onClick={() => setQty(qty + 1)}
              >
                <Plus size={14} />
              </button>
            </div>
          </div>
          <div className="buy">
            <button
              className="button"
              disabled={!p.stock || busy}
              onClick={() => add(false)}
            >
              <ShoppingBag size={17} />
              {t("Add to bag")}
            </button>
            <button
              className={"outline " + (wish.includes(p.id) ? "saved" : "")}
              aria-label="Save to wishlist"
              onClick={() => void run("wishlist", { id: p.id })}
            >
              <Heart size={18} />
            </button>
          </div>
          <button
            className="outline wide"
            disabled={!p.stock || busy}
            onClick={() => add(true)}
          >
            {t("Buy now")}
          </button>
          <p className="delivery-note">
            <Truck size={17} /> {t("Cash on delivery")} · Bangladesh
          </p>
          <a className="fit-entry" href={"/fit-studio?a="+encodeURIComponent(p.slug)}>{t("Compare wrist fit and print a size guide")} ↗</a>
          <details open>
            <summary>{t("Specifications")}</summary>
            <dl>
              {Object.entries(p.specs).map(([k, v]) => (
                <div key={k}>
                  <dt>{t(k)}</dt>
                  <dd>{t(String(v))}</dd>
                </div>
              ))}
            </dl>
          </details>
          <details>
            <summary>Shipping, returns & warranty</summary>
            <p>{p.warranty || "Review the store policies for this model."}</p>
            <div className="inline-links">
              {["shipping", "returns", "warranty"].map((v) => (
                <a href={"/" + v} key={v}>
                  {v}
                </a>
              ))}
            </div>
          </details>
        </div>
      </div>
      <section className="subsection">
        <h2>Customer reviews</h2>
        {data.reviews.length ? (
          data.reviews.map((r: Row) => (
            <blockquote key={r.name + r.created_at}>
              <b>
                {r.rating}/5 · {r.name}
              </b>
              <p>{r.body}</p>
            </blockquote>
          ))
        ) : (
          <p className="muted">No reviews yet.</p>
        )}
        {user && (
          <details>
            <summary>Review your delivered purchase</summary>
            <Form action="review" values={{ id: p.id }} label="Submit review">
              <Field
                name="rating"
                label="Rating"
                options={["5", "4", "3", "2", "1"]}
              />
              <Field name="body" label="Your review" type="textarea" required />
            </Form>
          </details>
        )}
      </section>
      <section className="subsection">
        <h2>Related watches</h2>
        <Grid rows={data.related} />
      </section>
      {recent.length > 0 && (
        <div className="subsection">
          <h3>Recently viewed</h3>
          <div className="inline-links">
            {recent.map((r) => (
              <a href={"/product/" + r.slug} key={r.slug}>
                {r.name}
              </a>
            ))}
          </div>
        </div>
      )}
      {zoom && (
        <dialog
          open
          className="lightbox"
          onKeyDown={(e) => {
            if (e.key === "Escape") setZoom(false);
          }}
        >
          <button
            autoFocus
            onClick={() => setZoom(false)}
            aria-label="Close photo"
          >
            <X />
          </button>
          <img alt={name(p)} src={p.images[img]} />
        </dialog>
      )}
    </div>
  );
}
function Basket({ checkout }: { checkout: boolean }) {
  const { data, f, run, user, t, money, onlinePayment, bn } = useShop(),
    router = useRouter();
  const [district, setDistrict] = useState(f.district || "Dhaka"),
    [code, setCode] = useState(f.coupon || ""),
    [applied, setApplied] = useState(f.coupon || ""),
    [q, setQ] = useState<Row>(data.quote),
    [error, setError] = useState(""),
    [checkoutError, setCheckoutError] = useState(""),
    [busy, setBusy] = useState(false),
    [pending, setPending] = useState(false);
  const [method, setMethod] = useState("COD"),
    [area, setArea] = useState(""),
    [address, setAddress] = useState("");
  const seq = useRef(0),
    key = useRef("");
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });

  useEffect(() => {
    let stopped = false;
    const n = ++seq.current;
    queueMicrotask(() => {
      if (!stopped) setPending(true);
    });
    runRef
      .current(
        "quote",
        { district, coupon: applied },
        { refresh: false, quiet: true },
      )
      .then((v) => {
        if (stopped || n !== seq.current) return;
        setError(v.error || "");
        setQ(v.quote || data.quote);
        setPending(false);
      });
    return () => {
      stopped = true;
    };
  }, [district, applied, data.quote]);
  async function place(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || pending || error) return;
    setBusy(true);
    if (!key.current) key.current = crypto.randomUUID();
    const v = await run("checkout", {
      ...formValues(e.currentTarget),
      key: key.current,
      district,
      coupon: applied,
      method,
      expectedTotal: q.total,
    });
    if (v.error) {
      setCheckoutError(v.error);
      const latest = await run("quote",{district,coupon:applied},{quiet:true,refresh:false});
      if (latest.quote) setQ(latest.quote);
      setError(latest.error || "");
      setBusy(false);
    }
  }
  if (!data.quote.items.length)
    return (
      <div className="shell page">
        <h1>{t(checkout ? "Checkout" : "Shopping bag")}</h1>
        <Empty title="Your bag is empty" shop />
      </div>
    );
  return (
    <div className="shell page">
      <p className="eyebrow">
        <span className="rule" /> WATCH ZONE
      </p>
      <h1>{t(checkout ? "Checkout" : "Shopping bag")}</h1>
      <div className="split">
        <div>
          {checkout ? (
            <form className="form grid-form" id="checkout" onSubmit={place}>
              <h3 className="span">{t("Delivery details")}</h3>
              {data.addresses.length > 0 && (
                <label className="field span">
                  Saved address
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const item = data.addresses.find(
                        (v: Row) => v.id === e.target.value,
                      );
                      if (item) {
                        setDistrict(item.district);
                        setArea(item.area);
                        setAddress(item.address);
                      }
                    }}
                  >
                    <option value="">Enter an address</option>
                    {data.addresses.map((v: Row) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <Field
                name="name"
                label="Full name"
                required
                defaultValue={user?.name || ""}
              />
              <Field
                name="phone"
                label="Phone number"
                required
                type="tel"
                placeholder="01XXXXXXXXX"
                defaultValue={user?.phone || ""}
              />
              <Field
                name="email"
                label="Email"
                type="email"
                required={method !== "COD"}
                defaultValue={user?.email || ""}
              />
              <label className="field">
                {t("District")}
                <select
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                >
                  {districts.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                {t("City or area")}
                <input
                  name="area"
                  required
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                />
              </label>
              <label className="field span">
                {t("Address")}
                <input
                  required
                  minLength={5}
                  name="address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </label>
              <Field
                name="instructions"
                label="Delivery instructions"
                type="textarea"
                wide
              />
              <div className="span payment-option">
                {onlinePayment && (
                  <label className="field">
                    Payment method
                    <select
                      value={method}
                      onChange={(e) => setMethod(e.target.value)}
                    >
                      <option value="COD">Cash on delivery</option>
                      <option value="SSLCOMMERZ">
                        Online payment via SSLCOMMERZ
                      </option>
                    </select>
                  </label>
                )}
                {method === "COD" ? (
                  <>
                    <b>{t("Cash on delivery")}</b>
                    <p>Pay the courier when your watch arrives.</p>
                  </>
                ) : (
                  <p>
                    Continue to the payment provider from your order
                    confirmation.
                  </p>
                )}
              </div>
            </form>
          ) : (
            <div>
              {data.quote.items.map((p: Row) => (
                <div className="bag-row" key={p.id}>
                  <a href={"/product/" + p.slug}>
                    <img src={p.images[0]} alt={p.name} />
                  </a>
                  <div>
                    <a href={"/product/" + p.slug}>
                      <h3>{p.name}</h3>
                    </a>
                    <p>{money(p.sale ?? p.price)}</p>
                    <div className="stepper">
                      <Action
                        action="cart"
                        values={{ id: p.id, quantity: p.quantity - 1 }}
                        className="icon"
                      >
                        <Minus size={14} />
                      </Action>
                      <span>{p.quantity}</span>
                      <Action
                        action="cart"
                        values={{ id: p.id, quantity: p.quantity + 1 }}
                        className="icon"
                        disabled={p.quantity >= p.stock}
                      >
                        <Plus size={14} />
                      </Action>
                    </div>
                  </div>
                  <Action
                    action="cart"
                    className="plain"
                    values={{ id: p.id, quantity: 0 }}
                  >
                    {t("Remove")}
                  </Action>
                </div>
              ))}
            </div>
          )}
        </div>
        <aside className="summary">
          <h3>Order summary</h3>
          {checkout &&
            q.items.map((p: Row) => (
              <div className="sumrow" key={p.id}>
                <span>
                  {p.name} × {p.quantity}
                </span>
                <span>{money((p.sale ?? p.price) * p.quantity)}</span>
              </div>
            ))}
          {!checkout && (
            <label className="field">
              {t("District")}
              <select
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
              >
                {districts.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
          )}
          <form
            className="coupon"
            onSubmit={(e) => {
              e.preventDefault();
              setApplied(code.trim().toUpperCase());
            }}
          >
            <input
              aria-label="Coupon code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={t("Coupon code")}
            />
            <button>{t("Apply")}</button>
          </form>
          {applied && (
            <button
              className="plain"
              onClick={() => {
                setApplied("");
                setCode("");
              }}
            >
              {applied} ×
            </button>
          )}
          {[
            ["Subtotal", q.subtotal],
            [q.appliedTier ? t("Spending discount")+" ("+q.appliedTier.percent+"%)" : t("Coupon discount"), q.discount],
            ["Delivery", q.shipping],
          ].map(([s, v]) => (
            <div className="sumrow" key={s}>
              <span>{t(s)}</span>
              <span>{money(v)}</span>
            </div>
          ))}
          <div className="sumrow grand">
            <b>{t("Total")}</b>
            <b>{money(q.total)}</b>
          </div>
          <p className="muted">{q.estimate}</p>
          {q.nextTier && <p className="tier-hint">{bn
            ? <>আর {money(q.nextTier.minimum-q.subtotal)} মূল্যের ঘড়ি কিনলে {q.nextTier.percent}% ছাড় প্রযোজ্য হবে।</>
            : <>Add {money(q.nextTier.minimum-q.subtotal)} in watches to qualify for {q.nextTier.percent}% off.</>}</p>}
          {(q.appliedTier || q.nextTier || q.appliedCoupon) && <p className="muted">{t("Checkout uses the larger of the spending discount and a merchandise coupon.")}</p>}
          {applied && q.appliedTier && !error && !q.appliedCoupon && <p role="status">{t("The spending offer matches or beats this coupon. The coupon stays available.")}</p>}
          {(error || checkoutError) && (
            <p className="error" role="alert">
              {error || checkoutError}
            </p>
          )}
          {checkout ? (
            <button
              className="button wide"
              form="checkout"
              disabled={busy || pending || !!error}
            >
              {busy ? "Placing order…" : t("Place order")}
            </button>
          ) : (
            <button
              className="button wide"
              disabled={pending || !!error}
              onClick={() =>
                router.push(
                  "/checkout?" +
                    new URLSearchParams({ district, coupon: applied }),
                )
              }
            >
              {t("Checkout")}
            </button>
          )}
        </aside>
      </div>
    </div>
  );
}
export function OrderView({ o, staff = false }: { o: Row; staff?: boolean }) {
  const { money, date, user, t, run, onlinePayment } = useShop();
  const nextStep:Record<string,string> = {
    Pending:"The store will review your order. Keep your order number for tracking.",
    Confirmed:"The store has confirmed your order and will prepare it for packing.",
    Processing:"The store is preparing your watch for dispatch.",
    Shipped:"Your watch has shipped. Check the delivery details for a courier reference.",
    "Out for delivery":"Your watch is out for delivery. Keep your checkout phone available.",
    "Delivery failed":"Contact the store with your order number to arrange the next delivery attempt.",
    Delivered:"Your order has arrived. You can print the invoice below.",
    Cancelled:"This order is closed. You can return to the shop to place another.",
  };
  return (
    <section className="order-view">
      <p className="eyebrow">
        <PackageCheck size={18} />
        {staff ? "ORDER DETAILS" : t("Order placed")}
      </p>
      <h1>{o.number}</h1>
      <p className="muted">
        {date(o.created_at)} · {t(o.status)}
      </p>
      <div className="split">
        <div>
          {!staff && nextStep[o.status] && <aside className="order-next"><b>{t("What happens next")}</b><p>{t(nextStep[o.status])}</p>{o.status==="Delivery failed" && <a href="/contact">{t("Contact the store")}</a>}</aside>}
          <h3>{t("Order history")}</h3>
          <div className="timeline">
            {o.history.map((h: Row, i: number) => (
              <div key={i}>
                <strong>{t(h.status)}</strong>
                <small>{date(h.created_at)}</small>
                {h.note && <p>{h.note}</p>}
              </div>
            ))}
          </div>
          <h3>{t("Delivery details")}</h3>
          <p>
            {o.name} · {o.phone}
            <br />
            {o.address}, {o.area}, {o.district}
          </p>
          {o.courier && (
            <p>
              {o.courier} · {o.tracking}
            </p>
          )}
          {o.return && (
            <p>
              Return · {o.return.status} · {o.return.reason}
            </p>
          )}
          {!staff && user && o.status === "Delivered" && !o.return && (
            <details>
              <summary>Request a return</summary>
              <Form
                action="return"
                values={{ id: o.id }}
                label="Request return"
              >
                <Field name="reason" label="Reason" required type="textarea" />
              </Form>
            </details>
          )}
        </div>
        <aside className="summary">
          <h3>Invoice</h3>
          {o.items.map((i: Row) => (
            <div className="sumrow" key={i.sku}>
              <span>
                {i.name} × {i.quantity}
              </span>
              <strong>{money(i.unit_price * i.quantity)}</strong>
            </div>
          ))}
          {[
            ["Subtotal", o.subtotal],
            [o.spend_percent ? t("Spending discount")+" ("+o.spend_percent+"%)" : "Discount", o.discount],
            ["Delivery", o.shipping],
            ["Total", o.total],
          ].map(([k, v]) => (
            <div className="sumrow" key={k}>
              <span>{t(k)}</span>
              <b>{money(v)}</b>
            </div>
          ))}
          <p>
            {o.method} · {t(paymentLabel(o.payment_status))}
          </p>
          {!staff &&
            onlinePayment &&
            o.method === "SSLCOMMERZ" &&
            o.payment_status === "Pending" &&
            o.status === "Pending" && (
              <button
                className="button"
                onClick={async () => {
                  const v = await run(
                    "payment.start",
                    { number: o.number },
                    { refresh: false },
                  );
                  if (v.gateway) location.assign(v.gateway);
                }}
              >
                Continue to payment
              </button>
            )}
          {o.refunded > 0 && <p>Refunded · {money(o.refunded)}</p>}
          <button className="outline no-print" onClick={() => print()}>
            Print invoice
          </button>
        </aside>
      </div>
    </section>
  );
}
function Track() {
  const { run, t } = useShop();
  const [o, setO] = useState<Row | null>(null),
    [error, setError] = useState("");
  return (
    <div className="shell page">
      <div className="reading compact">
        <p className="eyebrow">
          <Truck size={17} /> WATCH ZONE
        </p>
        <h1>{t("Track order")}</h1>
        <p>
          Use the order number from your confirmation and the mobile number used
          at checkout.
        </p>
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await run("track", formValues(e.currentTarget), {
              refresh: false,
            });
            setO(r.order || null);
            setError(r.error || "");
          }}
        >
          <Field
            name="number"
            label="Order number"
            placeholder="WZ-…"
            required
          />
          <Field name="phone" label="Phone number" required type="tel" />
          <button className="button">{t("Track order")}</button>
          {error && <p className="error">{error}</p>}
        </form>
      </div>
      {o && <OrderView o={o} />}
    </div>
  );
}
export function Auth() {
  const { path, f, t, remoteAuth } = useShop();
  const p = path[0],
    reg = p === "register",
    recover = p === "forgot-password",
    reset = p === "reset-password";
  const [result, setResult] = useState<Row>({});
  return (
    <div className="auth">
      <div
        className="auth-photo"
        role="img"
        aria-label="Forest-green Meridian Automatic watch"
      />
      <div className="auth-form">
        <p className="eyebrow">
          <span className="rule" /> WATCH ZONE
        </p>
        <h1>
          {t(
            reg
              ? f.invite
                ? "Accept invitation"
                : "Create account"
              : recover || reset
                ? "Recover access"
                : "Sign in",
          )}
        </h1>
        <Form
          action={
            reg
              ? f.invite
                ? "invite.accept"
                : "register"
              : recover
                ? "recover"
                : reset
                  ? "remote.reset"
                  : "login"
          }
          values={f.invite ? { invite: f.invite } : {}}
          prepare={(b) =>
            reset
              ? {
                  ...b,
                  ...Object.fromEntries(
                    new URLSearchParams(location.hash.slice(1)),
                  ),
                }
              : b
          }
          label={
            reg
              ? "Create account"
              : recover || reset
                ? "Reset password"
                : "Sign in"
          }
          after={setResult}
        >
          {reg && <Field name="name" label="Full name" required />}
          {!reset && (
            <Field
              name="email"
              label="Email"
              type="email"
              defaultValue={f.email}
              required
            />
          )}
          {recover && !remoteAuth && (
            <Field name="recovery" label="Recovery key" required />
          )}
          {(!recover || !remoteAuth) && (
            <Field
              name="password"
              label={recover || reset ? "New password" : "Password"}
              type="password"
              required
            />
          )}
          {reg && <small>Use at least 10 characters.</small>}
        </Form>
        {result.recovery && (
          <p className="feedback">
            Save your recovery key
            <br />
            <code>{result.recovery}</code>
          </p>
        )}
        <div className="auth-links">
          {!reg && !recover && !reset && (
            <>
              <a href="/register">{t("Create account")}</a>
              <a href="/forgot-password">Forgot password?</a>
            </>
          )}
          {(reg || recover || reset) && <a href="/login">{t("Sign in")}</a>}
        </div>
      </div>
    </div>
  );
}
export function Account() {
  const { data, user, t, date, money, remoteAuth } = useShop();
  const [tab, setTab] = useState("My orders"),
    [key, setKey] = useState("");
  useEffect(() => {
    const recovery = sessionStorage.getItem("wz-recovery") || "";
    queueMicrotask(() => setKey(recovery));
    sessionStorage.removeItem("wz-recovery");
  }, []);
  return (
    <div className="shell page">
      <p className="eyebrow">CUSTOMER ACCOUNT</p>
      <div className="edit-heading">
        <h1>{user!.name}</h1>
        <Action action="logout" className="outline">
          {t("Sign out")}
        </Action>
      </div>
      {key && (
        <div className="feedback">
          Save your password recovery key <code>{key}</code>
          <button onClick={() => setKey("")}>Dismiss</button>
        </div>
      )}
      <div className="tabs">
        {[
          "My orders",
          "Profile",
          "Saved addresses",
          "Reviews",
          "Notifications",
          "Security",
        ].map((s) => (
          <button
            key={s}
            className={s === tab ? "selected" : ""}
            onClick={() => setTab(s)}
          >
            {t(s)}
          </button>
        ))}
        <a href="/wishlist">{t("Wishlist")}</a>
      </div>
      {tab === "My orders" &&
        (data.orders.length ? (
          <div className="directory">
            {data.orders.map((o: Row) => (
              <a href={"/order/" + o.number} key={o.id}>
                <div>
                  {o.number}
                  <small>
                    {date(o.created_at)} · {t(o.status)}
                  </small>
                </div>
                {money(o.total)}
              </a>
            ))}
          </div>
        ) : (
          <Empty title="No orders yet" shop />
        ))}
      {tab === "Profile" && (
        <Form action="profile">
          <Field
            name="name"
            label="Full name"
            required
            defaultValue={user!.name}
          />
          <Field name="phone" label="Phone number" defaultValue={user!.phone} />
        </Form>
      )}
      {tab === "Saved addresses" && (
        <>
          <div className="directory">
            {data.addresses.map((v: Row) => (
              <div key={v.id}>
                <b>{v.label}</b>
                <p>
                  {v.address}, {v.area}, {v.district}
                </p>
                <Action
                  action="address.remove"
                  values={{ id: v.id }}
                  className="plain"
                >
                  Remove
                </Action>
              </div>
            ))}
          </div>
          <Form action="address" label="Save address">
            <Field name="label" label="Address label" required />
            <Field name="district" label="District" options={districts} />
            <Field name="area" label="City or area" required />
            <Field name="address" label="Address" type="textarea" required />
          </Form>
        </>
      )}
      {tab === "Security" &&
        (remoteAuth ? (
          <a href="/forgot-password">Request a password reset email</a>
        ) : (
          <Form action="password" label="Change password">
            <Field
              name="current"
              label="Current password"
              type="password"
              required
            />
            <Field
              name="password"
              label="New password"
              type="password"
              required
            />
          </Form>
        ))}
      {tab === "Reviews" &&
        (data.reviews.length ? (
          data.reviews.map((r: Row) => (
            <p key={r.name}>
              {r.name} · {r.rating}/5 · {r.body}
            </p>
          ))
        ) : (
          <Empty title="No reviews yet">
            Review a watch from its product page after delivery.
          </Empty>
        ))}
      {tab === "Notifications" &&
        (data.notifications.length ? (
          data.notifications.map((v: Row, i: number) => (
            <div className="activity" key={i}>
              {v.message}
              <small>{date(v.created_at)}</small>
            </div>
          ))
        ) : (
          <Empty title="No notifications yet" />
        ))}
    </div>
  );
}
