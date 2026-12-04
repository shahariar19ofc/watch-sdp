import { scopedRead } from "./scoped-read.ts";
import { readSpendOffer } from "./spend-offer.ts";
import { fitCatalogue, giftPage, measurementDesk, followUps } from "./watch-tools.ts";
import { type Actor } from "./identity.ts";
import { type Tx } from "./database.ts";
import {
  productView,
  orderAssignees,
  available,
  orderDetail,
  quote,
  publicQuote,
} from "./commerce.ts";
import { type Row, can, requireThat } from "./security.ts";
export type Filters = Record<string, string>;
export async function catalogue(t: Tx, f: Filters) {
  const where = [available],
    args: unknown[] = [];
  function add(expr: string, value: unknown) {
    args.push(value);
    where.push(expr.replaceAll("?", "$" + args.length));
  }
  if (f.q)
    add(
      "(p.name ILIKE ? OR p.name_bn ILIKE ? OR b.name ILIKE ? OR p.sku ILIKE ?)",
      "%" + f.q.slice(0, 100) + "%",
    );
  if (f.brand) add("b.name=?", f.brand);
  if (f.category) add("c.name=?", f.category);
  for (const [key, label] of Object.entries({
    movement: "Movement",
    strap: "Strap",
    dial: "Dial",
    case: "Case",
    water: "Water resistance",
    gender: "Gender",
  }))
    if (f[key]) add("p.specs->>'" + label + "'=?", f[key]);
  if (f.min && Number.isFinite(+f.min))
    add("COALESCE(p.sale,p.price)>=?", +f.min);
  if (f.max && Number.isFinite(+f.max))
    add("COALESCE(p.sale,p.price)<=?", +f.max);
  if (f.stock) where.push("p.stock>0");
  if (f.sale) where.push("p.sale IS NOT NULL AND p.sale<p.price");
  const sort: Record<string, string> = {
    newest: "p.created_at DESC,p.sku",
    low: "COALESCE(p.sale,p.price),p.sku",
    high: "COALESCE(p.sale,p.price) DESC,p.sku",
    rating: "rating DESC,p.sku",
    best: "(SELECT coalesce(sum(i.quantity),0) FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.product_id=p.id AND o.status='Delivered') DESC,p.sku",
    featured: "p.featured DESC,p.sku",
  };
  const sql = productView + " WHERE " + where.join(" AND ");
  const count = await t.one(
    "SELECT count(*)::int n FROM (" + sql + ") x",
    args,
  );
  const pages = Math.max(1, Math.ceil(count!.n / 12));
  const page = Math.min(pages, Math.max(1, parseInt(f.page) || 1));
  const rows = await t.q(
    sql +
      " ORDER BY " +
      (sort[f.sort] || sort.featured) +
      " LIMIT 12 OFFSET " +
      12 * (page - 1),
    args,
  );
  const facets = await t.q(
    "SELECT DISTINCT b.name brand,c.name category,p.specs FROM products p JOIN brands b ON b.id=p.brand_id JOIN categories c ON c.id=p.category_id WHERE " +
      available,
  );
  return { rows, count: count!.n, pages, page, facets };
}
const orderSummary =
  "SELECT o.id,o.number,o.name,o.phone,o.status,o.total,o.assigned_to,o.created_at,p.status payment_status FROM orders o JOIN payments p ON p.order_id=o.id";
