"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { Button } from "./ui/button";
import { Heart } from "lucide-react";
import locales from "@/content/locales.json";
import type { User, Row } from "@/lib/security";
export type Props = {
  user: User | null;
  data: Row;
  path: string[];
  f: Record<string, string>;
  settings: Record<string, string>;
  bn: boolean;
  wish: string[];
  bag: number;
  remoteAuth: boolean;
  onlinePayment: boolean;
};
type Context = Props & {
  run: (
    action: string,
    b?: Row,
    options?: { quiet?: boolean; refresh?: boolean },
  ) => Promise<Row>;
  tell: (s: string) => void;
};
export const ShopContext = createContext<Context>(null!);
export function useShop() {
  const c = useContext(ShopContext);
  const t = (s: string) =>
    c.bn ? (locales as Record<string, string>)[s] || s : s;
  return {
    ...c,
    t,
    money: (n: number) =>
      "৳" + new Intl.NumberFormat(c.bn ? "bn-BD" : "en-BD").format(n),
    date: (s: string) =>
      new Date(s).toLocaleString(c.bn ? "bn-BD" : "en-GB", {
        timeZone: "Asia/Dhaka",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
    name: (p: Row) => (c.bn && p.name_bn ? p.name_bn : p.name),
  };
}
export const formValues = (f: HTMLFormElement) =>
  Object.fromEntries(new FormData(f).entries());
export function Action({
  action,
  values = {},
  children,
  className = "button small",
  after,
  disabled = false,
}: {
  action: string;
  values?: Row;
  children: ReactNode;
  className?: string;
  after?: (v: Row) => void;
  disabled?: boolean;
}) {
  const { run } = useShop();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={className}
      disabled={busy || disabled}
      onClick={async () => {
        setBusy(true);
        try {
          const v = await run(action, values);
          if (!v.error) after?.(v);
        } finally {
          setBusy(false);
        }
      }}
    >
      {children}
    </button>
  );
}
export function Form({
  action,
  values = {},
  children,
  label = "Save changes",
  after,
  className = "",
  prepare,
}: {
  action: string;
  values?: Row;
  children: ReactNode;
  label?: string;
  after?: (r: Row) => void;
  className?: string;
  prepare?: (b: Row) => Row;
}) {
  const { run, t } = useShop();
  const { handleSubmit } = useForm();
  const [busy, setBusy] = useState(false),
    [feedback, setFeedback] = useState("");
  return (
    <form
      className={"form " + className}
      onSubmit={(e) => {
        const form = e.currentTarget;
        void handleSubmit(async () => {
          setBusy(true);
          setFeedback("");
          try {
            const b = { ...formValues(form), ...values };
            const r = await run(action, prepare ? prepare(b) : b);
            setFeedback(r.error || r.message || "");
            if (!r.error) after?.(r);
          } catch (err) {
            setFeedback(err instanceof Error ? err.message : "Check the form.");
          } finally {
            setBusy(false);
          }
        })(e);
      }}
    >
      {children}
      <div>
        <Button type="submit" disabled={busy}>
          {busy ? "…" : t(label)}
        </Button>
      </div>
      {feedback && (
        <p role="status" className="feedback">
          {feedback}
        </p>
      )}
    </form>
  );
}
export function Field({
  name,
  label,
  defaultValue = "",
  type = "text",
  required = false,
  options,
  min,
  max,
  placeholder,
  wide = false,
}: {
  name: string;
  label?: string;
  defaultValue?: string | number;
  type?: string;
  required?: boolean;
  options?: (string | { value: string; label: string })[];
  min?: number;
  max?: number;
  placeholder?: string;
  wide?: boolean;
}) {
  const { t } = useShop();
  return (
    <label className={"field " + (wide ? "span" : "")}>
      <span>{t(label || name)}</span>
      {options ? (
        <select name={name} defaultValue={defaultValue} required={required}>
          {options.map((o) =>
            typeof o === "string" ? (
              <option key={o} value={o}>
                {t(o)}
              </option>
            ) : (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ),
          )}
        </select>
      ) : type === "textarea" ? (
        <textarea
          name={name}
          defaultValue={defaultValue}
          required={required}
          rows={4}
        />
      ) : (
        <input
          name={name}
          type={type}
          defaultValue={defaultValue}
          required={required}
          min={min}
          max={max}
          placeholder={placeholder}
        />
      )}
    </label>
  );
}
export function Empty({
  title,
  children,
  shop = false,
}: {
  title: string;
  children?: ReactNode;
  shop?: boolean;
}) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {shop && (
        <a href="/shop" className="button">
          Explore watches
        </a>
      )}
    </div>
  );
}
export function Money({ p }: { p: Row }) {
  const { money } = useShop();
  return (
    <span className="money">
      {money(p.sale ?? p.price)}{" "}
      {p.sale != null && p.sale < p.price && <del>{money(p.price)}</del>}
    </span>
  );
}
export function ProductCard({ p, index = 0 }: { p: Row; index?: number }) {
  const { wish, run, name, t } = useShop();
  return (
    <article className="product-card">
      <div className="product-image">
        <a href={"/product/" + p.slug}>
          <img
            src={p.images[0]}
            alt={name(p)}
            loading={index < 4 ? "eager" : "lazy"}
          />
        </a>
        {p.sale != null && p.sale < p.price && (
          <span className="tag">
            −{Math.round(100 * (1 - p.sale / p.price))}%
          </span>
        )}
        <button
          className={"heart " + (wish.includes(p.id) ? "saved" : "")}
          aria-label={t("Wishlist") + " · " + name(p)}
          aria-pressed={wish.includes(p.id)}
          onClick={() => void run("wishlist", { id: p.id })}
        >
          <Heart size={17} />
        </button>
      </div>
      <div className="card-meta">{p.brand}</div>
      <h3>
        <a href={"/product/" + p.slug}>{name(p)}</a>
      </h3>
      <div className="card-detail">
        {t(p.category)} <b>·</b> {p.specs.Size}
      </div>
      <Money p={p} />
    </article>
  );
}
export function Grid({ rows }: { rows: Row[] }) {
  return (
    <div className="product-grid">
      {rows.map((p, i) => (
        <ProductCard key={p.id} p={p} index={i} />
      ))}
    </div>
  );
}
export function Stamp() {
  return (
    <span className="stamp" aria-hidden="true">
      ✧
    </span>
  );
}
export function Brand() {
  const { settings } = useShop();
  if (settings.logo_image)
    return (
      <a className="brand" href="/" aria-label="Watch Zone home">
        <img
          className="custom-logo"
          src={settings.logo_image}
          alt="Watch Zone"
        />
      </a>
    );
  return (
    <a className="brand" aria-label="Watch Zone home" href="/">
      <span className="brand-clock">
        <i />
        <b />
      </span>
      WATCH<span>ZONE</span>
    </a>
  );
}
