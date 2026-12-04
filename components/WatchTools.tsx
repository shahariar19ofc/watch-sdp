"use client";
import { useRef, useState } from "react";
import { Check, Printer, Ruler, Gift, Share2 } from "lucide-react";
import { useShop, Action, Empty, Form } from "./ui";
import type { Row } from "@/lib/roles";

const measurementLabels = {
  span: "Lug-to-lug length",
  thickness: "Case thickness",
} as const;
type Measure = keyof typeof measurementLabels;
const kinds = Object.keys(measurementLabels) as Measure[];

function caseSize(raw: string | null) {
  const match = raw
    ?.trim()
    .match(/^(\d+(?:\.\d+)?)\s*(?:mm\s*)?(?:[×xX]\s*(\d+(?:\.\d+)?)\s*)?mm$/i);
  if (!match) return null;
  const width = Number(match[1]),
    height = Number(match[2] || match[1]);
  return width > 0 && height > 0 && Math.max(width, height) <= 100
    ? { width, height, rectangular: !!match[2] }
    : null;
}

function ShareLink({ path }: { path: string }) {
  const { t } = useShop();
  const [address, setAddress] = useState(""),
    [copied, setCopied] = useState(false);
  async function share() {
    const url = new URL(path, location.origin).href;
    setAddress(url);
    setCopied(false);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      /* The selectable URL remains available. */
    }
  }
  return (
    <div className="tool-share">
      <button type="button" className="outline" onClick={share}>
        <Share2 size={15} />
        {t("Share link")}
      </button>
      {address && address.endsWith(path) && (
        <label>
          {copied ? t("Link copied") : t("Copy this link")}
          <input readOnly value={address} onFocus={(e) => e.target.select()} />
        </label>
      )}
    </div>
  );
}

function FitSheet({ models }: { models: Row[] }) {
  const { name, t } = useShop();
  return (
    <section className="fit-print" aria-label="Printable fit sheet">
      <h1>WATCH ZONE</h1>
      <h2>{t("Wrist fit sheet")}</h2>
      <p>
        {t(
          "Print at 100% or Actual size. Measure the reference line before cutting.",
        )}
      </p>
      <div className="print-reference" />
      50 mm
      <div className="print-models">
        {models.map((p) => {
          const size = caseSize(p.size);
          return (
            <div key={p.id}>
              <h3>{name(p)}</h3>
              <p>
                {p.sku} · {p.size || t("Size unavailable")}
              </p>
              {size ? (
                <div
                  className="paper-case"
                  style={{
                    width: size.width + "mm",
                    height: size.height + "mm",
                    borderRadius: size.rectangular ? "2mm" : "50%",
                  }}
                />
              ) : (
                <p>{t("No outline available")}</p>
              )}
              {p.measures.span && (
                <p>
                  {t("Lug-to-lug length")} · {p.measures.span} mm
                </p>
              )}
            </div>
          );
        })}
      </div>
      <p>
        {t(
          "Outlines show the case only. The crown, lugs and strap are outside the outline.",
        )}
      </p>
    </section>
  );
}

