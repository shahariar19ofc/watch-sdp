"use client";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Boxes,
  Package,
  Truck,
  Settings,
  UsersRound,
  ClipboardList,
  Tags,
  BookOpen,
  Receipt,
  BarChart3,
  Bell,
  History,
  Headphones,
  Layers3,
  Menu,
} from "lucide-react";
import { useShop, Form, Action, Field, Empty } from "./ui";
import { OrderView } from "./Customer";
import {
  can,
  grants,
  employeeGrants,
  workflow,
  transitionGrant,
  type Row,
} from "@/lib/roles";
import { reportTypes } from "@/lib/report-types";
import { paymentLabel, paymentOptions } from "@/lib/payment-status";
import { MeasurementDesk, FollowUps } from "./WatchTools";
const nav = [
  ["overview", "Overview", "", LayoutDashboard],
  ["orders", "Orders", "orders.view", ClipboardList],
  ["follow-ups", "Order follow-ups", "follow-up-access", Bell],
  ["tasks", "Tasks", "orders.view", ClipboardList],
  ["products", "Products", "products.manage", Package],
  ["measurement-desk", "Measurement Desk", "products.manage", Layers3],
  ["brands", "Brands", "products.manage", Tags],
  ["categories", "Categories", "products.manage", Layers3],
  ["inventory", "Inventory", "inventory.manage", Boxes],
  ["payments", "Payments & returns", "payments.manage", Receipt],
  ["coupons", "Coupons", "coupons.manage", Tags],
  ["customers", "Customers", "customers.manage", UsersRound],
  ["team", "Staff access", "owner", UsersRound],
  ["shipping", "Delivery zones", "settings.manage", Truck],
  ["content", "Pages & subscribers", "content.manage", BookOpen],
  ["settings", "Store settings", "settings.manage", Settings],
  ["reports", "Reports", "reports.view", BarChart3],
  ["support", "Support", "support.manage", Headphones],
  ["notifications", "Notifications", "", Bell],
  ["activity", "Activity", "", History],
] as const;
const titles = Object.fromEntries(nav.map(([slug, label]) => [slug, label]));
function Table({
  rows,
  cols,
  render,
}: {
  rows: Row[];
  cols: Record<string, string>;
  render?: (r: Row) => ReactNode;
}) {
  const { date } = useShop();
  const [page, setPage] = useState(0);
  if (!rows.length) return <Empty title="No records yet" />;
  const max = Math.ceil(rows.length / 12),
    index = Math.min(max - 1, page);
  return (
    <>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {Object.values(cols).map((k) => (
                <th key={k}>{k}</th>
              ))}
              {render && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {rows.slice(index * 12, index * 12 + 12).map((r, i) => (
              <tr key={r.id || r.code || i}>
                {Object.keys(cols).map((k) => (
                  <td key={k}>
                    {r[k] == null
                      ? "—"
                      : k === "created_at"
                        ? date(r[k])
                        : typeof r[k] === "boolean"
                          ? r[k]
                            ? "Active"
                            : "Inactive"
                          : String(r[k])}
                  </td>
                ))}
                {render && <td>{render(r)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {max > 1 && (
        <div className="tabs">
          <button disabled={!index} onClick={() => setPage(index - 1)}>
            Previous
          </button>
          <span>
            {index + 1} / {max}
          </span>
          <button
            disabled={index === max - 1}
            onClick={() => setPage(index + 1)}
          >
            Next
          </button>
        </div>
      )}
    </>
  );
}
function Toggle({
  name,
  label,
  value = true,
}: {
  name: string;
  label: string;
  value?: boolean;
}) {
  return (
    <label className="check">
      <input type="checkbox" name={name} defaultChecked={value} /> {label}
    </label>
  );
}
function Drawer({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="editor">
      <summary>{label}</summary>
      {children}
    </details>
  );
}
function ProductForm({ p = {} }: { p?: Row }) {
  const { data, run, user } = useShop();
  const [images, setImages] = useState<string>(
    (p.images || ["/images/watch-1.webp"]).join("\n"),
  );
  const [uploading, setUploading] = useState(false);
  const choices = (v: Row[]) => v.map((r) => ({ value: r.id, label: r.name }));
  return (
    <Form
      action="product"
      values={{ id: p.id || "", images }}
      className="grid-form"
    >
      <Field name="name" label="Product name" defaultValue={p.name} required />
      <Field name="slug" label="URL slug" defaultValue={p.slug} required />
      <Field name="sku" label="SKU" defaultValue={p.sku} required />
      <Field
        name="brand_id"
        label="Brand"
        options={choices(data.brands)}
        defaultValue={p.brand_id}
      />
      <Field
        name="category_id"
        label="Category"
        options={choices(data.categories)}
        defaultValue={p.category_id}
      />
      <Field
        name="price"
        label="Regular price (BDT)"
        type="number"
        min={1}
        required
        defaultValue={p.price}
      />
      <Field
        name="sale"
        label="Sale price (BDT)"
        type="number"
        min={1}
        defaultValue={p.sale ?? ""}
      />
      {user!.role !== "employee" && (
        <Field
          name="cost"
          label="Purchase cost (BDT)"
          type="number"
          min={0}
          defaultValue={p.cost || 0}
        />
      )}
      <Field
        name="low_stock"
        label="Low stock threshold"
        type="number"
        min={0}
        defaultValue={p.low_stock ?? 3}
      />
      {!p.id && (
        <Field
          name="stock"
          label="Opening quantity"
          type="number"
          min={0}
          defaultValue={0}
        />
      )}
      <Field
        name="description"
        label="Description"
        type="textarea"
        defaultValue={p.description}
        wide
      />
      <Field
        name="family"
        label="Variant group (same value links related SKUs)"
        defaultValue={p.family}
      />
      <Field name="seo_title" label="Search title" defaultValue={p.seo_title} />
      <Field
        name="seo_description"
        label="Search description"
        defaultValue={p.seo_description}
      />
      <Field name="name_bn" label="Bangla name" defaultValue={p.name_bn} />
      <Field
        name="description_bn"
        label="Bangla description"
        type="textarea"
        defaultValue={p.description_bn}
      />
      <Field
        name="specs"
        label="Specifications (JSON)"
        type="textarea"
        defaultValue={JSON.stringify(p.specs || {}, null, 2)}
        wide
      />
      <Field
        name="warranty"
        label="Warranty information"
        defaultValue={p.warranty}
        wide
      />
      <label className="field span">
        Image paths in gallery order · first image is primary
        <textarea
          value={images}
          onChange={(e) => setImages(e.target.value)}
          required
        />
      </label>
      <label className="field span">
        Upload pictures (2.5 MB each)
        <input
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp"
          disabled={uploading}
          onChange={async (e) => {
            const files = Array.from(e.target.files || []);
            setUploading(true);
            try {
              for (const f of files) {
                if (f.size > 2500000) {
                  alert("Choose images smaller than 2.5 MB.");
                  continue;
                }
                const img = await new Promise<string>((resolve, reject) => {
                  const reader = new FileReader();
                  reader.onload = () =>
                    resolve(String(reader.result).split(",")[1]);
                  reader.onerror = reject;
                  reader.readAsDataURL(f);
                });
                const r = await run(
                  "upload",
                  { image: img },
                  { refresh: false },
                );
                if (r.image)
                  setImages((v) => [v, r.image].filter(Boolean).join("\n"));
              }
            } finally {
              setUploading(false);
            }
          }}
        />
      </label>
      <Toggle name="active" label="Published" value={p.active ?? true} />
      <Toggle name="featured" label="Featured" value={!!p.featured} />
    </Form>
  );
}
function CsvImport() {
  const { data, run, tell } = useShop();
  const [text, setText] = useState("");
  return (
    <div className="form">
      <p>
        Import up to 250 new products. Use existing brand and category names.
        The name, slug, SKU, brand, category and price columns are required.
      </p>
      <label className="field">
        CSV file
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            if (e.target.files?.[0]) setText(await e.target.files[0].text());
          }}
        />
      </label>
      <label className="field">
        CSV contents
        <textarea
          value={text}
          rows={5}
          onChange={(e) => setText(e.target.value)}
          placeholder="name,slug,sku,brand,category,price,stock,image"
        />
      </label>
      <button
        className="button"
        onClick={async () => {
          try {
            const result: string[][] = [];
            let row: string[] = [],
              cell = "",
              quoted = false;
            for (let i = 0; i < text.length; i++) {
              const c = text[i];
              if (c === '"') {
                if (quoted && text[i + 1] === '"') {
                  cell += '"';
                  i++;
                } else quoted = !quoted;
              } else if (c === "," && !quoted) {
                row.push(cell);
                cell = "";
              } else if (c === "\n" && !quoted) {
                row.push(cell.trim());
                result.push(row);
                row = [];
                cell = "";
              } else cell += c;
            }
            if (quoted) throw Error("An entry has an unclosed quote.");
            if (row.length || cell) {
              row.push(cell.trim());
              result.push(row);
            }
            const [keys, ...lines] = result;
            const rows = lines
              .filter((r) => r.some(Boolean))
              .map((r) => {
                const v = Object.fromEntries(
                  keys.map((k, i) => [k.trim(), r[i]?.trim()]),
                );
                return {
                  ...v,
                  brand_id: data.brands.find((b: Row) => b.name === v.brand)
                    ?.id,
                  category_id: data.categories.find(
                    (b: Row) => b.name === v.category,
                  )?.id,
                  active: true,
                  images: [v.image || "/images/watch-1.webp"],
                };
              });
            await run("import", { rows });
          } catch (e) {
            tell(e instanceof Error ? e.message : "Check CSV format.");
          }
        }}
      >
        Import products
      </button>
    </div>
  );
}
function TeamForm({ r }: { r?: Row }) {
  const [role, setRole] = useState(r?.role || "employee"),
    [perms, setPerms] = useState<string[]>(r?.permissions || ["orders.view"]),
    [invite, setInvite] = useState("");
  return (
    <>
      <Form
        action={r ? "staff" : "invite"}
        values={{ role, permissions: perms, id: r?.id }}
        label={r ? "Update access" : "Create invitation"}
        after={(v) => v.invite && setInvite(location.origin + v.invite)}
      >
        {!r && <Field name="email" label="Staff email" type="email" required />}
        <label className="field">
          Role
          <select
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              if (e.target.value === "employee")
                setPerms(perms.filter((v) => employeeGrants.includes(v)));
            }}
          >
            <option>employee</option>
            <option>admin</option>
          </select>
        </label>
        <div className="permission-list">
          {(role === "employee" ? employeeGrants : grants).map((p) => (
            <label key={p}>
              <input
                type="checkbox"
                checked={perms.includes(p)}
                onChange={() =>
                  setPerms(
                    perms.includes(p)
                      ? perms.filter((x) => x !== p)
                      : [...perms, p],
                  )
                }
              />{" "}
              {p}
            </label>
          ))}
        </div>
        {r && <Toggle label="Active account" name="active" value={r.active} />}
      </Form>
      {invite && (
        <label className="field">
          Private invitation · valid for 48 hours
          <input readOnly value={invite} onFocus={(e) => e.target.select()} />
        </label>
      )}
    </>
  );
}
function Overview() {
  const { data, money, path, f } = useShop();
  const url = "/" + path[0];
  return (
    <>
      <form className="catalog-bar">
        <Field
          name="range"
          label="Period"
          options={[
            "All time",
            "Today",
            "Yesterday",
            "Last 7 days",
            "Last 30 days",
            "This month",
            "Previous month",
            "Custom",
          ]}
          defaultValue={f.range}
        />
        <Field name="from" label="From" type="date" defaultValue={f.from} />
        <Field name="to" label="To" type="date" defaultValue={f.to} />
        <button className="outline">Apply</button>
      </form>
      <div className="metrics">
        <div>
          <small>Orders</small>
          <strong>
            {data.counts.reduce((n: number, r: Row) => n + r.n, 0)}
          </strong>
        </div>
        {data.money && (
          <>
            <div>
              <small>Net payments received</small>
              <strong>
                {money(data.money.collected - data.money.refunds)}
              </strong>
            </div>
            <div>
              <small>Awaiting collection</small>
              <strong>{money(data.money.pending)}</strong>
            </div>
            <div>
              <small>Refunds recorded</small>
              <strong>{money(data.money.refunds)}</strong>
            </div>
          </>
        )}
        {data.inventory && (
          <div>
            <small>Low-stock products</small>
            <strong>{data.inventory.low}</strong>
          </div>
        )}
      </div>
      <h3>Order pipeline</h3>
      {data.counts.length ? (
        <div className="bars">
          {data.counts.map((v: Row) => (
            <div key={v.status}>
              <b>{v.status}</b>
              <i
                style={{
                  width:
                    Math.max(
                      3,
                      (65 * v.n) /
                        Math.max(...data.counts.map((c: Row) => c.n)),
                    ) + "%",
                }}
              />
              <span>{v.n}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">Orders will appear here after checkout.</p>
      )}
      {data.trend.length > 0 && (
        <>
          <h3>Net collected by order date</h3>
          <Table
            rows={data.trend}
            cols={{ sales_day: "Order date", amount: "Net collected (BDT)" }}
          />
        </>
      )}
      <h3>Recent orders</h3>
      <Table
        rows={data.recent}
        cols={{
          number: "Order",
          name: "Customer",
          status: "Status",
          total: "Total (BDT)",
        }}
        render={(r) => <a href={url + "/order?number=" + r.number}>Open</a>}
      />
    </>
  );
}
function PaymentEditor({ id, method, status, orderStatus, revision, amount }: {
  id: string; method: string; status: string; orderStatus: string; revision: number; amount: number;
}) {
  const { money } = useShop();
  const options = paymentOptions(method, status, orderStatus);
  if (!options.length) {
    if (method !== "COD" && status === "Pending") return <p>Awaiting confirmation from the payment provider.</p>;
    return <p>Payment status · <strong>{paymentLabel(status)}</strong></p>;
  }
  return (
    <Form key={revision} action="payment.status" values={{ id, revision }} label="Save payment status">
      <Field name="status" label="Payment status" required defaultValue={status}
        options={[status, ...options].map(value => ({ value, label: paymentLabel(value) }))} />
      <p className="muted">{options.includes("Paid")
        ? "Choose Received once the full " + money(amount) + " has been collected."
        : "Choose Pending to reopen collection."}</p>
    </Form>
  );
}

function OrderOps() {
  const { data, user, path } = useShop();
  const router = useRouter();
  const o = data.order;
  const next = (workflow[o.status] || []).filter((s) =>
    can(user, transitionGrant[s]),
  );
  return (
    <>
      {(data.rider || can(user, "orders.assign")) && (
        <section className="order-assignment" aria-label="Delivery assignment">
          <h2>Delivery person</h2>
          {data.rider ? <p><strong>{data.rider.name}</strong> · <a href={"tel:"+data.rider.phone}>{data.rider.phone}</a></p>
            : <p>Enter the rider’s name and Bangladesh mobile number to assign this delivery.</p>}
          {can(user, "orders.assign") && <>
            <Form action="rider.save" values={{id:o.id,version:data.rider?.version ?? null}} label="Save delivery assignment">
              <Field key={"name-"+(data.rider?.version ?? "")} name="name" label="Delivery person’s name" defaultValue={data.rider?.name ?? ""} required/>
              <Field key={"phone-"+(data.rider?.version ?? "")} name="phone" label="Delivery mobile number" type="tel" placeholder="01XXXXXXXXX" defaultValue={data.rider?.phone ?? ""} required/>
            </Form>
            {data.rider && <Action className="plain" action="rider.remove" values={{id:o.id,version:data.rider.version}}>Remove delivery person</Action>}
          </>}
        </section>
      )}
      {can(user, "orders.assign") && (
        <Drawer label="Internal staff assignment">
          <Form action="assign" values={{ id: o.id, previous_assignee: o.assigned_to }} label="Save assignment">
            <label className="field">
              <span>Staff member</span>
              <select key={o.assigned_to || "unassigned"} name="assigned_to" defaultValue={o.assigned_to || ""}>
                <option value="">Unassigned</option>
                {o.assigned_to && !data.staff.some((s: Row) => s.id === o.assigned_to) && (
                  <option value={o.assigned_to}>Previous assignee (unavailable)</option>
                )}
                {data.staff.map((s: Row) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {s.role === "super-admin" ? "Owner" : s.role === "admin" ? "Admin" : "Employee"}{s.id === user!.id ? " (you)" : ""}
                  </option>
                ))}
              </select>
            </label>
          </Form>
          {data.staff.length < 2 && <p className="muted">{user!.role === "super-admin"
            ? "Need another assignee? Invite a teammate with orders.view access. Once they accept, refresh the list."
            : "The store owner can invite more teammates or grant them orders.view access."}</p>}
          {user!.role === "super-admin" && <Drawer label="Invite a teammate"><TeamForm /></Drawer>}
          <button className="plain" type="button" onClick={() => router.refresh()}>Refresh staff list</button>
        </Drawer>
      )}
      {can(user, "payments.manage") && (
        <section className="order-payment" aria-label="Payment management">
          <h2>Payment</h2>
          <PaymentEditor id={o.id} method={o.method} status={o.payment_status}
            orderStatus={o.status} revision={o.payment_revision} amount={o.total} />
          <a href={"/" + path[0] + "/payments?number=" + encodeURIComponent(o.number)}>View payment and returns</a>
        </section>
      )}
      <OrderView o={o} staff />
      <div className="admin-forms">
        {next.length > 0 && (
          <Drawer label="Update order status">
            <Form action="status" values={{ id: o.id }}>
              <Field name="status" label="Next status" options={next} />
              <Field
                name="note"
                label="Customer-visible note (required for cancellation or failed delivery)"
                type="textarea"
              />
            </Form>
          </Drawer>
        )}
        {can(user, "orders.ship") && (
          <Drawer label="Courier and internal notes">
            <Form action="delivery" values={{ id: o.id }}>
              <Field
                name="courier"
                label="Courier partner"
                defaultValue={o.courier}
              />
              <Field
                name="tracking"
                label="Courier reference"
                defaultValue={o.tracking}
              />
              <Field
                name="internal_note"
                label="Internal note"
                type="textarea"
                defaultValue={o.internal_note}
              />
            </Form>
          </Drawer>
        )}
      </div>
    </>
  );
}
function Bulk({ rows, kind }: { rows: Row[]; kind: string }) {
  const [ids, setIds] = useState<string[]>([]);
  return (
    <Form
      action={kind}
      values={{ ids }}
      label={
        kind === "bulkStock"
          ? "Apply stock adjustment"
          : "Archive selected products"
      }
    >
      <div className="permission-list">
        {rows.map((v) => (
          <label key={v.id}>
            <input
              type="checkbox"
              checked={ids.includes(v.id)}
              onChange={() =>
                setIds(
                  ids.includes(v.id)
                    ? ids.filter((x) => x !== v.id)
                    : [...ids, v.id],
                )
              }
            />{" "}
            {v.name}
          </label>
        ))}
      </div>
      {kind === "bulkStock" && (
        <>
          <Field
            name="delta"
            label="Quantity change per product"
            type="number"
            required
          />
          <Field name="reason" label="Reason" required />
        </>
      )}
    </Form>
  );
}
function Coupon({ r = {} }: { r?: Row }) {
  const { data } = useShop();
  return (
    <Form action="coupon" className="grid-form">
      <Field name="code" label="Code" required defaultValue={r.code} />
      <Field
        name="kind"
        label="Discount type"
        options={["percent", "fixed", "shipping"]}
        defaultValue={r.kind}
      />
      {Object.entries({
        amount: "Value",
        minimum: "Minimum spend",
        maximum: "Maximum discount (0 = unlimited)",
        usage_limit: "Total uses (0 = unlimited)",
        per_customer: "Uses per account (0 = unlimited)",
      }).map(([k, l]) => (
        <Field
          name={k}
          label={l}
          key={k}
          type="number"
          min={0}
          defaultValue={r[k] || 0}
        />
      ))}
      {[
        ["product_id", "products"],
        ["brand_id", "brands"],
        ["category_id", "categories"],
      ].map(([key, list]) => (
        <Field
          key={key}
          name={key}
          label={"Eligible " + list}
          defaultValue={r[key] || ""}
          options={[
            { value: "", label: "All" },
            ...data[list].map((v: Row) => ({ value: v.id, label: v.name })),
          ]}
        />
      ))}
      <Field
        name="starts"
        label="Start date"
        type="date"
        defaultValue={r.starts?.slice(0, 10)}
      />
      <Field
        name="ends"
        label="Expiration date"
        type="date"
        defaultValue={r.ends?.slice(0, 10)}
      />
      <Toggle name="active" label="Active" value={r.active ?? true} />
    </Form>
  );
}
function SpendTierEditor({ offer }: { offer: { tiers: {minimum:number; percent:number}[]; revision:number } }) {
  const [rows,setRows] = useState(offer.tiers.map((tier,index)=>({...tier,key:index})));
  const [nextKey,setNextKey] = useState(rows.length);
  return <section className="tier-editor">
    <h2>Automatic spending discounts</h2>
    <p>Set the minimum watch subtotal in taka and the percentage saved. Higher limits must earn higher rates. Remove all tiers and save to turn the offer off.</p>
    <Form action="spend-offer" label="Save spending tiers" prepare={fields=>({
      revision:offer.revision,
      tiers:rows.map(row=>({minimum:Number(fields["minimum"+row.key]),percent:Number(fields["percent"+row.key])})),
    })}>
      {rows.map((row,index)=><div key={row.key} className="tier-edit-row">
        <label className="field"><span>Minimum spend (৳)</span><input type="number" required min={1} max={99999999} step={1} name={"minimum"+row.key} defaultValue={row.minimum || ""}/></label>
        <label className="field"><span>Discount (%)</span><input type="number" required min={1} max={100} step={1} name={"percent"+row.key} defaultValue={row.percent || ""}/></label>
        <button type="button" className="plain" aria-label={"Remove tier "+(index+1)} onClick={()=>setRows(rows.filter(r=>r.key!==row.key))}>Remove</button>
      </div>)}
      <div><button type="button" className="outline" disabled={rows.length>=20} onClick={()=>{setRows([...rows,{key:nextKey,minimum:0,percent:0}]);setNextKey(nextKey+1);}}>Add spending tier</button></div>
    </Form>
  </section>;
}
function Module({ tab }: { tab: string }) {
  const { data, user, path, f } = useShop();
  const url = "/" + path[0],
    rows: Row[] = data.rows || [];
  if (tab === "overview") return <Overview />;
  if (tab === "measurement-desk") return <MeasurementDesk/>;
  if (tab === "follow-ups") return <FollowUps/>;
  if (tab === "order") return <OrderOps />;
  const search = (
    <form className="catalog-bar">
      <input
        aria-label="Search records"
        name="q"
        placeholder="Search records…"
        defaultValue={f.q}
      />
      {tab === "orders" && (
        <Field
          name="status"
          label="Status"
          options={["", ...Object.keys(workflow)]}
          defaultValue={f.status}
        />
      )}
      <button className="outline">Search</button>
    </form>
  );
  if (tab === "orders")
    return (
      <>
        {search}
        <Table
          rows={rows.map(r => ({ ...r, payment_label: paymentLabel(r.payment_status) }))}
          cols={{
            number: "Order number",
            name: "Customer",
            status: "Status",
            payment_label: "Payment",
            delivery_person: "Delivery person",
            assignee: "Staff member",
            total: "BDT",
            created_at: "Placed",
          }}
          render={(r) => (
            <a className="plain" href={url + "/order?number=" + r.number}>
              Open order
            </a>
          )}
        />
      </>
    );
  if (tab === "tasks")
    return (
      <>
        {can(user, "orders.assign") && (
          <Drawer label="Assign a task">
            <Form action="task" label="Assign task">
              <Field name="title" label="Task" required />
              <Field name="description" label="Instructions" type="textarea" />
              <Field
                name="employee_id"
                label="Employee"
                options={data.staff.map((s: Row) => ({
                  value: s.id,
                  label: s.name,
                }))}
              />
            </Form>
          </Drawer>
        )}
        <Table
          rows={rows}
          cols={{
            title: "Task",
            description: "Instructions",
            employee: "Employee",
          }}
          render={(r) =>
            r.complete ? (
              "Complete"
            ) : r.employee_id === user?.id ? (
              <Action action="taskDone" values={{ id: r.id }}>
                Mark complete
              </Action>
            ) : (
              "Assigned"
            )
          }
        />
      </>
    );
  if (tab === "products")
    return (
      <>
        {search}
        <Drawer label="Create a product">
          <ProductForm />
        </Drawer>
        <Drawer label="Bulk import from CSV">
          <CsvImport />
        </Drawer>
        <Drawer label="Archive multiple products">
          <Bulk rows={rows} kind="bulkArchive" />
        </Drawer>
        <Table
          rows={rows}
          cols={{
            sku: "SKU",
            name: "Watch",
            stock: "Stock",
            price: "Regular price",
            active: "Visibility",
          }}
          render={(r) => (
            <>
              <Drawer label="Edit">
                <ProductForm p={r} />
              </Drawer>
              <Action
                className="plain"
                action="duplicate"
                values={{ id: r.id }}
              >
                Duplicate
              </Action>
              {r.active && (
                <Action
                  className="plain"
                  action="archive"
                  values={{ id: r.id }}
                >
                  Archive
                </Action>
              )}
            </>
          )}
        />
      </>
    );
  if (tab === "inventory")
    return (
      <>
        <Drawer label="Adjust multiple products">
          <Bulk rows={rows} kind="bulkStock" />
        </Drawer>
        <Table
          rows={rows}
          cols={{
            sku: "SKU",
            name: "Product",
            stock: "Available",
            low_stock: "Low stock level",
          }}
          render={(r) => (
            <Drawer label="Adjust stock">
              <Form action="stock" values={{ id: r.id }}>
                <Field
                  name="delta"
                  type="number"
                  label="Quantity change (+ or −)"
                  required
                />
                <Field name="reason" label="Reason" required />
              </Form>
            </Drawer>
          )}
        />
        <h3>Inventory movements</h3>
        <Table
          rows={data.movements}
          cols={{
            name: "Product",
            delta: "Change",
            reason: "Reason",
            actor: "Recorded by",
            created_at: "Date",
          }}
        />
      </>
    );
  if (tab === "brands" || tab === "categories") {
    const type = tab === "brands" ? "brand" : "category";
    const editor = (r: Row = {}) => (
      <Form action={type} values={{ id: r.id }}>
        <Field name="name" label="Name" required defaultValue={r.name} />
        <Field
          name="description"
          label="Description"
          type="textarea"
          defaultValue={r.description}
        />
        <Field
          name="image"
          label="Image path (optional)"
          defaultValue={r.image}
        />
        {tab === "categories" && (
          <>
            <Field
              name="parent_id"
              label="Parent category"
              defaultValue={r.parent_id || ""}
              options={[
                { value: "", label: "Top level" },
                ...rows
                  .filter((v) => v.id !== r.id)
                  .map((v) => ({ value: v.id, label: v.name })),
              ]}
            />
            <Field
              name="display_order"
              type="number"
              label="Display order"
              defaultValue={r.display_order || 0}
            />
          </>
        )}
        <Toggle name="active" label="Visible" value={r.active ?? true} />
      </Form>
    );
    return (
      <>
        <Drawer label={"Add " + type}>{editor()}</Drawer>
        <Table
          rows={rows}
          cols={{
            name: "Name",
            description: "Description",
            active: "Visibility",
          }}
          render={(r) => <Drawer label="Edit">{editor(r)}</Drawer>}
        />
      </>
    );
  }
  if (tab === "coupons")
    return (
      <>
        <SpendTierEditor key={data.spendOffer.revision} offer={data.spendOffer}/>
        <Drawer label="Create a coupon">
          <Coupon />
        </Drawer>
        <Table
          rows={rows}
          cols={{
            code: "Code",
            kind: "Type",
            amount: "Value",
            minimum: "Minimum spend",
            active: "Status",
          }}
          render={(r) => (
            <Drawer label="Edit">
              <Coupon r={r} />
            </Drawer>
          )}
        />
      </>
    );
  if (tab === "team")
    return (
      <>
        <Drawer label="Invite staff">
          <TeamForm />
        </Drawer>
        <Table
          rows={rows}
          cols={{
            name: "Name",
            email: "Email",
            role: "Role",
            active: "Access",
          }}
          render={(r) =>
            r.role === "super-admin" ? (
              "Owner"
            ) : (
              <Drawer label="Manage access">
                <TeamForm r={r} />
              </Drawer>
            )
          }
        />
      </>
    );
  if (tab === "customers")
    return (
      <>
        {search}
        <Table
          rows={rows}
          cols={{
            name: "Customer",
            email: "Email",
            phone: "Phone",
            orders: "Orders",
            spent: "Net paid",
            active: "Access",
          }}
          render={(r) => (
            <Drawer label="Manage">
              <Form action="customer" values={{ id: r.id }}>
                <Field
                  name="notes"
                  label="Customer notes"
                  type="textarea"
                  defaultValue={r.notes}
                />
                <Toggle name="active" label="Active account" value={r.active} />
              </Form>
            </Drawer>
          )}
        />
      </>
    );
  if (tab === "shipping")
    return (
      <Table
        rows={rows}
        cols={{
          name: "Zone",
          fee: "Delivery fee",
          threshold: "Free shipping from",
          estimate: "Estimate",
        }}
        render={(r) => (
          <Drawer label="Edit">
            <Form action="shipping" values={{ name: r.name }}>
              <Field
                name="fee"
                type="number"
                min={0}
                label="Fee (BDT)"
                defaultValue={r.fee}
              />
              <Field
                name="threshold"
                type="number"
                min={0}
                label="Free shipping threshold (0 disables)"
                defaultValue={r.threshold}
              />
              <Field
                name="estimate"
                label="Delivery estimate"
                defaultValue={r.estimate}
              />
            </Form>
          </Drawer>
        )}
      />
    );
  if (tab === "content")
    return (
      <>
        <h3>Homepage sections</h3>
        <Table
          rows={data.sections}
          cols={{
            title: "Section",
            position: "Display order",
            visible: "Visible",
          }}
          render={(r) => (
            <Drawer label="Edit">
              <Form action="section" values={{ key: r.key }}>
                <Field
                  name="title"
                  label="Section title"
                  required
                  defaultValue={r.title}
                />
                <Field
                  name="position"
                  label="Position"
                  min={0}
                  type="number"
                  defaultValue={r.position}
                />
                <Toggle name="visible" label="Visible" value={r.visible} />
              </Form>
            </Drawer>
          )}
        />
        <h3>Information pages</h3>
        <Table
          rows={rows}
          cols={{ title: "Page", slug: "URL slug" }}
          render={(r) => (
            <Drawer label="Edit content">
              <Form action="page" values={{ slug: r.slug }}>
                {["title", "body", "title_bn", "body_bn"].map((k) => (
                  <Field
                    key={k}
                    name={k}
                    label={k.replace("_bn", " (Bangla)")}
                    type={k.startsWith("body") ? "textarea" : "text"}
                    defaultValue={r[k]}
                  />
                ))}
              </Form>
            </Drawer>
          )}
        />
        <h3>Newsletter subscribers</h3>
        <Table
          rows={data.subscribers}
          cols={{ email: "Email", created_at: "Subscribed" }}
        />
      </>
    );
  if (tab === "settings")
    return (
      <Table
        rows={rows}
        cols={{ key: "Store setting", value: "Current value" }}
        render={(r) => (
          <Drawer label="Edit">
            <Form action="settings" values={{ key: r.key }}>
              <Field
                name="value"
                label={r.key.replaceAll("_", " ")}
                defaultValue={r.value}
                options={
                  r.key === "maintenance" || r.key.endsWith("_visible")
                    ? ["true", "false"]
                    : undefined
                }
              />
            </Form>
          </Drawer>
        )}
      />
    );
  if (tab === "reports")
    return (
      <div className="directory">
        {reportTypes.map((s) => (
          <a href={"/api/report?type=" + encodeURIComponent(s)} key={s}>
            {s}
            <small>Download CSV</small>
          </a>
        ))}
      </div>
    );
  if (tab === "payments")
    return (
      <Table
        rows={rows.map(r => ({ ...r, payment_label: paymentLabel(r.status) }))}
        cols={{
          number: "Order",
          method: "Method",
          payment_label: "Payment",
          amount: "BDT",
          refunded: "Refunded",
          return_status: "Return",
          reason: "Return reason",
        }}
        render={(r) => (
          <>
            {paymentOptions(r.method, r.status, r.order_status).length > 0 ? (
              <Drawer label="Update payment">
                <PaymentEditor id={r.id} method={r.method} status={r.status} orderStatus={r.order_status}
                  revision={r.status_revision} amount={r.amount} />
              </Drawer>
            ) : r.method !== "COD" && r.status === "Pending" && <span>Awaiting provider confirmation</span>}
            {r.return_status === "Requested" &&
              ["Approved", "Rejected"].map((s) => (
                <Action
                  key={s}
                  action="returnDecision"
                  values={{ id: r.id, status: s }}
                >
                  {s}
                </Action>
              ))}
            {r.return_status === "Approved" && (
              <Action
                action="returnDecision"
                values={{ id: r.id, status: "Received" }}
              >
                Confirm returned stock
              </Action>
            )}
            {(r.return_status === "Received" || (r.method === "COD" && r.order_status === "Cancelled")) &&
              ["Paid", "Partially refunded"].includes(r.status) && (
                <Drawer label="Record refund paid">
                  <Form action="refund" values={{ id: r.id, previous_refunded: r.refunded }}>
                    <Field
                      name="amount"
                      label="Amount returned (BDT)"
                      type="number"
                      min={1}
                      max={r.amount - r.refunded}
                      required
                    />
                  </Form>
                </Drawer>
              )}
          </>
        )}
      />
    );
  if (tab === "support")
    return (
      <Table
        rows={rows}
        cols={{
          email: "Contact",
          message: "Request",
          status: "Status",
          created_at: "Opened",
        }}
        render={(r) => (
          <Action
            action="ticket"
            values={{
              id: r.id,
              status: r.status === "Open" ? "Resolved" : "Open",
            }}
          >
            {r.status === "Open" ? "Resolve" : "Reopen"}
          </Action>
        )}
      />
    );
  if (tab === "notifications")
    return (
      <Table
        rows={data.notifications}
        cols={{ message: "Notification", created_at: "Date" }}
      />
    );
  return (
    <Table
      rows={rows}
      cols={{
        action: "Action",
        resource: "Record",
        details: "Details",
        created_at: "Date",
      }}
    />
  );
}
export function Dashboard() {
  const { user, path } = useShop(),
    [show, setShow] = useState(false),
    tab = path[1] || "overview";
  const prefix = "/" + user!.role;
  return (
    <div className="dashboard">
      <aside className={"side " + (show ? "open" : "")}>
        <b>Watch Zone</b>
        <p>
          {user!.role === "super-admin"
            ? "Owner workspace"
            : user!.role === "admin"
              ? "Admin workspace"
              : "Employee workspace"}
        </p>
        <nav>
          {nav
            .filter(
              ([, , permission]) =>
                !permission ||
                (permission === "owner"
                  ? user!.role === "super-admin"
                  : permission === "follow-up-access" ? can(user,"orders.view") || can(user,"payments.manage") : can(user, permission)),
            )
            .map(([s, l, , Icon]) => (
              <a
                key={s}
                href={prefix + (s === "overview" ? "" : "/" + s)}
                className={
                  s === tab || (s === "orders" && tab === "order")
                    ? "current"
                    : ""
                }
              >
                <Icon size={16} />
                {l}
              </a>
            ))}
        </nav>
      </aside>
      <section className="work">
        <div className="work-top">
          <button
            className="outline mobile-menu"
            onClick={() => setShow(!show)}
          >
            <Menu size={17} /> Menu
          </button>
          <span>{user!.name}</span>
          <Action className="plain" action="logout">
            Sign out
          </Action>
        </div>
        <p className="eyebrow">STORE OPERATIONS</p>
        <h1>{titles[tab] || "Order details"}</h1>
        <Module tab={tab} />
      </section>
    </div>
  );
}