const ranges: Record<string, string> = {
  Today: "0",
  Yesterday: "1",
  "Last 7 days": "6",
  "Last 30 days": "29",
};
export async function adminRead(
  t: Tx,
  a: Actor,
  tab: string,
  f: Filters,
): Promise<Row> {
  const u = a.user!;
  if (tab === "measurement-desk") return { rows: await measurementDesk(t,a) };
  if (tab === "follow-ups") return { rows: await followUps(t,a) };
  const orders = can(u, "orders.view"),
    employee = u.role === "employee";
  const where = employee ? " WHERE o.assigned_to=$1" : " WHERE true";
  const params = employee ? [u.id] : [];
  const search = "%" + (f.q || "").slice(0, 100) + "%";
  const notifications = await t.q(
    "SELECT message,created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50",
    [u.id],
  );
  if (tab === "overview" || tab === "reports") {
    const finance = can(u, "reports.view");
    requireThat(tab !== "reports" || finance, "Permission denied.", 403);
    const range = f.range || "All time";
    const today = "(now() AT TIME ZONE 'Asia/Dhaka')::date";
    let dates = "";
    if (range in ranges) {
      dates =
        " AND (o.created_at AT TIME ZONE 'Asia/Dhaka')::date>=" +
        today +
        "-" +
        ranges[range];
      if (range === "Yesterday")
        dates += " AND (o.created_at AT TIME ZONE 'Asia/Dhaka')::date<" + today;
    }
    if (range === "This month" || range === "Previous month")
      dates +=
        " AND date_trunc('month',o.created_at AT TIME ZONE 'Asia/Dhaka')=date_trunc('month',now() AT TIME ZONE 'Asia/Dhaka')" +
        (range === "Previous month" ? "-interval '1 month'" : "");
    if (
      range === "Custom" &&
      /^\d{4}-\d{2}-\d{2}$/.test(f.from || "") &&
      /^\d{4}-\d{2}-\d{2}$/.test(f.to || "")
    )
      dates +=
        " AND (o.created_at AT TIME ZONE 'Asia/Dhaka')::date BETWEEN DATE '" +
        f.from +
        "' AND DATE '" +
        f.to +
        "'";
    const condition = where + dates;
    const recent = orders
      ? await t.q(
          orderSummary + condition + " ORDER BY o.created_at DESC LIMIT 10",
          params,
        )
      : [];
    const counts =
      orders || finance
        ? await t.q(
            "SELECT o.status,count(*)::int n FROM orders o" +
              condition +
              " GROUP BY o.status",
            params,
          )
        : [];
    const money = finance
      ? await t.one(
          "SELECT coalesce(sum(p.amount) FILTER(WHERE p.status IN ('Paid','Refunded','Partially refunded')),0)::float collected,coalesce(sum(p.refunded),0)::float refunds,coalesce(sum(p.amount) FILTER(WHERE p.status IN ('Pending','On hold','Failed')),0)::float pending FROM orders o JOIN payments p ON p.order_id=o.id" +
            condition,
          params,
        )
      : null;
    const trend = finance
      ? await t.q(
          "SELECT to_char(o.created_at AT TIME ZONE 'Asia/Dhaka','YYYY-MM-DD') AS sales_day,sum(p.amount-p.refunded)::float amount FROM orders o JOIN payments p ON p.order_id=o.id" +
            condition +
            " AND p.status IN ('Paid','Refunded','Partially refunded') GROUP BY 1 ORDER BY 1",
          params,
        )
      : [];
    const inventory = can(u, "inventory.manage")
      ? await t.one(
          "SELECT count(*)::int total,count(*) FILTER(WHERE stock<=low_stock)::int low,count(*) FILTER(WHERE stock=0)::int empty FROM products WHERE active",
        )
      : null;
    return { recent, counts, money, trend, inventory, notifications };
  }
  if (tab === "orders") {
    requireThat(orders, "Permission denied.", 403);
    const n = params.length;
    return {
      rows: await t.q(
        "SELECT o.*,coalesce(member.name,'Unassigned') AS assignee,coalesce(r.name,'Unassigned') AS delivery_person FROM (" +
          orderSummary + ") o LEFT JOIN profiles member ON member.id=o.assigned_to LEFT JOIN order_delivery_contacts r ON r.order_id=o.id" +
          where +
          " AND (o.number ILIKE $" +
          (n + 1) +
          " OR o.phone ILIKE $" +
          (n + 1) +
          ") AND ($" +
          (n + 2) +
          "='' OR o.status=$" +
          (n + 2) +
          ") ORDER BY o.created_at DESC",
        [...params, search, f.status || ""],
      ),
    };
  }
  if (tab === "order") {
    const detail = await orderDetail(t, a, f.number || "", undefined, true);
    return {
      order: detail,
      rider: (await t.one("SELECT name,phone,version FROM order_delivery_contacts WHERE order_id=$1", [detail.id])) ?? null,
      staff: can(u, "orders.assign")
        ? await t.q(orderAssignees + " ORDER BY lower(name),id")
        : [],
    };
  }
  if (tab === "tasks") {
    requireThat(
      can(u, "orders.view") || can(u, "orders.assign"),
      "Permission denied.",
      403,
    );
    return {
      rows: await t.q(
        "SELECT t.*,p.name employee FROM tasks t JOIN profiles p ON p.id=t.employee_id WHERE t.employee_id=$2 OR $1::boolean ORDER BY t.complete,t.created_at DESC",
        [can(u, "orders.assign"), u.id],
      ),
      staff: can(u, "orders.assign")
        ? await t.q(
            "SELECT id,name FROM profiles WHERE role='employee' AND active",
          )
        : [],
    };
  }
  if (tab === "notifications") return { notifications };
  if (tab === "activity")
    return {
      rows: await t.q(
        "SELECT action,resource,details,created_at FROM audit_logs WHERE ($1::boolean OR actor=$2) ORDER BY created_at DESC LIMIT 250",
        [u.role === "super-admin", u.id],
      ),
    };
  if (tab === "team") {
    requireThat(u.role === "super-admin", "Owner access required.", 403);
    return {
      rows: await t.q(
        "SELECT id,name,email,role,permissions,active FROM profiles WHERE role<>'customer' ORDER BY name",
      ),
    };
  }
  const perms: Record<string, string> = {
    products: "products.manage",
    brands: "products.manage",
    categories: "products.manage",
    inventory: "inventory.manage",
    coupons: "coupons.manage",
    shipping: "settings.manage",
    content: "content.manage",
    settings: "settings.manage",
    customers: "customers.manage",
    payments: "payments.manage",
    support: "support.manage",
  };
  requireThat(perms[tab] && can(u, perms[tab]), "Permission denied.", 403);
  if (tab === "products") {
    const rows = await t.q(
      "SELECT p.*,b.name brand,c.name category FROM products p JOIN brands b ON b.id=p.brand_id JOIN categories c ON c.id=p.category_id WHERE p.name ILIKE $1 OR p.sku ILIKE $1 ORDER BY p.sku",
      [search],
    );
    if (employee) for (const p of rows) delete p.cost;
    return {
      rows,
      brands: await t.q("SELECT * FROM brands ORDER BY name"),
      categories: await t.q("SELECT * FROM categories ORDER BY name"),
    };
  }
  if (tab === "inventory")
    return {
      rows: await t.q(
        "SELECT id,sku,name,stock,low_stock FROM products ORDER BY stock",
      ),
      movements: await t.q(
        "SELECT p.name,m.delta,m.reason,coalesce(a.name,'Storefront') actor,m.created_at FROM inventory_movements m JOIN products p ON p.id=m.product_id LEFT JOIN profiles a ON a.id=m.actor ORDER BY m.created_at DESC LIMIT 150",
      ),
    };
  if (tab === "customers")
    return {
      rows: await t.q(
        "SELECT u.id,u.name,u.email,u.phone,u.active,u.notes,count(o.id)::int orders,coalesce(sum(p.amount-p.refunded) FILTER(WHERE p.status IN ('Paid','Refunded','Partially refunded')),0)::float spent FROM profiles u LEFT JOIN orders o ON o.user_id=u.id LEFT JOIN payments p ON p.order_id=o.id WHERE u.role='customer' AND (u.name ILIKE $1 OR u.email ILIKE $1) GROUP BY u.id ORDER BY u.created_at DESC",
        [search],
      ),
    };
  if (tab === "payments")
    return {
      rows: await t.q(
        "SELECT o.id,o.number,o.status order_status,p.status,p.status_revision,p.method,p.amount,p.refunded,r.status return_status,r.reason FROM payments p JOIN orders o ON o.id=p.order_id LEFT JOIN returns r ON r.order_id=o.id WHERE ($1::text='' OR o.number=$1) ORDER BY p.updated_at DESC",
        [(f.number || "").slice(0,40)],
      ),
    };
  if (tab === "coupons")
    return {
      rows: await t.q("SELECT * FROM coupons ORDER BY code"),
      spendOffer: await readSpendOffer(t),
      products: await t.q("SELECT id,name FROM products ORDER BY name"),
      brands: await t.q("SELECT id,name FROM brands ORDER BY name"),
      categories: await t.q("SELECT id,name FROM categories ORDER BY name"),
    };
  if (tab === "content")
    return {
      sections: await t.q("SELECT * FROM homepage_sections ORDER BY position"),
      rows: await t.q("SELECT * FROM pages ORDER BY title"),
      subscribers: await t.q(
        "SELECT email,created_at FROM newsletter ORDER BY created_at DESC",
      ),
    };
  const queries: Record<string, string> = {
    brands: "SELECT * FROM brands ORDER BY name",
    categories: "SELECT * FROM categories ORDER BY name",
    shipping: "SELECT * FROM shipping_zones ORDER BY name",
    coupons: "SELECT * FROM coupons ORDER BY code",
    settings:
      "SELECT * FROM settings WHERE key NOT IN ('initialized','demo','sample_orders') ORDER BY key",
    support: "SELECT * FROM tickets ORDER BY created_at DESC",
  };
  return { rows: await t.q(queries[tab]) };
}
export async function accountRead(t: Tx, a: Actor) {
  const u = a.user!;
  return {
    orders: await scopedRead(t, a, () =>
      t.q(orderSummary + " WHERE o.user_id=$1 ORDER BY o.created_at DESC", [
        u.id,
      ]),
    ),
    addresses: await t.q("SELECT * FROM customer_addresses WHERE user_id=$1", [
      u.id,
    ]),
    notifications: await t.q(
      "SELECT message,created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100",
      [u.id],
    ),
    reviews: await t.q(
      "SELECT p.name,r.rating,r.body FROM reviews r JOIN products p ON p.id=r.product_id WHERE r.user_id=$1",
      [u.id],
    ),
  };
}
export async function storeData(
  t: Tx,
  a: Actor,
  path: string[],
  f: Filters,
): Promise<Row> {
  const [page, slug] = path;
  if (page === "fit-studio") return { watches: await fitCatalogue(t,a) };
  if (page === "gift-vote") return giftPage(t,a,slug);
  if (!page || page === "shop" || page === "wishlist") {
    if (page === "wishlist")
      return {
        changes: await t.q(`SELECT p.slug,p.name,p.name_bn,w.saved_price,w.saved_stock,
          coalesce(p.sale,p.price) AS current_price,p.stock AS current_stock,
          (${available}) AS listed FROM wishlist_items w JOIN products p ON p.id=w.product_id
          JOIN brands b ON b.id=p.brand_id JOIN categories c ON c.id=p.category_id
          WHERE w.owner=$1 ORDER BY p.name`, [a.owner]),
        rows: await t.q(
          productView +
            " JOIN wishlist_items w ON w.product_id=p.id WHERE " +
            available +
            " AND w.owner=$1 ORDER BY p.sku",
          [a.owner],
        ),
      };
    const data = await catalogue(t, page ? f : {});
    const sections = !page
      ? await t.q(
          "SELECT * FROM homepage_sections WHERE visible ORDER BY position,key",
        )
      : [];
    const sectionRows: Record<string, Row[]> = {};
    for (const s of sections) {
      if (["new", "offers", "trending", "bestsellers"].includes(s.key)) {
        if (s.key === "bestsellers" || s.key === "trending") {
          const span =
            s.key === "trending"
              ? " AND o.created_at>now()-interval '30 days'"
              : "";
          sectionRows[s.key] = await t.q(
            productView +
              " JOIN (SELECT i.product_id,sum(i.quantity) units FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.status='Delivered'" +
              span +
              " GROUP BY i.product_id) sold ON sold.product_id=p.id WHERE " +
              available +
              " ORDER BY sold.units DESC,p.sku LIMIT 4",
          );
        } else
          sectionRows[s.key] = (
            await catalogue(
              t,
              s.key === "new" ? { sort: "newest" } : { sale: "1" },
            )
          ).rows.slice(0, 4);
      } else if (s.key === "reviews")
        sectionRows.reviews = await t.q(
          "SELECT r.rating,r.body,u.name author,p.name,p.slug FROM reviews r JOIN profiles u ON u.id=r.user_id JOIN products p ON p.id=r.product_id WHERE p.active ORDER BY r.created_at DESC LIMIT 3",
        );
    }
    return {
      sections,
      sectionRows,
      ...data,
      brands: await t.q("SELECT * FROM brands WHERE active ORDER BY name"),
      guides: await t.q(
        "SELECT slug,title,title_bn FROM pages WHERE slug LIKE 'guide-%' ORDER BY slug",
      ),
    };
  }
  if (page === "product") {
    const p = await t.one(
      productView + " WHERE " + available + " AND p.slug=$1",
      [slug || ""],
    );
    requireThat(p, "Watch not found.", 404);
    return {
      product: p,
      variants: p.family
        ? await t.q(
            productView +
              " WHERE " +
              available +
              " AND p.family=$1 ORDER BY p.sku",
            [p.family],
          )
        : [],
      related: await t.q(
        productView +
          " WHERE " +
          available +
          " AND p.id<>$1 ORDER BY (p.category_id=(SELECT category_id FROM products WHERE id=$1)) DESC,p.sku LIMIT 4",
        [p.id],
      ),
      reviews: await t.q(
        "SELECT r.rating,r.body,u.name,r.created_at FROM reviews r JOIN profiles u ON u.id=r.user_id WHERE r.product_id=$1 ORDER BY r.created_at DESC",
        [p.id],
      ),
    };
  }
  if (page === "cart" || page === "checkout")
    return {
      quote: publicQuote(await quote(t, a, "Dhaka", "")),
      zones: await t.q("SELECT * FROM shipping_zones ORDER BY name"),
      addresses: a.user
        ? await t.q("SELECT * FROM customer_addresses WHERE user_id=$1", [
            a.user.id,
          ])
        : [],
    };
  if (page === "order") return { order: await orderDetail(t, a, slug || "") };
  if (page === "account") return accountRead(t, a);
  if (page === "guides")
    return { rows: await t.q("SELECT * FROM pages WHERE slug LIKE 'guide-%'") };
  if (page === "brands" || page === "categories")
    return {
      rows: await t.q(
        "SELECT * FROM " +
          page +
          " WHERE active ORDER BY " +
          (page === "categories" ? "display_order," : "") +
          "name",
      ),
    };
  if (["super-admin", "admin", "employee"].includes(page))
    return adminRead(t, a, slug || "overview", f);
  if (
    [
      "login",
      "register",
      "forgot-password",
      "reset-password",
      "track",
    ].includes(page)
  )
    return {};
  const article = await t.one("SELECT * FROM pages WHERE slug=$1", [page]);
  requireThat(article, "Page not found.", 404);
  return { article };
}
