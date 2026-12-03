# HangBong — Full-Scope Scalable Architecture & 5-Phase MVP Roadmap (v2)

**Target Scope:** High-scale buy-and-sell Telegram commerce platform with **ABA PayWay as the sole online payment gateway** (plus Cash on Delivery and Store Wallet; no third-party courier APIs or external social media integrations).  
**Monorepo Layers:** `packages/db`, `packages/contracts`, `apps/api`, `apps/worker`, `apps/web`, `packages/ui`.  
**Pre-Launch Status:** No live clients yet — optimized for clean greenfield data modeling, horizontal scalability, and strict financial/inventory correctness from Day 1.

---

## 1. Locked Architectural Decisions

1. **Clean Cutover to ABA PayWay (Sole Payment Gateway):**
   - Replace legacy Bakong KHQR polling (`packages/db/src/bakong.ts`, `apps/worker/src/khqr-poller.ts`, `payment_config_json` Bakong-only modes) with **ABA PayWay** supporting **ABA KHQR**, **ABA PAY app deeplink**, and **Cards**, alongside **COD** and **Store Wallet**.
   - Ship an isolated `PayWayClient` interface with a live HTTP adapter and a deterministic **local sandbox/mock adapter** for local dev, automated tests, and CI without live ABA credentials.
2. **Multi-Branch `organizations` Root in Phase 1:**
   - Introduce `organizations` and `organization_members` in **Phase 1** with `stores.organization_id` (1:1 default org created automatically on first store / onboarding, 1:N for multi-branch merchants).
   - Eliminates a painful multi-tenant rewrite in Phase 5 when adding inter-branch stock transfers, consolidated reporting, and org-level SaaS subscriptions.
3. **Reuse & Evolve Existing Foundations (Zero Duplication):**
   - Evolve existing `payment_transactions` (`packages/db/src/schema.ts`), `payment_requests`, and `/pay/[token]` (`apps/web/app/pay/[token]/page.tsx`) directly for ABA PayWay.
   - Evolve `product_variants` (already has `low_stock_threshold`) and unify `stock_adjustment_logs` into an append-only `stock_movements` ledger with `unit_cost_minor`.
   - Reuse existing `stores.deleted_at` + partial unique slug index (`0011_store_soft_delete.sql`), Telegram inbox handover + slash commands (`0010_inbox_handover_expiry.sql`), bilingual `quick_replies`, `outbox_events`, `ws-hub.ts`, and NarakUI/shadcn primitives (`packages/ui`).
   - Keep all Drizzle migrations strictly additive starting at **`0012`** (never modifying applied `0000`–`0011` per `AGENTS.md`).

---

## 2. High-Scale Architecture & Cross-Cutting Foundations

### 2.1 Multi-Tenant Data & Ledger Discipline
- **Tenant-leading indexes everywhere:** Every store-owned index leads with `(store_id, ...)`; every org-owned index leads with `(organization_id, ...)`.
- **Keyset cursor pagination:** All high-volume endpoints (`orders`, `payment_transactions`, `stock_movements`, `customers`, `loyalty_ledger`, `broadcast_deliveries`, `audit_logs`) use `(created_at DESC, id DESC)` or monotonic `seq DESC` keyset cursors — never `OFFSET` pagination on unbounded tables.
- **Append-only ledgers:** Financial (`payment_transactions`, `wallet_transactions`), stock (`stock_movements`), loyalty (`loyalty_ledger`), and order edits (`order_revisions`) are append-only. Never overwrite historical rows.
- **Exact money & FX snapshots:**
  - All monetary values remain `BIGINT` minor units (USD cents or KHR riels — never floats).
  - Every `order`, `payment_transaction`, and `payment_request` snapshots `exchange_rate_usd_to_khr` (integer KHR per 1 USD, e.g. `4100`) at creation/settlement time. Updating a store's exchange rate never alters historical totals, reconciliation, or profit reports.
  - Every `order_items` row snapshots `unit_cost_minor` from `product_variants.cost_minor` at sale time so historical COGS & gross margin reports stay accurate after restock cost changes.

### 2.2 Concurrency, Idempotency & Multi-Replica Safety
- **Settlement & stock locking:** Payment callbacks, manual status checks, refunds, POS checkouts, pre-fulfillment order edits, and inter-branch stock transfers acquire row locks (`SELECT ... FOR UPDATE` in deterministic UUID order to prevent deadlocks) inside a single PostgreSQL transaction.
- **Idempotency keys:**
  - `payment_transactions`: `UNIQUE (provider, tran_id) WHERE tran_id IS NOT NULL` guarantees duplicate ABA PayWay callbacks are safe no-ops.
  - Write APIs (`checkout`, `refund`, `pos/checkout`, `transfers`, `broadcasts`) require `Idempotency-Key` via `apps/api/src/middleware/idempotency.ts`.
