# Watch Zone

A localhost watch shop for Bangladesh. Browse six original demo watches, place a cash-on-delivery order, and follow it from checkout through fulfilment, collection, return and refund. The storefront uses BDT and Dhaka time.

## Open the project

On this installation open **http://localhost:3000**. To restart the app, double-click **Start Watch Zone.cmd** inside the project folder. Leave the server window open while presenting. The launcher uses the compiled build when present and starts the development server otherwise. Run one local server per data directory.

On a new computer, install Node.js 24 LTS and pnpm 11, extract the source ZIP, then run these commands in its watch-zone folder.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

The first request creates a PostgreSQL database in `data/postgres/`. This uses the Node filesystem version of PGlite. Docker, a cloud account, a payment card and merchant credentials are optional for local demonstration. For a compiled local build, stop the development server, then run `pnpm build` and `pnpm start`. The service binds to 127.0.0.1.

## Present the project

Open the accompanying **WATCH-ZONE-Presentation.html** in a browser. Use the arrow keys to move between slides and **F** for full screen. It contains its own images and works offline.

1. Open the home page and select **Meridian Automatic**. Add one to the shopping bag.
2. Select Dhaka, apply **WELCOME10**, and continue to checkout. This demo coupon deducts 10% up to ৳1,500 on merchandise subtotals of ৳1,000 or more.
3. Place a cash-on-delivery order using a demonstration delivery address and Bangladesh-format mobile number. Copy the order number for guest tracking.
4. Sign in as the owner and open **Orders**. Confirm the order and assign it to the demo employee. The employee can process and ship assigned orders. Use separate browser profiles or private windows to present two roles side by side.
5. The employee can mark an order delivered. Record receipt of the cash in **Payments & returns**. The reports distinguish money collected, outstanding balances and refunds.
6. A signed-in customer with a delivered purchase can leave a review or request a return. Staff can approve it, confirm stock receipt, and record the refund after the money has actually been returned.

## Accounts and sample data

The local database generates **unique passwords** on its first run. Open **data/LOCAL-ACCOUNTS.txt** on your machine. Use the shared sign-in page at **/login**. Owners land at **/super-admin**, managers at **/admin**, employees at **/employee**, and customers at **/account**. Staff accounts and invitation links are private. The source archive excludes local credentials, cookies, order records, dependencies and build output.

Seed data includes six fictional watch models, three fictional brands, inventory, four role accounts and three clearly labelled sample orders. Product photos are original AI-generated illustrations. All prices, sample addresses, policies and delivery fees are development fixtures. Customer reviews are written by purchasers after delivery. Contact and newsletter forms save submissions in the database. Staff invitations produce a private link the owner gives to its recipient.

## Application map

In **Orders**, open an order and enter the rider's name and Bangladesh mobile number under **Delivery person**. An owner or admin with assignment permission can save, replace or remove the rider without creating a staff account. The rider's contact details are visible to staff with access to that order. **Internal staff assignment** separately controls who handles the order in the dashboard.

Checkout automatically applies the highest qualifying spending tier to the merchandise subtotal at current selling prices. The initial thresholds are ৳10,000 for 5%, ৳25,000 for 10%, and ৳50,000 for 15%. Savings are rounded down to whole taka. A merchandise coupon competes with the automatic saving, with the larger discount applied. A free-shipping coupon can accompany the spending discount. Staff can edit or disable the schedule under **Coupons → Automatic spending discounts**. Each order keeps the rate and savings applied at checkout.

### Buying and fulfilment tools

- **Fit Studio** at `/fit-studio` compares two case widths, shares the selected pair and prints simplified case outlines in millimetres. Choose **Actual size** and check the 50 mm line with a ruler. The catalogue supplies case width. Strap, crown and lugs extend beyond the printed case.
- **Measurement Desk** lets shoppers request missing lug-to-lug length or case thickness. Staff with product permissions publish a measured value at `/super-admin/measurement-desk`. Requests are counted once per shopper identity for each missing measurement.
- **Gift Vote** at `/gift-vote` creates an unlisted link for two to four watches. Recipients choose without seeing prices. The creator can return to the same browser or signed-in account for results. A recipient can change their vote.
- **Wishlist changes** at `/wishlist` compares each saved watch's original price and stock with the current catalogue. Older saves start at the first snapshot taken when the feature is installed.
- **Order follow-ups** at `/super-admin/follow-ups` prioritises failed deliveries, delivered COD orders awaiting cash collection and orders pending at least 24 hours. Visibility follows staff permissions and assignments. Customers see a next step on their order's tracking page.

| Area | Working features |
| --- | --- |
| Storefront | Responsive home, editable sections, brand and collection directories, English/Bangla product content, guides and help pages. |
| Catalogue | SQL search, brand, category, price, movement, strap, dial, case, water resistance, gender, stock and sale filters, sorting, pagination, gallery, zoom, SKU-linked variants and wishlist. |
| Shopping | Guest and account bags, cart merge at sign-in, district shipping, server-side coupon rules, retry-safe checkout, stock deduction and item price snapshots. |
| Customer | Registration, sign-in, recovery, saved addresses, profile, order history, tracking, printable invoices, reviews, returns and in-app notifications. |
| Operations | Products, multiple photos, variants, bulk CSV import, archive, bulk stock adjustments, movement history, shipping zones, order assignment, courier references, tasks, payments, promotions and content. |
| Owner | Private staff invitations, role-specific permissions, suspension/reactivation, customer notes, audit history and reports. |
| Finance | COD collection, recorded refunds, receipt event history and CSV exports for sales periods, products, stock, customers, staff, cancellations, refunds and merchandise margin. |

