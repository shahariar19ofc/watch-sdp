import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import { hashPassword, token, grants, type Row } from "./security.ts";
export type Query = (sql: string, args?: unknown[]) => Promise<Row[]>;
export type Tx = {
  q: Query;
  one: (sql: string, args?: unknown[]) => Promise<Row | undefined>;
};
type Database = { tx: <T>(work: (db: Tx) => Promise<T>) => Promise<T> };
const globalDb = globalThis as typeof globalThis & {
  watchZoneDb?: Promise<Database>;
};
const context = (q: Query): Tx => ({
  q,
  one: async (sql, args) => (await q(sql, args))[0],
});
export const dataDir = () =>
  path.resolve(process.env.WATCH_ZONE_DATA || "data");
async function connect(): Promise<Database> {
  const remote = process.env.DATABASE_URL;
  if (process.env.VERCEL && !remote)
    throw new Error("Set DATABASE_URL for a persistent hosted database.");
  const root = dataDir();
  let db: Database;
  let runSchema: (sql: string) => Promise<unknown>;
  if (remote) {
    const pool = new Pool({ connectionString: remote, max: 5 });
    runSchema = async (sql) => {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        // Vercel can start several instances against the same database at once.
        await c.query("SELECT pg_advisory_xact_lock(9246817)");
        const digest = createHash("sha256").update(sql).digest("hex");
        const { rows: tables } = await c.query(
          "SELECT to_regclass('wz.schema_release') IS NOT NULL AS present",
        );
        const installed = tables[0].present && (await c.query(
          "SELECT 1 FROM wz.schema_release WHERE digest = $1", [digest],
        )).rowCount;
        if (!installed) {
          await c.query(sql);
          await c.query("CREATE TABLE IF NOT EXISTS wz.schema_release (digest text PRIMARY KEY)");
          await c.query("DELETE FROM wz.schema_release");
          await c.query("INSERT INTO wz.schema_release (digest) VALUES ($1)", [digest]);
        }
        await c.query("COMMIT");
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
    };
    db = {
      tx: async (work) => {
        const c = await pool.connect();
        try {
          await c.query("BEGIN");
          await c.query("SET LOCAL search_path TO wz,public");
          const v = await work(
            context(async (s, a) => (await c.query(s, a)).rows),
          );
          await c.query("COMMIT");
          return v;
        } catch (e) {
          await c.query("ROLLBACK");
          throw e;
        } finally {
          c.release();
        }
      },
    };
  } else {
    await fs.mkdir(root, { recursive: true });
    const instance = new PGlite(path.join(root, "postgres"));
    await instance.waitReady;
    runSchema = (sql) => instance.exec(sql);
    db = {
      tx: (work) =>
        instance.transaction(async (t) => {
          await t.exec("SET LOCAL search_path TO wz,public");
          return work(context(async (s, a) => (await t.query<Row>(s, a)).rows));
        }),
    };
  }
  const schema = await fs.readFile("db/schema.sql", "utf8");
  await runSchema(
    schema +
      "\n" +
      (await fs.readFile("db/reader.sql", "utf8")) +
      "\n" +
      (await fs.readFile("db/events.sql", "utf8")) +
      "\n" +
      (await fs.readFile("db/catalogue.sql", "utf8")),
  );
  await db.tx(async (t) => {
    await t.q("SELECT pg_advisory_xact_lock(9246817)");
    if (await t.one("SELECT key FROM settings WHERE key='initialized'")) return;
    const demo =
      process.env.WATCH_ZONE_DEMO === "1" ||
      (!remote && process.env.WATCH_ZONE_DEMO !== "0");
    const settings: Record<string, string> = {
      initialized: "1",
      demo: String(demo),
      announcement: "Cash on delivery across Bangladesh",
      hero_title: "The Meridian Collection",
      hero_copy:
        "Sculpted steel. A deep green dial. Discover the watches in our signature collection.",
      hero_image: "/images/hero.webp",
      hero_link: "/shop",
      hero_label: "Explore the collection",
      hero_visible: "true",
      featured_visible: "true",
      newsletter_visible: "true",
      maintenance: "false",
      instagram: "",
    };
    for (const [k, v] of Object.entries(settings))
      await t.q("INSERT INTO settings VALUES($1,$2)", [k, v]);
    for (const p of JSON.parse(await fs.readFile("content/pages.json", "utf8")))
      await t.q("INSERT INTO pages VALUES($1,$2,$3,$4,$5)", [
        p.slug,
        p.title,
        p.body,
        p.titleBn || "",
        p.bodyBn || "",
      ]);
    for (const [zone, fee, threshold, estimate] of [
      ["Dhaka", demo ? 60 : 0, demo ? 15000 : 0, "2–3 working days"],
      ["Outside Dhaka", demo ? 120 : 0, demo ? 15000 : 0, "3–5 working days"],
    ])
      await t.q("INSERT INTO shipping_zones VALUES($1,$2,$3,$4)", [
        zone,
        fee,
        threshold,
        demo ? estimate : "Confirm with the store",
      ]);
    if (demo) {
      const catalog = JSON.parse(
        await fs.readFile("content/catalog.json", "utf8"),
      );
      for (const p of catalog) {
        const brand = await t.one(
          "INSERT INTO brands(name) VALUES($1) ON CONFLICT(name) DO UPDATE SET name=excluded.name RETURNING id",
          [p.brand],
        );
        const category = await t.one(
          "INSERT INTO categories(name) VALUES($1) ON CONFLICT(name) DO UPDATE SET name=excluded.name RETURNING id",
          [p.category],
        );
        const item = await t.one(
          "INSERT INTO products(slug,name,name_bn,brand_id,category_id,description,description_bn,price,sale,cost,stock,sku,images,featured,specs) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id",
          [
            p.slug,
            p.name,
            p.nameBn,
            brand!.id,
            category!.id,
            p.description,
            p.descriptionBn,
            p.price,
            p.sale,
            p.cost,
            p.stock,
            p.sku,
            [p.image],
            p.featured,
            JSON.stringify(p.specs),
          ],
        );
        await t.q(
          "INSERT INTO inventory_movements(product_id,delta,reason) VALUES($1,$2,$3)",
          [item!.id, p.stock, "Opening demo inventory"],
        );
      }
      await t.q(
        "INSERT INTO coupons(code,kind,amount,minimum,maximum) VALUES('WELCOME10','percent',10,1000,1500)",
      );
      if (!remote) {
        const credentials: string[] = [
          "WATCH ZONE • local demonstration accounts",
          "These passwords are unique to this installation. Keep this file private.",
          "",
        ];
        for (const [role, name, login, permissions] of [
          ["super-admin", "Store Owner", "owner", []],
          [
            "admin",
            "Store Manager",
            "manager",
            grants.filter((p) => p !== "settings.manage"),
          ],
          [
            "employee",
            "Fulfilment Team",
            "employee",
            ["orders.view", "orders.process", "orders.ship", "orders.deliver"],
          ],
          ["customer", "Demo Shopper", "shopper", []],
        ] as const) {
          const pass = token().slice(0, 20);
          const address = login + "@watchzone.test";
          await t.q(
            "INSERT INTO profiles(name,email,role,permissions,password_hash) VALUES($1,$2,$3,$4,$5)",
            [name, address, role, [...permissions], await hashPassword(pass)],
          );
          credentials.push(role + "  |  " + address + "  |  " + pass);
        }
        await fs.writeFile(
          path.join(root, "LOCAL-ACCOUNTS.txt"),
          credentials.join("\n"),
          { mode: 0o600 },
        );
      }
    }
  });
  if (!remote) {
    const { seedOrders } = await import("../scripts/seed-orders.ts");
    await db.tx(seedOrders);
  }
  return db;
}
export async function database() {
  if (!globalDb.watchZoneDb)
    globalDb.watchZoneDb = connect().catch((e) => {
      delete globalDb.watchZoneDb;
      throw e;
    });
  return globalDb.watchZoneDb;
}
export async function transaction<T>(work: (t: Tx) => Promise<T>) {
  return (await database()).tx(work);
}