- **Multi-replica cache invalidation:**
  - Extend Redis pub/sub invalidation beyond RBAC (`ws:store:{storeId}:rbac`) to add `cache:store:{storeId}:invalidate` and `cache:org:{orgId}:invalidate` so `storeByIdCache`, `storeBySlugCache`, payment configs, and delivery zones stay coherent across horizontally scaled API pods.
- **PgBouncer / connection pool hygiene:** Keep `packages/db/src/client.ts` compatible with transaction-pooled connections (no session-level temp tables or cross-transaction advisory locks); allow read-replica URL separation (`DATABASE_READ_URL`, optional fallback to `DATABASE_URL`) for heavy Phase 4/5 analytics and exports.

### 2.3 BullMQ Queue Isolation & Per-Bot Rate Limiting (`apps/worker`)
Replace shared outbound queuing with isolated priority queues so bulk marketing never starves checkout, payments, or live inbox chat:

| Queue | Purpose | Concurrency / Rate Limit |
|---|---|---|
| `telegram-transactional` | Checkout confirmations, KHQR cards, inbox replies, OTP/alerts | High priority; per-bot-token limiter (~25 msg/s) |
| `telegram-broadcast` | Segmented marketing campaigns & back-in-stock alerts | Low priority; strict per-bot-token limiter (~20–25 msg/s) + pause/cancel support |
| `payway-reconcile` | Pending PayWay status fallback checks, expiry sweeps, daily `settlement_logs` aggregation | Concurrency 2; exponential backoff |
| `reservation-expiry` | Stock reservation expiry + tiered inbox message pruning + operational prune | Concurrency 1 |
| `stock-alerts` | Low-stock & back-in-stock notifications | Deduped per `(store_id, variant_id, day)` |
| `outbox-relay` | Reliable dispatch from `outbox_events` to BullMQ / WebSockets | Batched polling with `FOR UPDATE SKIP LOCKED` |

### 2.4 Streaming I/O & Object Storage Lifecycle
- **Streaming exports & imports:** Finance CSV/XLSX exports and Catalog CSV/XLSX imports stream row-by-row via cursor batches (`500` rows/chunk) so 1GB API containers never OOM on large stores. Large async exports (>10k rows) can optionally write to `private/exports/{storeId}/{uuid}.csv` with 24h R2 expiry.
- **R2 Prefix Lifecycle:**
  - `public/catalog/{storeId}/*` — permanent public media
  - `private/inbox/{storeId}/*` — 30–90d lifecycle expiry
  - `private/exports/{storeId}/*` — 24h lifecycle expiry
  - `stores/{storeId}/slips/*` — retained for legacy audit records

### 2.5 Security & Forward-Compatible RBAC (`packages/contracts/src/rbac.ts`)
- **Encryption at rest:** All ABA PayWay secrets (`apiKeyEncrypted`, `rsaPublicKeyEncrypted`, `webhookSecretEncrypted`) use existing AES-256-GCM helpers (`encryptSecret` / `decryptSecret` in `packages/db/src/crypto.ts`). Never return raw secrets in any API response or log.
- **Webhook verification:** Verify ABA PayWay HMAC-SHA512 / RSA callback signatures using `crypto.timingSafeEqual` against the target store's decrypted key before mutating any state.
- **Granular Permission Vocabulary (ready for Phase 5 `store_roles`):**
  - Existing: `analytics:view`, `orders:view`, `orders:view_all`, `orders:verify_payment`, `payment:verify`, `orders:fulfill`, `orders:cancel`, `inbox:view`, `inbox:reply`, `catalog:view`, `catalog:edit`, `inventory:adjust`, `builder:edit`, `team:view`, `team:invite_all`, `team:invite_below_manager`, `settings:bot`, `settings:payment`, `settings:billing`.
  - Add progressively: `finance:view`, `finance:refund`, `finance:export`, `orders:edit`, `pos:use`, `promotions:manage`, `customers:manage`, `broadcasts:send`, `shifts:manage`, `transfers:manage`, `store:manage`.

---

## 3. Phased Delivery Roadmap