Merchandise margin uses line-item cost snapshots, excludes delivery and overhead, and is labelled before refunds and expenses. Dashboard order cohorts use the order date. Period receipt reports use individual collection and refund event dates. A return covers the whole order and restocks it once when received. The finance screen records an externally completed refund.

Staff with `payments.manage` can update cash-on-delivery payments on an order or under **Payments & returns → Update payment**. Select **Received** after collecting the full amount, **On hold** to pause collection, **Failed** for an unsuccessful attempt, or **Cancelled** to stop collection. **Pending** reopens collection on an active order. Cancelling a payment leaves the order open. If an order is cancelled after payment, record the actual refund from **Payments & returns**. Online receipts are confirmed by the payment provider.

## Architecture and verification

Next.js App Router, React and strict TypeScript provide server-rendered pages. React Hook Form, Zod, Lucide and a shadcn-style Button support forms and navigation. PostgreSQL is authoritative for inventory, customer identity, order contents and totals. Local sessions use salted scrypt password hashes, opaque session tokens with hashed server-side copies, HTTP-only cookies and server-side checks for current access. Local recovery keys are displayed once on registration.

- **app/** contains the public entry points, command endpoint, report exports, uploaded-image responses and payment callback routes.
- **components/** contains the storefront, checkout, customer account and role-specific management UI.
- **lib/** separates database transactions, authentication, permissions, catalogue queries, fulfilment, reporting and the optional payment adapter.
- **db/** defines the private **wz** schema, constraints, indexes, RLS reader role, payment ledger and catalogue extensions. Schema setup runs on the first database connection of each process.
- **content/** contains bilingual seed records and the 64-district list. Administrators edit the live records through the dashboard.
- **scripts/** contains the local launcher, owner bootstrap and optional demo order seed.
- **tests/** exercises the workflows against a fresh, isolated database for each test run.

Order placement takes a cart-level lock and row locks for stock and coupons, snapshots prices, writes payment/order history, deducts inventory and clears the bag in one transaction. The unique checkout key supports retries. Server-side role and ownership checks guard mutations. Tables use a private schema with RLS enabled. Scoped order reads also switch to a NOLOGIN read role with ownership and assignment policies. The schema owner performs transactional mutations behind the authorized server endpoints. Keep the private schema outside the Supabase Data API exposed schemas.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

For end-to-end browser checks, build first and run **pnpm test:browser**. Windows uses installed Microsoft Edge. On another platform install Chromium with **pnpm exec playwright install chromium**. The browser test starts an isolated local server and temporary demo database.

## Hosted configuration

Copy **.env.example** to **.env.local** for local testing of external services. Keep all secrets server-side. The localhost installation uses local authentication and database media storage. A remote Supabase PostgreSQL connection and Supabase Auth are supported separately. Supply the server with **DATABASE_URL**, **SUPABASE_URL**, **SUPABASE_PUBLISHABLE_KEY** and an HTTPS **WATCH_ZONE_PUBLIC_ORIGIN**. Use a database account authorized to create the private schema and its restricted reader role. Use a TLS-verified connection. Leave **WATCH_ZONE_DEMO=0** for a merchant database.

For an empty local store, use a new **WATCH_ZONE_DATA** directory and set **WATCH_ZONE_DEMO=0** before its first start. With the app stopped, create the first owner using:

```sh
node --env-file-if-exists=.env.local scripts/owner.ts owner@example.com "Store Owner"
```

This bootstrap refuses to create a second owner. For Supabase Auth it additionally requires the server-only **SUPABASE_SERVICE_ROLE_KEY** for the one-time command. Public registration creates customers. Set the Auth site URL and allowed recovery redirect to your public origin and **/reset-password**. Configure email delivery and verify registration and recovery emails in the merchant environment.

For a hosted Node/Vercel deployment, install using the lockfile, set the environment variables above, use **pnpm build**, and configure a persistent PostgreSQL service. External PGlite files are local-only. By default media is stored in private database records and served by the image route. To use Supabase Storage, create a private bucket, set **SUPABASE_STORAGE_BUCKET** and the server-only **SUPABASE_SERVICE_ROLE_KEY**, and verify a staff image upload. The server decodes uploaded images, strips metadata, converts them to WebP and serves them through the same public image route. Confirm recovery, checkout, refunds, email delivery and callback URLs against your own deployment before opening it to buyers.

### Online payments and courier services

The store enables the SSLCOMMERZ hosted checkout only when the store ID, password, explicit sandbox/live mode and public HTTPS origin are all configured. Configure the IPN listener at **/api/payments/ipn** and browser callbacks at **/api/payments/return**. A callback triggers server-to-server verification of the validation ID, order number, status, currency, amount and risk level. Repeated verified callbacks are idempotent. Unpaid online orders cannot proceed to fulfilment. Failed or abandoned checkouts can be reviewed and cancelled to release stock. A payment received after cancellation requires merchant reconciliation.

Available wallet channels depend on the merchant's hosted payment configuration. Direct bKash, Nagad and Rocket merchant APIs, shipping-carrier API dispatch and outbound order email/SMS are outside this local implementation. Courier assignment and tracking-reference entry work manually. Replace sample catalogue assets, rates and policy text with owner-approved materials. Live payment transfers, cloud deployment and real courier dispatch have not been exercised.

Reference documentation: [Supabase PostgreSQL connections](https://supabase.com/docs/guides/database/connecting-to-postgres), [PGlite local filesystems](https://pglite.dev/docs/filesystems), [SSLCOMMERZ integration and verification](https://developer.sslcommerz.com/doc/v4/index.html).