export function FitStudio() {
  const { data, f, name, t } = useShop(),
    watches: Row[] = data.watches;
  const initial = watches.find((p) => p.slug === f.a) || watches[0];
  const initialOther =
    watches.find((p) => p.slug === f.b && p.id !== initial?.id) ||
    watches.find((p) => p.id !== initial?.id);
  const [left, setLeft] = useState(initial?.id || ""),
    [right, setRight] = useState(initialOther?.id || "");
  const models = [
    watches.find((p) => p.id === left),
    watches.find((p) => p.id === right),
  ].filter((p): p is Row => !!p);
  const sizes = models.map((p) => caseSize(p.size));
  const delta =
    sizes[0] && sizes[1]
      ? Math.round((sizes[0].width - sizes[1].width) * 10) / 10
      : null;
  const share =
    "/fit-studio?" +
    new URLSearchParams(
      Object.fromEntries(models.map((p, i) => [i ? "b" : "a", p.slug])),
    ).toString();
  return (
    <div className="shell page tool-page fit-page">
      <div className="fit-screen">
        <div className="tool-intro">
          <Ruler size={26} />
          <h1>{t("Watch Fit Studio")}</h1>
          <p>
            {t(
              "Compare two cases, then print their outlines and try them on your wrist.",
            )}
          </p>
        </div>
        {!models.length ? (
          <Empty title={t("No watches available")} />
        ) : (
          <>
            <div className="fit-pair">
              {models.map((p, i) => (
                <section key={i} className="fit-model">
                  <label className="field">
                    <span>{t(i ? "Second watch" : "First watch")}</span>
                    <select
                      value={p.id}
                      onChange={(e) => (i ? setRight : setLeft)(e.target.value)}
                    >
                      {watches.map((w) => (
                        <option
                          key={w.id}
                          value={w.id}
                          disabled={w.id === (i ? left : right)}
                        >
                          {name(w)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {p.images?.[0] && <img src={p.images[0]} alt={name(p)} />}
                  <div className="fit-heading">
                    <div>
                      <p className="eyebrow">{p.brand}</p>
                      <h2>
                        <a href={"/product/" + p.slug}>{name(p)}</a>
                      </h2>
                    </div>
                    <strong>{p.size || t("Size unavailable")}</strong>
                  </div>
                  <dl>
                    {kinds.map((kind) => (
                      <div key={kind}>
                        <dt>{t(measurementLabels[kind])}</dt>
                        <dd>
                          {p.measures[kind] ? (
                            <b>{p.measures[kind]} mm</b>
                          ) : p.requested.includes(kind) ? (
                            <span>
                              <Check size={14} /> {t("Requested")}
                            </span>
                          ) : (
                            <Action
                              action="measurement.request"
                              className="plain"
                              values={{ id: p.id, kind }}
                            >
                              {t("Request measurement")}
                            </Action>
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            </div>
            {delta !== null && (
              <p className="fit-verdict">
                {delta === 0 ? (
                  t("Both cases have the same listed width.")
                ) : (
                  <>
                    <b>{name(models[delta > 0 ? 0 : 1])}</b> {t("is wider by")}{" "}
                    <b>{Math.abs(delta)} mm</b>.
                  </>
                )}
              </p>
            )}
            <p>
              {t(
                "Print at 100% or Actual size. Measure the reference line before cutting.",
              )}{" "}
              {t(
                "Outlines show the case only. The crown, lugs and strap are outside the outline.",
              )}
            </p>
            <div className="tool-actions">
              {sizes.some(Boolean) && (
                <button className="button" onClick={() => window.print()}>
                  <Printer size={17} />
                  {t("Print fit sheet")}
                </button>
              )}
              <ShareLink path={share} />
            </div>
          </>
        )}
      </div>
      <FitSheet models={models} />
    </div>
  );
}

export function GiftVote() {
  const { data, name, t, run } = useShop();
  const [selected, setSelected] = useState<string[]>([]),
    [busy, setBusy] = useState(false);
  const key = useRef("");
  const poll = !!data.pollId,
    rows: Row[] = data.choices;
  const maxVotes = data.creator
    ? Math.max(0, ...rows.map((p) => Number(p.votes)))
    : 0;
  async function create() {
    if (busy || selected.length < 2 || selected.length > 4) return;
    setBusy(true);
    key.current ||= crypto.randomUUID();
    const result = await run("gift.create", {
      ids: selected,
      key: key.current,
    });
    if (result.error) setBusy(false);
  }
  function toggle(id: string) {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id],
    );
    key.current = "";
  }
  return (
    <div className="shell page tool-page">
      <div className="tool-intro">
        <Gift size={26} />
        <h1>
          {t(
            poll
              ? data.creator
                ? "Your shortlist results"
                : "Which would you wear?"
              : "Gift Vote",
          )}
        </h1>
        <p>
          {t(
            poll
              ? data.creator
                ? "Share the shortlist. Come back here to see which designs people picked."
                : "Pick your favourite design. You can change your pick in this browser."
              : "Choose two to four watches. Your recipient gets a link that keeps prices hidden.",
          )}
        </p>
      </div>
      {data.creator && <div className="tool-actions"><ShareLink path={"/gift-vote/" + data.pollId} /><a className="plain" href={"/gift-vote/" + data.pollId}>{t("Refresh results")}</a></div>}
      <div className="gift-grid">
        {rows.map((p) => (
          <article
            key={p.id}
            className={
              "gift-model " +
              (selected.includes(p.id) || data.vote === p.id ? "chosen" : "")
            }
          >
            {p.images?.[0] && <img src={p.images[0]} alt={name(p)} />}
            <div>
              <small>{p.brand}</small>
              <h2>{name(p)}</h2>
              {!poll ? (
                <button
                  className="outline"
                  aria-pressed={selected.includes(p.id)}
                  disabled={
                    busy || (!selected.includes(p.id) && selected.length >= 4)
                  }
                  onClick={() => toggle(p.id)}
                >
                  {t(selected.includes(p.id) ? "Selected" : "Select watch")}
                </button>
              ) : data.creator ? (
                <>
                  <p>
                    <b>{p.votes}</b> {t("votes")}
                    {maxVotes > 0 && p.votes === maxVotes
                      ? " · " + t("Top pick")
                      : ""}
                  </p>
                  {p.in_stock ? (
                    <a className="plain" href={"/product/" + p.slug}>
                      {t("View watch")}
                    </a>
                  ) : (
                    <small>{t("Currently unavailable")}</small>
                  )}
                </>
              ) : (
                <Action
                  action="gift.vote"
                  values={{ poll: data.pollId, id: p.id }}
                  className="outline"
                  disabled={data.vote === p.id}
                >
                  {t(data.vote === p.id ? "Your pick" : "Pick this watch")}
                </Action>
              )}
            </div>
          </article>
        ))}
      </div>
      {!poll && (
        <>
          <div className="tool-actions">
            <button
              className="button"
              disabled={selected.length < 2 || busy}
              onClick={create}
            >
              {t("Create gift shortlist")}
            </button>
            <span aria-live="polite">{selected.length} / 4</span>
          </div>
          {!!data.mine?.length && (
            <section className="tool-history">
              <h2>{t("Your shortlists")}</h2>
              {data.mine.map((v: Row) => (
                <p key={v.id}>
                  <a href={"/gift-vote/" + v.id}>{v.label}</a> · {v.votes}{" "}
                  {t("votes")}
                </p>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}

export function WishlistChanges() {
  const { data, name, money, t } = useShop();
  if (!data.changes?.length) return null;
  return (
    <section className="tool-history">
      <h2>{t("Since you saved it")}</h2>
      <p>{t("Prices and availability compared with your saved snapshot.")}</p>
      {data.changes.map((p: Row) => {
        const delta = p.current_price - p.saved_price;
        const price =
          delta < 0
            ? t("Price down")
            : delta > 0
              ? t("Price up")
              : t("Same price");
        let stock = t("In stock");
        if (!p.listed) stock = t("No longer listed");
        else if (!p.current_stock) stock = t("Out of stock");
        else if (!p.saved_stock) stock = t("Back in stock");
        else if (p.current_stock < p.saved_stock) stock = t("Fewer left");
        else if (p.current_stock > p.saved_stock) stock = t("More available");
        return (
          <div className="memory-row" key={p.slug}>
            <b>
              {p.listed ? (
                <a href={"/product/" + p.slug}>{name(p)}</a>
              ) : (
                name(p)
              )}
            </b>
            <span>
              {price}
              {delta !== 0 && (
                <>
                  {" "}
                  {money(Math.abs(delta))}{" "}
                  <small>
                    ({money(p.saved_price)} → {money(p.current_price)})
                  </small>
                </>
              )}
            </span>
            <span>{stock}</span>
          </div>
        );
      })}
    </section>
  );
}

export function MeasurementDesk() {
  const { data, t } = useShop();
  return (
    <section className="tool-desk">
      <p>
        {t(
          "Requests with the most shoppers appear first. Publish a physical measurement in millimetres to answer everyone who asked.",
        )}
      </p>
      {!data.rows.length && <Empty title={t("No watches available")} />}
      {data.rows.map((r: Row) => (
        <article key={r.id + r.kind}>
          <div>
            <small>{r.sku}</small>
            <h3>{r.name}</h3>
            <p>
              {t(measurementLabels[r.kind as Measure])} ·{" "}
              <b>
                {r.requests} {t(r.requests === 1 ? "request" : "requests")}
              </b>
            </p>
          </div>
          <Form
            action="measurement.publish"
            values={{ id: r.id, kind: r.kind }}
            label="Publish"
          >
            <label className="field">
              <span>{t("Measured value (mm)")}</span>
              <input
                name="mm"
                type="number"
                min="1"
                max={r.kind === "span" ? 100 : 50}
                step="0.1"
                required
                defaultValue={r.mm ?? ""}
              />
            </label>
          </Form>
        </article>
      ))}
    </section>
  );
}

export function FollowUps() {
  const { data, user, date, t } = useShop();
  const reasons: Record<string, string> = {
    retry: "Failed delivery",
    cash: "Delivered, cash outstanding",
    confirm: "Pending over 24 hours",
  };
  const actions: Record<string, string> = {
    retry: "Arrange another delivery attempt",
    cash: "Review cash collection",
    confirm: "Review and confirm the order",
  };
  return (
    <section className="tool-desk">
      <p>
        {t(
          "Failed deliveries come first, followed by outstanding cash and orders waiting for confirmation.",
        )}
      </p>
      {!data.rows.length && <Empty title={t("No orders need follow-up")} />}
      {data.rows.map((r: Row) => (
        <article key={r.number}>
          <div>
            <small>{date(r.since)}</small>
            <h3>{r.number}</h3>
            <p>{t(reasons[r.reason])}</p>
          </div>
          <a
            className="outline"
            href={
              "/" +
              user!.role +
              (r.reason === "cash" ? "/payments" : "/order") +
              "?number=" +
              encodeURIComponent(r.number)
            }
          >
            {t(actions[r.reason])}
          </a>
        </article>
      ))}
    </section>
  );
}