| Phase | Focus | Migrations | Key Merchant Unlock |
|---|---|---|---|
| **Phase 1** | Organizations Root, ABA PayWay Sole Gateway, Checkout Core & Delivery Zones | `0012`–`0013` | Live ABA PayWay (KHQR, ABA PAY, Cards), instant callbacks, `/pay/[token]`, deposits/refunds, COD, USD↔KHR FX rates, delivery zones, reconciliation & exports |
| **Phase 2** | Fulfillment, Order Editing, COGS Ledger & Counter POS | `0014`–`0015` | Pre-fulfillment order edits, thermal/A5 print templates, COGS & unified `stock_movements`, low-stock alerts, keyboard Counter POS |
| **Phase 3** | Catalog Scale, Pricing Engine, Modifiers, Promotions & Pre-Orders | `0016`–`0017` | Promo codes, flash sales, bundles, product modifiers, wholesale tiers, pre-orders, back-in-stock alerts, streaming CSV/XLSX import/export |
| **Phase 4** | Customer CRM, VIP & Loyalty, Segmented Broadcasts & Chat FAQ | `0018`–`0019` | CRM profiles/blacklist, loyalty points/redemption, rate-limited segmented Telegram broadcasts, bilingual FAQ automation |
| **Phase 5** | Multi-Branch Transfers, Governance, Shift Closeouts, Profit Analytics & SaaS Billing | `0020`–`0022` | `/dashboard/stores` hub (clone/safe-delete), inter-branch stock transfers, custom roles, cashier shift closeouts, internal notes, profit analytics, ABA PayWay SaaS subscriptions |

---

## 4. Detailed Phase Specifications

### Phase 1 — Organizations Root, ABA PayWay Sole Gateway & Checkout Core

#### 4.1.1 Database (`packages/db`) — Migrations `0012` & `0013`
- **`organizations`:** `id`, `name`, `slug` (partial unique `WHERE deleted_at IS NULL`), `owner_user_id`, `billing_email`, `plan` (`starter | pro | multi_branch`), `created_at`, `updated_at`, `deleted_at`.
- **`organization_members`:** `id`, `organization_id`, `user_id`, `role` (`org_owner | org_admin | org_member`), unique `(organization_id, user_id)`.
- **`stores` updates:** Add `organization_id` (FK → `organizations.id`, indexed, backfilled 1:1 for existing stores in migration `0012`), `deleted_by_user_id` (nullable FK → `users.id`).
- **`store_payment_configs`:** `store_id` (PK/FK → `stores.id`), `provider` (`aba_payway`), `environment` (`sandbox | production`), `merchant_id_encrypted`, `api_key_encrypted`, `rsa_public_key_encrypted`, `enabled_methods` (`text[]`: `khqr`, `abapay`, `cards`, `cod`, `wallet`), `usd_to_khr_rate` (`integer`, default `4100`, `CHECK > 0`), `allow_deposits` (`boolean`), `default_deposit_percent` (`integer`), `updated_at`.
- **`orders` updates:**
  - Extend `order_status` enum: add `partially_paid`, `refunded`, `partially_refunded`.
  - Extend `payment_method` enum: add `aba_payway`, `cod` (keep `wallet`; deprecate `khqr_direct`).
  - Add columns: `delivery_zone_id` (nullable FK → `delivery_zones.id`), `exchange_rate_khr` (`integer`), `paid_minor` (`bigint`, default `0`), `refunded_minor` (`bigint`, default `0`), `cod_status` (`text`: `unpaid | collected | failed`, nullable), `cod_collected_by_user_id`, `cod_collected_at`.
- **`payment_transactions` evolution:**
  - Add `provider` (`aba_payway | cod | wallet`), `tran_id` (`text`), `tx_type` (`full | deposit | balance | refund`), `parent_transaction_id` (nullable self-FK for refunds), `payment_option` (`abapay_khqr | abapay_deeplink | cards | cod | wallet`), `exchange_rate_khr` (`integer`), `callback_payload_json` (`jsonb`), `settled_at` (`timestamptz`), `checkout_url` (`text`), `abapay_deeplink` (`text`).
  - Add `UNIQUE (provider, tran_id) WHERE tran_id IS NOT NULL` and index `(store_id, settled_at DESC)`.
- **`settlement_logs`:** `id`, `store_id`, `settlement_date` (`date`), `currency`, `payment_method`, `gross_minor`, `refund_minor`, `net_minor`, `tx_count`, `generated_at`, unique `(store_id, settlement_date, currency, payment_method)`.
- **`delivery_zones`:** `id`, `store_id`, `name`, `name_km`, `fee_minor` (`bigint`), `free_shipping_threshold_minor` (`bigint`, nullable), `sort_order`, `active`, `created_at`, `updated_at`, index `(store_id, active, sort_order)`.

