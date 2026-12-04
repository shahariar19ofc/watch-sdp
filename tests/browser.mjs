import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import net from "node:net";
import { chromium } from "playwright";
import { checkWatchTools } from "./watch-tools-browser.mjs";
const folder = await mkdtemp(path.join(tmpdir(), "watch-zone-browser-"));
const probe = net.createServer();
await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
const port = probe.address().port;
await new Promise((resolve) => probe.close(resolve));
const origin = "http://127.0.0.1:" + port;
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "-H",
    "127.0.0.1",
    "-p",
    String(port),
  ],
  {
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      WATCH_ZONE_DATA: folder,
      WATCH_ZONE_DEMO: "1",
      DATABASE_URL: "",
      SUPABASE_URL: "",
      SUPABASE_PUBLISHABLE_KEY: "",
      SSLCOMMERZ_STORE_ID: "",
      SUPABASE_STORAGE_BUCKET: "",
      WATCH_ZONE_PUBLIC_ORIGIN: origin,
    },
  },
);
let log = "";
for (const pipe of [server.stdout, server.stderr])
  pipe.on("data", (x) => (log += x.toString()));
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const response = await fetch(origin);
      const html = await response.text();
      if (
        response.ok &&
        html.includes("The Watch Edit") &&
        html.includes("CURATED SELECTION")
      ) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  assert.ok(ready, "The isolated Next server did not start.");
  const credentials = await readFile(
    path.join(folder, "LOCAL-ACCOUNTS.txt"),
    "utf8",
  );
  browser = await chromium.launch(
    process.platform === "win32"
      ? { channel: "msedge", headless: true }
      : { headless: true },
  );
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(origin);
  await page
    .getByRole("heading", { name: "The Meridian Collection." })
    .waitFor();
  await page.getByRole("link", { name: "Explore the collection" }).click();
  await page.waitForURL("**/shop");
  await page.getByRole("textbox", { name: "Search watches" }).fill("Meridian");
  await page
    .locator(".catalog-bar")
    .getByRole("button", { name: "Search", exact: true })
    .click();
  await page.getByText("1 watch", { exact: true }).waitFor();
  await page
    .getByRole("heading", { name: "Meridian Automatic" })
    .getByRole("link")
    .click();
  await page.getByRole("button", { name: "Save to wishlist" }).click();
  await page.getByText("Saved to wishlist.", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Add to bag" }).click();
  await page.getByText("Shopping bag updated.", { exact: true }).waitFor();
  await page.getByRole("link", { name: /Shopping bag, 1 items/ }).click();
  await page.getByText("Spending discount (5%)", { exact: true }).waitFor();
  await page.locator(".bag-row .stepper button").last().click();
  await page.getByText("Spending discount (10%)", { exact: true }).waitFor();
  await page.locator(".grand").getByText("৳30,420").waitFor();
  await page.locator(".bag-row .stepper button").first().click();
  await page.getByText("Spending discount (5%)", { exact: true }).waitFor();
  await page.getByRole("textbox", { name: "Coupon code" }).fill("WELCOME10");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await page.locator(".grand").getByText("৳15,400").waitFor();
  await page.getByRole("button", { name: "Checkout", exact: true }).click();
  await page.getByRole("textbox", { name: "Full name" }).fill("Browser demo");
  await page.getByRole("textbox", { name: "Phone number" }).fill("01700000009");
  await page.getByLabel("City or area").fill("Test area");
  await page
    .getByRole("textbox", { name: "Address", exact: true })
    .fill("Presentation test address");
  await page.getByRole("button", { name: "Place order" }).click();
  await page.waitForURL("**/order/WZ-*");
  const number = await page.locator("h1").innerText();
  assert.match(number, /^WZ-[A-Z0-9]+$/);
  await page.getByText("COD · Pending").waitFor();
  const visitor = await browser.newPage();
  await visitor.goto(origin + "/track");
  await visitor.getByRole("textbox", { name: "Order number" }).fill(number);
  await visitor
    .getByRole("textbox", { name: "Phone number" })
    .fill("01700000009");
  await visitor
    .getByRole("button", { name: "Track order", exact: true })
    .click();
  await visitor.getByRole("heading", { name: number }).waitFor();
  await visitor.goto(origin + "/register");
  await visitor.getByLabel("Full name").fill("Presentation shopper");
  await visitor
    .getByLabel("Email", { exact: true })
    .fill("presentation@example.test");
  await visitor
    .getByLabel("Password", { exact: true })
    .fill("Demo-registration-123");
  await visitor.getByRole("button", { name: "Create account" }).click();
  await visitor.waitForURL("**/account");
  await visitor
    .getByRole("heading", { name: "Presentation shopper" })
    .waitFor();
  for (const role of ["super-admin", "admin", "employee"]) {
    const staff = await browser.newPage();
    staff.on("pageerror", (e) => errors.push(e.message));
    const [_, email, password] = credentials
      .split("\n")
      .find((l) => l.startsWith(role + "  |"))
      .split("  |  ");
    await staff.goto(origin + "/login");
    await staff.getByLabel("Email", { exact: true }).fill(email);
    await staff.getByLabel("Password", { exact: true }).fill(password);
    await staff.getByRole("button", { name: "Sign in", exact: true }).click();
    await staff.waitForURL("**/" + role);
    await staff
      .getByRole("heading", { name: "Overview", exact: true })
      .waitFor();
    if (role === "super-admin" || role === "admin") {
      await staff.goto(origin + "/" + role + "/orders?status=Pending");
      const orderRow = staff.getByRole("row").filter({hasText:number});
      await orderRow.getByRole("link",{name:"Open order"}).click();
      const rider = staff.getByRole("region",{name:"Delivery assignment"});
      await rider.getByLabel("Delivery person’s name").fill("Test delivery rider");
      await rider.getByLabel("Delivery mobile number").fill("01700000002");
      await rider.getByRole("button",{name:"Save delivery assignment"}).click();
      await rider.getByRole("link",{name:"01700000002"}).waitFor();
      await staff.reload();
      assert.equal(await rider.getByLabel("Delivery person’s name").inputValue(),"Test delivery rider");
      await staff.goto(origin + "/" + role + "/orders?status=Pending");
      await orderRow.getByRole("cell",{name:"Test delivery rider",exact:true}).waitFor();
      await orderRow.getByRole("link",{name:"Open order"}).click();
      await rider.getByRole("button",{name:"Remove delivery person"}).click();
      await rider.getByRole("link",{name:"01700000002"}).waitFor({state:"detached"});
      const payment = staff.getByRole("region", { name: "Payment management" });
      const next = role === "super-admin" ? "On hold" : "Paid";
      const label = next === "Paid" ? "Received" : next;
      await payment.getByRole("combobox", { name: "Payment status", exact: true }).selectOption(next);
      await payment.getByRole("button", { name: "Save payment status" }).click();
      await staff.getByText("COD · " + label, { exact: true }).waitFor();
      await payment.getByRole("link", { name: "View payment and returns" }).click();
      const paymentRow = staff.getByRole("row").filter({ hasText: number });
      await paymentRow.getByRole("cell", { name: label, exact: true }).waitFor();
      if (role === "super-admin") {
        await paymentRow.getByText("Update payment", { exact: true }).click();
        await paymentRow.getByRole("combobox", { name: "Payment status", exact: true }).selectOption("Cancelled");
        await paymentRow.getByRole("button", { name: "Save payment status" }).click();
        await paymentRow.getByRole("cell", { name: "Cancelled", exact: true }).waitFor();
        await paymentRow.getByRole("combobox", { name: "Payment status", exact: true }).selectOption("Pending");
        await paymentRow.getByRole("button", { name: "Save payment status" }).click();
        await paymentRow.getByRole("cell", { name: "Pending", exact: true }).waitFor();
      } else {
        await page.goto(origin + "/order/" + number);
        await page.getByText("COD · Received", { exact: true }).waitFor();
      }
    }
    if (role === "super-admin") {
      for (const [tab, heading] of [
        ["products", "Products"],
        ["inventory", "Inventory"],
        ["team", "Staff access"],
        ["payments", "Payments & returns"],
        ["content", "Pages & subscribers"],
        ["tasks", "Tasks"],
        ["settings", "Store settings"],
      ]) {
        await staff.goto(origin + "/" + role + "/" + tab);
        await staff
          .getByRole("heading", { name: heading, exact: true })
          .first()
          .waitFor();
      }
      const report = await staff.request.get(
        origin + "/api/report?type=Orders",
      );
      assert.equal(report.status(), 200);
      assert.ok((await report.text()).includes(number));
    }
    if (role === "employee") {
      await staff.goto(origin + "/super-admin");
      await staff.waitForURL("**/employee");
      const denied = await staff.request.get(
        origin + "/api/report?type=Payments",
      );
      assert.equal(denied.status(), 403);
    }
    await staff.close();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page
    .locator(".mobile-nav")
    .getByRole("link", { name: "Shop watches" })
    .click();
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Brand", exact: true })
    .selectOption("Aster Vale");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await page.getByText("3 watches", { exact: true }).waitFor();
  await page.getByRole("button", { name: "বাংলা" }).click();
  await page.getByRole("heading", { name: "সব ঘড়ি" }).waitFor();
  assert.deepEqual(errors, []);
  await checkWatchTools(browser, origin, credentials);
  console.log(
    "Browser checks passed: search, wishlist, bag, coupon, checkout, guest tracking, registration, all three staff dashboards, CSV download, mobile filters and Bangla.",
  );
} catch (e) {
  console.error(log.slice(-2000));
  throw e;
} finally {
  await browser?.close();
  server.kill();
}