#### 4.1.2 Contracts (`packages/contracts`)
- New `packages/contracts/src/payway.ts`: Zod schemas for `storePaymentConfigSchema` (masked secret status DTO + write payload), `paywayCheckoutBodySchema`, `paywayCallbackSchema`, `orderRefundBodySchema`, `codStatusPatchSchema`, `deliveryZoneBodySchema`, `settlementQuerySchema`, and FX conversion pure helpers (`convertMinorWithRate`).
- RBAC updates in `packages/contracts/src/rbac.ts`: add `finance:view`, `finance:refund`, `finance:export` mapped to `owner`, `manager`, and (`finance:view` for `cashier`).

#### 4.1.3 Backend & Worker (`apps/api`, `apps/worker`)
- **ABA PayWay Client (`packages/db/src/payway.ts` or `apps/api/src/lib/payway-client.ts`):**
  - Pure HMAC-SHA512 request signing + callback signature verification (`timingSafeEqual`), Purchase API (`/api/payment-gateway/v1/payments/purchase`), Check Transaction API, and Refund API.
  - Local `sandbox` / `mock` mode enabled via store config or `PAYWAY_MOCK_MODE=true` for zero-friction local checkout/callback/refund testing.
- **Endpoints (`apps/api/src/modules/finance/` & `orders/` & `stores/`):**
  - `GET/PUT /api/v1/stores/:storeId/payment-config/payway` (`settings:payment`, never returns plaintext keys; returns `configured: true`, masked merchant ID suffix, enabled methods, `usdToKhrRate`).
  - `GET/POST/PATCH/DELETE /api/v1/stores/:storeId/delivery-zones` (`catalog:view` / `settings:payment`).
  - `POST /api/v1/stores/:storeId/payments/payway/checkout` (and public `/api/v1/pay/:token/payway/checkout` for hosted `/pay/[token]`) — creates `payment_transactions` row (`full | deposit | balance`), generates ABA PayWay KHQR string/QR + ABA PAY deeplink + hosted Card checkout payload.
  - `POST /api/v1/webhooks/aba-payway` (public, raw-body/field HMAC-SHA512 verified, rate-limited) — resolves store via `tran_id` → verifies signature with store's decrypted key → inside `SELECT ... FOR UPDATE` transaction updates `payment_transactions.status = 'succeeded'`, increments `orders.paid_minor`, transitions order to `paid` or `partially_paid`, commits stock reservations, emits `outbox_events` + WS events + Telegram receipt/alerts.
  - `POST /api/v1/stores/:storeId/orders/:orderId/refund` (`finance:refund` + `Idempotency-Key`) — validates refundable balance (`paid_minor - refunded_minor`), calls ABA PayWay Refund API, appends `tx_type = 'refund'` row, updates `orders.refunded_minor` and status (`refunded` / `partially_refunded`).
  - `PATCH /api/v1/stores/:storeId/orders/:orderId/cod-status` (`orders:verify_payment`) — transitions COD `unpaid` → `collected` or `failed`, writes `payment_transactions` (`provider = 'cod'`), updates `orders.paid_minor` and status.
  - `GET /api/v1/stores/:storeId/finance/reconciliation` (`finance:view`) — date-range daily breakdown from `settlement_logs` (with live today rollup) + dual-currency summary.
  - `GET /api/v1/stores/:storeId/finance/export?format=csv|xlsx&from=...&to=...` (`finance:export`) — streaming CSV/XLSX generator.
- **Worker (`apps/worker`):**
  - Replace `khqr-poller.ts` with `payway-reconcile.ts`: polls stale pending `aba_payway` transactions (>2m old without webhook) via PayWay Check Transaction API, expires abandoned transactions, and runs nightly `settlement_logs` rollup per store/currency/method.
  - Add Redis pub/sub store cache invalidation (`cache:store:{id}:invalidate`).

#### 4.1.4 Frontend (`apps/web`) — Strictly Following `DESIGN.md`
- **Settings (`/dashboard/settings`):** Replace Bakong-only form with **ABA PayWay** credentials section (environment `sandbox | production`, encrypted merchant ID/API key inputs with masked configured indicators, enabled method toggles `KHQR / ABA PAY / Cards / COD / Wallet`, deposit default %, `USD → KHR` exchange rate input) + **Delivery zones** CRUD manager.
- **Hosted Payment Page (`/pay/[token]`):** Unified ABA PayWay checkout showing amount in store currency + converted secondary currency using snapshotted FX rate, scannable dark-on-light ABA KHQR (`bg-text-white text-text-black`), one-tap **Open ABA PAY app** deeplink button, **Pay with Card** option, deposit/balance progress if split payment, and live payment status polling.
- **Finance Dashboard (`/dashboard/finance`):** Add sidebar nav item (`finance:view`), KPI strip (Gross sales, Refunds, Net payout, COD pending — `tabular-nums`, flat `shadow-none border border-border-gray` cards), date-range selector (`Dropdown.RadioGroup`), daily reconciliation table (`table-fixed`), and streaming CSV/XLSX export buttons (`loading` + `iconStart`).
- **Orders Drawer (`/dashboard/orders`):** Show payment transaction timeline (full/deposit/balance/refund), COD `"Mark cash collected"` / `"Mark failed"` controls, and owner/manager `"Issue refund"` `ConfirmDialog` (full or partial minor-unit input).

---

### Phase 2 — Fulfillment, Order Editing, COGS Inventory Ledger & Counter POS

#### 4.2.1 Database (`packages/db`) — Migrations `0014` & `0015`
- **`product_variants`:** Add `cost_minor` (`bigint`, default `0`, `CHECK >= 0`).
- **`order_items`:** Add `unit_cost_minor` (`bigint`, default `0`) snapshotted at order creation/edit.
- **`order_revisions`:** `id`, `store_id`, `order_id`, `revision_no`, `actor_user_id`, `reason`, `before_snapshot_json`, `after_snapshot_json`, `total_delta_minor`, `created_at`; index `(store_id, order_id, revision_no DESC)`.
- **`stock_movements`:** Unified append-only ledger (`id`, `store_id`, `variant_id`, `product_id`, `movement_type` (`sale | restock | adjustment | transfer_out | transfer_in | pos_sale | edit_delta | refund_restock`), `qty_delta`, `resulting_stock_qty`, `unit_cost_minor`, `ref_type`, `ref_id`, `note`, `actor_user_id`, `created_at`); indexes `(store_id, created_at DESC, id DESC)` and `(store_id, variant_id, created_at DESC)`. Migrate existing `stock_adjustment_logs` rows forward and retire dual writes.
- **`orders`:** Add `source` (`telegram_bot | mini_app | inbox_chat | pos`) and `discount_minor` (`bigint`, default `0`).

#### 4.2.2 Backend & Worker (`apps/api`, `apps/worker`)
- `PATCH /api/v1/stores/:storeId/orders/:orderId/items` (`orders:edit` + `Idempotency-Key`): allowed only before `shipped`/`completed`; locks order + affected variants, adjusts `stock_reservations` / `stock_movements`, recalculates `subtotal_minor` / `total_minor` / balance due (or marks refund needed), inserts `order_revisions` snapshot, and emits WS update.
- `POST /api/v1/stores/:storeId/pos/checkout` (`pos:use` + `Idempotency-Key`): creates `source = 'pos'` order with immediate stock deduction (`stock_movements` `pos_sale`), supporting **Cash tender** (instant `paid` + change calculation) or **ABA PayWay KHQR** (live QR confirmed via PayWay webhook/poll).
- `GET /api/v1/stores/:storeId/inventory/movements` (`catalog:view`): keyset-paginated stock ledger with COGS history.
- Worker `stock-alerts` queue: triggered via `outbox_events` whenever `available_qty <= low_stock_threshold`; deduped per `(store_id, variant_id, date)` and delivered to staff Telegram + dashboard notifications.

#### 4.2.3 Frontend (`apps/web`)
- **`/dashboard/pos`:** Keyboard-first Counter POS screen (SKU/barcode/name instant search, cart panel, cash tender + change calculator, live ABA KHQR modal with WebSocket auto-close on payment, receipt print trigger).
- **Print templates (`@media print` CSS):** Dedicated printable views for **58mm / 80mm thermal receipts**, **kitchen/counter tickets**, and **A5 packing slips** (clean monochrome typography, zero dashboard chrome).
- **Order Details Drawer:** Add `"Edit order"` inline mode (line item qty/add/remove, discount, delivery fee with live balance/refund delta preview) and `"Print"` dropdown (`80mm receipt`, `58mm receipt`, `Counter ticket`, `Packing slip`).
- **Product Editor:** Add `Cost (COGS)` input per variant and stock movement ledger tab.

---

### Phase 3 — Catalog Scale, Pricing Engine, Modifiers, Promotions & Pre-Orders

#### 4.3.1 Database (`packages/db`) — Migrations `0016` & `0017`
- **`promotions`:** `id`, `store_id`, `code` (partial unique `WHERE code IS NOT NULL`, case-insensitive upper), `name`, `type` (`percent | fixed | bundle | flash_sale`), `discount_value` (bps for percent or minor units for fixed), `min_spend_minor`, `max_discount_minor`, `usage_limit`, `usage_count`, `per_customer_limit`, `rules_json` (target product/category IDs or bundle definitions), `starts_at`, `ends_at`, `active`, `created_at`, `updated_at`.
- **`promotion_redemptions`:** `id`, `store_id`, `promotion_id`, `order_id`, `customer_id`, `discount_minor`, `created_at` (atomic usage count check inside checkout transaction).
- **`product_modifier_groups` & `product_modifier_options`:** `required`, `min_select`, `max_select`, `sort_order`, `price_delta_minor` (`bigint`), `active`. Snapshot selected modifiers on `order_items.modifiers_json`.
- **`product_price_tiers`:** `id`, `store_id`, `variant_id`, `min_qty`, `unit_price_minor`, unique `(variant_id, min_qty)`.
- **`stock_alerts`:** `id`, `store_id`, `variant_id`, `customer_id`, `notified_at`, `created_at`, unique `(variant_id, customer_id) WHERE notified_at IS NULL`.
- **`products` updates:** Add `is_preorder` (`boolean`, default `false`), `preorder_eta` (`text`), `publish_at` (`timestamptz`, nullable; storefront/bot queries filter `publish_at IS NULL OR publish_at <= now()`).

#### 4.3.2 Backend & Worker (`apps/api`, `apps/worker`)
- **Deterministic Pricing Engine (`apps/api/src/modules/orders/pricing-pure.ts`):** Pure, 100% unit-tested pipeline shared by Mini App preview, Telegram Bot, Inbox order drafts, POS, and checkout commit:
  1. Resolve variant base `price_minor`
  2. Apply best matching `product_price_tiers` for line `quantity`
  3. Sum validated `product_modifier_options.price_delta_minor`
  4. Apply best eligible `flash_sale` / `bundle` / promo `code` discount (respecting `min_spend_minor`, `usage_limit`, `starts_at`/`ends_at`)
  5. Apply `delivery_zones` fee (waiving fee when subtotal `>= free_shipping_threshold_minor`)
  6. Snapshot `exchange_rate_khr` and return exact minor-unit breakdown
- **Bulk Catalog I/O:**
  - `POST /api/v1/stores/:storeId/catalog/import` (`catalog:edit`) — streaming CSV/XLSX parser with dry-run validation preview, row-level error report, and batched upsert (`100` rows/tx).
  - `GET /api/v1/stores/:storeId/catalog/export?format=csv|xlsx` (`catalog:view`) — streaming export.
  - `PATCH /api/v1/stores/:storeId/catalog/batch` (`catalog:edit`) — atomic batch price/cost/stock editor.
- **Worker `back-in-stock-notifier`:** Enqueued when a variant transitions from `available <= 0` to `available > 0`; notifies subscribed `stock_alerts` via `telegram-broadcast` queue and stamps `notified_at`.

#### 4.3.3 Frontend (`apps/web`)
- **Dashboard:** `/dashboard/promotions` manager, Bulk CSV/XLSX Import modal (with dry-run error preview), inline Batch Price/Stock editor on `/dashboard/products`, modifier group builder & wholesale tiers & pre-order/scheduled publish fields in Product Create/Edit.
- **Mini App (`/s/[slug]`):** Modifier selector sheet inside `ProductDetailModal`, wholesale price-tier breakdown, promo code input + live discount preview in `CheckoutModal`, delivery zone selector with free-shipping progress, and `"Notify me when back in stock"` button on sold-out variants.

---

### Phase 4 — Customer CRM, VIP & Loyalty, Segmented Broadcasts & Chat FAQ Automation

#### 4.4.1 Database (`packages/db`) — Migrations `0018` & `0019`
- **`customers` extensions:** `tags` (`text[]`, default `'{}'`, GIN index), `is_blacklisted` (`boolean`, default `false`), `blacklist_reason` (`text`), `saved_addresses_json` (`jsonb`), `loyalty_points` (`integer`, default `0`, `CHECK >= 0`), `lifetime_spend_minor` (`bigint`, default `0`), `last_order_at` (`timestamptz`), `order_count` (`integer`, default `0`).
- **`loyalty_ledger`:** `id`, `store_id`, `customer_id`, `order_id` (nullable), `points_delta` (`integer`), `balance_after` (`integer`), `reason`, `actor_user_id`, `created_at`; index `(store_id, customer_id, created_at DESC)`.
- **`store_loyalty_configs`:** `store_id` (PK), `enabled`, `earn_points_per_unit_minor`, `redeem_minor_per_point`, `vip_spend_threshold_minor`, `updated_at`.
- **`broadcast_campaigns`:** `id`, `store_id`, `name`, `segment_filter_json` (`tags`, `vipOnly`, `inactiveDays`, `categoryIds`, `minSpendMinor`), `message_text`, `media_url`, `button_label`, `button_url`, `status` (`draft | scheduled | sending | paused | completed | cancelled`), `total_recipients`, `sent_count`, `failed_count`, `scheduled_at`, `started_at`, `completed_at`, `created_by_user_id`, `created_at`.
- **`broadcast_deliveries`:** `id`, `campaign_id`, `store_id`, `customer_id`, `external_chat_id`, `status` (`queued | sent | failed | blocked`), `error_code`, `sent_at`; unique `(campaign_id, customer_id)` for crash-safe idempotent resumes.
- **`faq_rules`:** `id`, `store_id`, `title`, `keywords` (`text[]` Khmer + English), `match_mode` (`contains | exact | starts_with`), `reply_text_en`, `reply_text_km`, `priority` (`integer`), `enabled` (`boolean`), `updated_at`.

#### 4.4.2 Backend & Worker (`apps/api`, `apps/worker`)
- **Checkout Blacklist Guard:** Reject checkout (`403 CUSTOMER_BLACKLISTED`) across Telegram Bot, Mini App, and Inbox order drafts when `customers.is_blacklisted = true`.
- **Loyalty Engine:** Award points atomically inside payment settlement transaction (`loyalty_ledger` + `customers.loyalty_points` + `lifetime_spend_minor`); support points-to-discount or points-to-wallet redemption; reverse points on full refund.
- **Bot FAQ Middleware (`apps/api/src/bot/handlers.ts`):** Evaluate enabled `faq_rules` ordered by `priority DESC` on non-command inbound messages **only when `shouldRunBotAutomation(...)` is `true`** (strictly respecting 45m human handover!).
- **Worker `broadcast-dispatcher`:** Resolves customer segment into `broadcast_deliveries` in cursor chunks, dispatches over `telegram-broadcast` queue with per-bot-token rate limiting (~25 msg/s), detects Telegram `403 bot was blocked by the user` (marks `blocked` without infinite retry), and pushes live progress frames over WebSockets.

#### 4.4.3 Frontend (`apps/web`)
- **`/dashboard/customers`:** Searchable/tag-filterable CRM directory (`table-fixed`), customer detail `Sheet` (order history, wallet balance, loyalty points ledger + manual adjustment, saved addresses, tags editor, blacklist toggle with `ConfirmDialog`).
- **`/dashboard/marketing/broadcasts`:** Visual segment builder (with live estimated audience count), bilingual Telegram message preview, quota check, and real-time send/failed progress bar.
- **`/dashboard/inbox`:** FAQ keyword rule manager dialog alongside existing `QuickRepliesDialog`.

---

### Phase 5 — Multi-Branch Transfers, Governance, Shift Closeouts, Profit Analytics & SaaS Billing

#### 4.5.1 Database (`packages/db`) — Migrations `0020`–`0022`
- **`inventory_transfers`:** `id`, `organization_id`, `from_store_id`, `to_store_id`, `status` (`draft | in_transit | received | cancelled`), `items_json` (`[{ fromVariantId, toVariantId, sku, qty, unitCostMinor }]`), `note`, `created_by_user_id`, `received_by_user_id`, `shipped_at`, `received_at`, `created_at`.
- **`store_roles`:** `id`, `store_id`, `name`, `slug`, `permissions` (`text[]` validated against `STORE_PERMISSIONS`), `is_system` (`boolean`), `created_at`, `updated_at`; add nullable `custom_role_id` on `store_members`.
- **`cashier_shifts`:** `id`, `store_id`, `user_id`, `status` (`open | closed`), `opened_at`, `closed_at`, `opening_cash_minor`, `expected_cash_minor`, `counted_cash_minor`, `cash_variance_minor`, `payway_total_minor`, `cod_collected_minor`, `refund_total_minor`, `note`.
- **`internal_notes`:** `id`, `store_id`, `entity_type` (`order | conversation`), `entity_id`, `author_user_id`, `body`, `created_at`; index `(store_id, entity_type, entity_id, created_at DESC)`. Add `assigned_user_id` on `orders` and `conversations`.
- **`subscriptions` & `plan_quotas`:** Org-level subscription (`organization_id`, `plan` `starter | pro | multi_branch`, `billing_cycle` `monthly | yearly`, `status` `trialing | active | past_due | cancelled`, `current_period_start`, `current_period_end`, `last_payway_tran_id`) + `plan_quotas` (`max_stores`, `max_staff_per_store`, `max_products_per_store`, `max_broadcasts_per_month`, `inbox_retention_days`).
- **`store_activity_logs`:** Store-scoped merchant audit trail (distinct from immutable `platform_audit_logs`) recording role changes, refunds, price/stock overrides, order edits, shift closeouts, and store clones/deletes.

#### 4.5.2 Backend (`apps/api`)
- **Multi-Store Governance:**
  - `GET /api/v1/stores/:storeId/deletion-check` (`store:manage`) — returns structured blockers (open orders, pending PayWay transactions, non-zero customer wallets, in-transit transfers) before `DELETE /api/v1/stores/:storeId`.
  - `POST /api/v1/stores/:storeId/duplicate` (`store:manage` + org quota check) — clones store settings, delivery zones, categories, products, variants, and modifier groups inside a transaction (excluding orders, customers, and bot tokens).
- **Inter-Branch Transfers:** `POST /api/v1/organizations/:orgId/transfers` (`transfers:manage`) + `/ship` + `/receive` — locks both branch variants in deterministic UUID order and records balanced `transfer_out` / `transfer_in` rows in `stock_movements`.
- **Shifts & Team:** `POST /api/v1/stores/:storeId/shifts/open` & `/close` (`shifts:manage`), custom `store_roles` CRUD, `internal_notes` CRUD + assignment endpoints.
- **Analytics:** `GET /api/v1/stores/:storeId/analytics/profit` (revenue − COGS − discounts − refunds), `/skus` (top-selling SKUs by revenue & margin), `/retention` (repeat-buyer rate & cohort summary), plus org-level consolidated multi-branch rollup.
- **SaaS Billing & Quota Middleware:** Enforce org/store plan quotas on store creation, staff invites, product creation, and monthly broadcasts; self-serve plan upgrade checkout via **ABA PayWay**.

#### 4.5.3 Frontend (`apps/web`)
- **`/dashboard/stores`:** Multi-store hub (switch, edit, clone via duplicate dialog, archive/delete with pre-flight blocker list).
- **`/dashboard/team`:** Custom role permission matrix, cashier shift open/close drawer & history, and store activity audit log viewer.
- **`/dashboard/analytics`:** Profit margin overview, top SKUs table (`table-fixed`), repeat-customer metrics, and branch comparison selector.
- **`/dashboard/billing`:** Starter / Pro / Multi-branch comparison, live `tabular-nums` quota meters (`LinearProgress`), and self-serve ABA PayWay upgrade flow.

---

## 5. Swarm Execution Structure & Verification Gates

Every phase executes sequentially using the `AGENTS.md` swarm team and must pass all gates before starting the next phase:

| Agent | Owned Scope | Phase Gate Commands |
|---|---|---|
| `@data-contracts` | `packages/db/**`, `packages/contracts/**` | `pnpm --filter @hangbong/contracts --filter @hangbong/db build && pnpm --filter @hangbong/contracts --filter @hangbong/db typecheck && pnpm --filter @hangbong/db test` |
| `@backend` | `apps/api/**`, `apps/worker/**` | `pnpm --filter @hangbong/api --filter @hangbong/worker typecheck && pnpm --filter @hangbong/api --filter @hangbong/worker test` |
| `@frontend` | `apps/web/**`, `packages/ui/**` | `pnpm --filter web --filter @workspace/ui typecheck && pnpm --filter web --filter @workspace/ui lint && pnpm lint:design && pnpm --filter web test` |
| `@verifier` (read-only, separate model) | Full repo audit | `pnpm typecheck && pnpm lint && pnpm lint:design && pnpm test && pnpm build` |

### Phase 1 Kickoff Breakdown (Ready Upon Approval)
1. **`@data-contracts`:** Migrations `0012_organizations_and_payway_core.sql` + `0013_delivery_zones_and_settlements.sql`, `schema.ts`, `packages/contracts/src/payway.ts`, granular finance RBAC permissions, `packages/db/src/payway.ts` (HMAC-SHA512 + sandbox/mock adapter + DB helpers), unit tests.
2. **`@backend`:** Clean ABA PayWay cutover in `stores`, `orders`, `inbox/chat-commerce`, `finance` module (checkout, HMAC webhook, refund, COD status, delivery zones, reconciliation, streaming CSV/XLSX export), Redis pub/sub store cache invalidation, `apps/worker/src/payway-reconcile.ts` replacing `khqr-poller.ts`, unit tests.
3. **`@frontend`:** Settings ABA PayWay & FX rate & Delivery Zones UI, upgraded `/pay/[token]` (ABA KHQR + ABA PAY deeplink + Cards + FX dual display), `/dashboard/finance` reconciliation & export page, Order Details Drawer COD/refund/transaction timeline, unit tests.
4. **`@verifier`:** Full security audit (encryption at rest, `timingSafeEqual` webhook verification, RBAC on every route, transactional settlement locks) + full monorepo verification suite.
