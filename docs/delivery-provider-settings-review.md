# HangBong Delivery Provider Settings — Architecture & Codebase Review

> **Status:** Review & proposal only (no code, migrations, or dependencies modified).

---

## 1. Current Implementation & Architecture

HangBong currently implements a partial store-level **delivery zone** model (`delivery_zones`) paired with a legacy flat fee (`stores.payment_config_json.deliveryFeeMinor`). There is no delivery provider/company entity, no multi-tier rate card engine, and delivery fee calculation diverges across the 5 order-creation channels.

### 1.1 Current Order & Delivery Fee Data Flow

```mermaid
flowchart TD
    S["stores.payment_config_json (deliveryFeeMinor)"] --> BOT["Telegram Bot (apps/api/src/bot/cart.ts, checkout.ts)"]
    S --> MSG["Messenger Commerce (packages/db/src/channel-commerce.ts)"]
    S --> API_CHK["apps/api/src/modules/orders/service.ts createCheckout()"]

    DZ["delivery_zones (fee_minor, free_shipping_threshold_minor)"] --> SET["Settings -> Delivery (settings-delivery-zones-section.tsx)"]
    DZ --> API_CHK
    DZ --> SF["Mini App Storefront (mini-app-storefront.tsx)"]
    DZ --> INBOX["Inbox Order Panel (inbox-order-panel.tsx)"]

    SF -- "Fallback zones if DB empty (isPersistedUuid=false)" --> API_CHK
    INBOX -- "Saves raw deliveryFeeMinor only (no zoneId)" --> OD["order_drafts"]
    OD -- "Confirms draft; ignores zone math" --> API_DRAFT["orders/service.ts createOrderFromDraftInTx()"]

    API_CHK --> ORD["orders (delivery_fee_minor, delivery_zone_id)"]
    API_DRAFT --> ORD
    ORD --> KHQR["KHQR / ABA PayWay / Wallet (totalMinor)"]
```

### 1.2 Current Database Schema & Relationships

| Table | Delivery / Total Columns | Constraints & Notes | Source |
|---|---|---|---|
| `delivery_zones` | `id`, `store_id`, `name`, `name_km`, `fee_minor` (`bigint`), `free_shipping_threshold_minor` (`bigint nullable`), `sort_order`, `active`, `created_at`, `updated_at` | `UNIQUE (store_id, id)`; `CHECK (fee_minor >= 0)`; `CHECK (free_shipping_threshold_minor IS NULL OR >= 0)`; FK to `stores.id` `ON DELETE restrict`. No `currency`, no carrier/provider link, no soft-delete (`archived_at`). | [`packages/db/src/schema.ts`](../packages/db/src/schema.ts#L1036-L1067) |
| `orders` | `subtotal_minor`, `delivery_fee_minor` (`bigint default 0`), `discount_minor`, `total_minor`, `delivery_zone_id` (`uuid nullable`), `exchange_rate_khr`, `cod_status`, `checkout_phone`, `checkout_address`, `checkout_note` | Composite FK `orders_zone_store_fk` on `(store_id, delivery_zone_id) -> delivery_zones(store_id, id) ON DELETE restrict`. No provider, rate, fulfillment mode (`delivery`/`pickup`), or tracking columns. | [`packages/db/src/schema.ts`](../packages/db/src/schema.ts#L1069-L1158) |
| `order_drafts` | `currency`, `items_json`, `subtotal_minor`, `delivery_fee_minor` (`bigint default 0`), `total_minor`, `note`, `confirmed_order_id` | Stores raw `delivery_fee_minor` only. Lacks `delivery_zone_id`, provider/rate reference, `fulfillment_mode`, `phone`, and `address`. | [`packages/db/src/schema.ts`](../packages/db/src/schema.ts#L1627-L1693) |
| `stores` | `currency` (`USD \| KHR`), `location`, `payment_config_json` (`PaymentConfig.deliveryFeeMinor`), `ui_config_json` (`checkoutFields`) | `PaymentConfig.deliveryFeeMinor` defaults to `0` (`defaultPaymentConfig`) and has **no Settings UI**, yet backend checkouts fall back to it. | [`packages/db/src/schema.ts`](../packages/db/src/schema.ts#L433-L487), [`packages/contracts/src/payment-config.ts`](../packages/contracts/src/payment-config.ts#L13-L50) |
| `store_payment_configs` | `usd_to_khr_rate` (`4100`), `allow_deposits`, `default_deposit_percent`, `enabled_methods` | Used for KHR approximate conversion and PayWay deposit calculation. | [`packages/db/src/schema.ts`](../packages/db/src/schema.ts#L563-L598) |
| `payment_requests` & `payment_transactions` | `amount_minor`, `currency`, `settlement_amount_minor`, `settlement_currency`, `exchange_rate_khr`, `khqr_tier`, `khqr_string`, `khqr_md5`, `khqr_image_url` | Collect `orders.total_minor` (`subtotal + delivery_fee - discount`). `payment_requests` enforces `CHECK (amount_minor > 0)`. | [`packages/db/src/schema.ts`](../packages/db/src/schema.ts#L1695-L1899) |

### 1.3 Current Order Creation & Checkout Workflows by Channel

| Channel | Current Delivery Calculation | Source |
|---|---|---|
| **Settings → Delivery** | Owner-only CRUD for `delivery_zones` (EN/KM name, flat `feeMinor`, optional `freeShippingThresholdMinor`, `active` toggle, hard delete). No providers, no rate tiers, no `sortOrder` UI, no UI for legacy `paymentConfig.deliveryFeeMinor`. | [`apps/web/app/dashboard/settings/page.tsx`](../apps/web/app/dashboard/settings/page.tsx#L876-L885), [`apps/web/components/dashboard/settings-delivery-zones-section.tsx`](../apps/web/components/dashboard/settings-delivery-zones-section.tsx#L39-L416) |
| **Inbox Commerce** | `InboxOrderPanel` has `Delivery`/`Pickup` toggle, `deliveryZones` dropdown + `"manual"` fee input, and `Free shipping` toggle. Saves raw `deliveryFeeMinor` only on `order_drafts`; on confirm, `createOrderFromDraftInTx` uses `draft.deliveryFeeMinor` directly instead of recalculating from `deliveryZoneId`. | [`apps/web/components/inbox/inbox-order-panel.tsx`](../apps/web/components/inbox/inbox-order-panel.tsx#L303-L445), [`apps/api/src/modules/orders/service.ts`](../apps/api/src/modules/orders/service.ts#L582-L640) |
| **Telegram Mini App** | Uses active `deliveryZones` from `GET /api/v1/storefront/:storeSlug/catalog` when present; otherwise generates 3 client-side fallback zones (`isPersistedUuid: false`) and sends `deliveryZoneId: undefined` at submit. No pickup toggle, no carrier selector. | [`apps/web/components/storefront/mini-app-storefront.tsx`](../apps/web/components/storefront/mini-app-storefront.tsx#L256-L270), [`apps/web/components/storefront/checkout-modal.tsx`](../apps/web/components/storefront/checkout-modal.tsx#L606-L686) |
| **Telegram Bot Direct** | `showCart` and `checkoutItems` always read `store.paymentConfigJson.deliveryFeeMinor`; `deliveryZones` are ignored. | [`apps/api/src/bot/cart.ts`](../apps/api/src/bot/cart.ts#L122-L143), [`apps/api/src/bot/checkout.ts`](../apps/api/src/bot/checkout.ts#L78-L85) |
| **Messenger Commerce** | `priceChannelCart` and `createChannelCheckoutWithPaymentRequest` hardcode `store.paymentConfigJson.deliveryFeeMinor ?? 0`; no zone/provider selection in `CommerceSessionState`. | [`packages/db/src/channel-commerce.ts`](../packages/db/src/channel-commerce.ts#L149-L163), [`packages/db/src/channel-commerce.ts`](../packages/db/src/channel-commerce.ts#L293-L318) |
| **Dashboard Orders / POS** | `POST /api/v1/stores/:storeId/orders` (`staffOrderBody`) supports `deliveryZoneId` via `createCheckout`, but **no UI calls `createStaffOrder`**. Counter POS (`pos/page.tsx`) uses `useStaticMvp` local state (`deliveryFeeMinor: 0`). `OrderDetailsDrawer` shows `deliveryFeeMinor` and allows `localStorage`-only `saveOrderEdit`. | [`apps/api/src/modules/orders/routes.ts`](../apps/api/src/modules/orders/routes.ts#L89-L112), [`apps/web/components/dashboard/order-details-drawer.tsx`](../apps/web/components/dashboard/order-details-drawer.tsx#L545-L596) |

---

## 2. Existing Features That Can Be Reused

| Layer | Reusable File / Symbol | Purpose in New Module |
|---|---|---|
| **Contracts** | [`packages/contracts/src/payway.ts`](../packages/contracts/src/payway.ts#L256-L270) (`computeDeliveryZoneFee`, `convertMinorWithRate`) | Pure fee-waiver logic (`subtotalMinor >= freeShippingThresholdMinor`) and FX conversion helper. |
| **Contracts** | [`packages/contracts/src/money.ts`](../packages/contracts/src/money.ts#L14-L47) (`formatMinor`, `minorToKhqrAmount`) | Integer minor-unit formatting (`USD` cents / `KHR` riels) and KHQR SDK amount conversion. |
| **Contracts** | [`packages/contracts/src/rbac.ts`](../packages/contracts/src/rbac.ts#L48-L175) (`STORE_PERMISSIONS`, `WRITE_STORE_PERMISSIONS`) | `"settings:payment"` owner-only write guard (respecting `admin_impersonation_sessions` read-only checks) and member-wide read access. |
| **DB** | [`packages/db/src/client.ts`](../packages/db/src/client.ts#L114-L139) (`withTenantTx`), `UNIQUE (store_id, id)` composite FKs | Tenant isolation pattern for `delivery_providers` and `delivery_rates` tables and order transactions. |
| **DB / API** | [`packages/db/src/finance.ts`](../packages/db/src/finance.ts#L303-L383), [`apps/api/src/modules/finance/routes.ts`](../apps/api/src/modules/finance/routes.ts#L75-L146) | Existing `/delivery-zones` endpoints, Zod validation, and `publishStoreCacheInvalidation` cache-eviction pattern. |
| **Hooks & Query** | [`apps/web/hooks/use-finance.ts`](../packages/web/hooks/use-finance.ts#L58-L73), [`apps/web/lib/query/keys.ts`](../packages/web/lib/query/keys.ts#L86-L91), [`apps/web/lib/query/policies.ts`](../packages/web/lib/query/policies.ts#L24) | `useDeliveryZones`, `queryKeys.deliveryZones`, `QUERY_POLICIES.storeSettings`, and `useMerchantQueryScope` (principal + impersonation + store scoping). |
| **Frontend State** | [`apps/web/lib/inbox-order-state.ts`](../packages/web/lib/inbox-order-state.ts#L202-L340), [`apps/web/lib/finance-helpers.ts`](../packages/web/lib/finance-helpers.ts#L165-L178) | `computeInboxDeliveryFee`, `computeInboxOrderTotals`, `buildInboxOrderChatSummary`, and `formatDeliveryZoneSummary`. |
| **UI Components** | [`apps/web/components/dashboard/settings-group.tsx`](../apps/web/components/dashboard/settings-group.tsx), [`apps/web/components/pos/order-print-dialog.tsx`](../apps/web/components/pos/order-print-dialog.tsx) | `SettingsGroup`/`SettingsRow`, NarakUI `Dialog` / `ConfirmDialog` / `Dropdown` / `Switch` / `SegmentedTabs`, and thermal/`packing_slip` print templates. |
| **Prototype Reference** | [`apps/web/app/prototypes/inbox-order/order-model.ts`](../apps/web/app/prototypes/inbox-order/order-model.ts#L152-L211) | Cambodia `Province -> District -> Commune` cascading address pattern (reference only; prototype state is mock). |

---

## 3. Missing Features & Architectural Gaps

1. **No Delivery Provider / Carrier Entity**: `delivery_zones` only stores region names and flat fees; merchants cannot configure **which courier** handles the order, **multiple rate tiers per courier** (e.g., Phnom Penh vs Provincial, branch pickup vs doorstep), COD compatibility, or tracking metadata.
2. **Draft-to-Order Fee Calculation & Persistence Bug**:
   - `order_drafts` lacks `delivery_zone_id`, `delivery_provider_id`, `delivery_rate_id`, and `fulfillment_mode`. Reloading a draft in [`inbox-order-panel.tsx`](../apps/web/components/inbox/inbox-order-panel.tsx#L305-L307) resets `selectedZoneId` to `"manual"`.
   - On confirm, [`confirmInboxOrderDraft`](../apps/api/src/modules/inbox/chat-commerce-service.ts#L742-L764) validates `body.deliveryZoneId`, but [`createOrderFromDraftInTx`](../apps/api/src/modules/orders/service.ts#L582-L583) **never computes or verifies the fee from the zone** — it copies `input.draft.deliveryFeeMinor` verbatim.
3. **Mini App Storefront Fake-Zone Total & KHQR Mismatch**:
   - When `delivery_zones` is empty, [`mini-app-storefront.tsx`](../apps/web/components/storefront/mini-app-storefront.tsx#L256-L270) renders 3 fabricated zones ($1.50 / $2.50 / $3.00) with `isPersistedUuid: false` and submits `deliveryZoneId: undefined` ([L631-L633](../apps/web/components/storefront/mini-app-storefront.tsx#L631-L633)). Backend `createCheckout` falls back to `paymentConfig.deliveryFeeMinor` (default `0`), creating a silent discrepancy between displayed total and generated KHQR/order amount.
   - `MiniAppStorefront` evaluates free-shipping thresholds post-discount via localStorage promos (`calculateOrderPricing`), whereas `createCheckout` sets `discountMinor: 0` and evaluates pre-discount (`computeDeliveryZoneFee`).
4. **Hard Delete Crashes on Referenced Zones**:
   - [`deleteDeliveryZone`](../packages/db/src/finance.ts#L371-L383) performs a hard `DELETE`, while `orders.orders_zone_store_fk` enforces `ON DELETE restrict`. Deleting any zone referenced by an existing order triggers an unhandled PostgreSQL `23503` FK violation.
5. **Currency Switching Desynchronizes Delivery Fees**:
   - `delivery_zones` has no `currency` column, and [`updateStoreBasics`](../apps/api/src/modules/stores/service.ts#L355-L389) updates `stores.currency` (`USD <-> KHR`) without converting or invalidating zone fees/thresholds (e.g., `150` USD cents silently becomes `150៛`).
   - `createOrderDraftBodySchema` allows an explicit draft `currency` override, while `InboxOrderPanel` applies `DeliveryZoneDto.feeMinor` assuming store currency.
6. **Legacy Hidden Flat Fee & Dead / Missing Order UIs**:
   - `paymentConfigJson.deliveryFeeMinor` has no Settings UI yet still drives Telegram Bot, Messenger, and fallback storefront checkouts.
   - [`order-draft-dialog.tsx`](../apps/web/components/inbox/order-draft-dialog.tsx) is unused legacy code (manual fee only).
   - No UI exposes [`createStaffOrder`](../apps/web/lib/api/orders.ts#L90-L105) (`POST /api/v1/stores/:storeId/orders`), and `OrderDetailsDrawer` lacks carrier/zone/tracking display and writes edits to `localStorage` instead of PostgreSQL.
7. **Zero-Total KHQR Guard Gap**:
   - [`createCheckout`](../apps/api/src/modules/orders/service.ts#L246) calls `generateKhqr` without checking `totalMinor > 0` (unlike [`createOrderFromDraftInTx`](../apps/api/src/modules/orders/service.ts#L596)).
8. **TanStack Query, SSE & Local-First Sync Gaps**:
   - `SettingsDeliveryZonesSection` does not invalidate `queryKeys.store` or emit an SSE event, leaving open Inbox/Orders tabs on stale rates for up to 5 minutes (`QUERY_POLICIES.storeSettings`).
   - `order.changed` SSE in [`hangbong-provider.tsx`](../apps/web/components/dashboard/hangbong-provider.tsx#L534-L536) invalidates the entire `queryKeys.finance(merchantScope)` subtree, unnecessarily refetching `deliveryZones` and `paywayConfig` on every order change.
   - [`allowlist.ts`](../apps/web/lib/persistence/allowlist.ts#L42-L78) only persists `categories` and `products` in IndexedDB; delivery settings are not cached offline, and [`mutation-queue.ts`](../apps/web/lib/persistence/mutation-queue.ts#L24-L32) does not include `order_draft` / `delivery` entity types.

---

## 4. Evaluation of the 11 Delivery Providers

| # | Provider | Preset Code | Operational Model in Cambodia | Predefined Rate Needs | COD & Freight-Payment Nuance | API / Integration Priority |
|---|---|---|---|---|---|---|
| 1 | **Vireak Buntham (VET Express)** | `vireak_buntham` | Nationwide bus/parcel network (branch pickup & door-to-door across all 25 provinces) | Destination/zone tiers (Phnom Penh, Major Provinces, Remote) + branch vs doorstep rate | Supports **COD** and often **receiver-paid freight at branch/delivery** vs prepaid | Manual rate card + tracking/branch ref in v1; carrier API later |
| 2 | **J&T Express** | `jnt_express` | High-volume nationwide e-commerce parcel courier | Zone tiers (Intra-city PP vs Provincial) + flat or weight brackets + free-shipping threshold | Heavy COD usage; fee usually included in order/KHQR or COD | Manual rate card + waybill ref in v1; carrier API later |
| 3 | **Capitol Express** | `capitol_express` | Inter-provincial bus/cargo express | Route/province tiers + branch pickup vs doorstep | Frequently **freight paid at destination** or prepaid flat fee | Manual rate card + tracking/branch ref |
| 4 | **ZTO Express** | `zto_express` | Nationwide parcel express | Zone tiers (PP vs Provincial) + weight/parcel tier | Supports COD | Manual rate card + tracking ref |
| 5 | **Kerry Express** | `kerry_express` | Nationwide parcel express | Zone tiers + parcel size/weight tier + ETA | Supports COD | Manual rate card + tracking ref |
| 6 | **Cambodian Express (CE Express)** | `ce_express` | Local & provincial courier | Zone tiers (PP vs Provincial) + flat/weight rate | Supports COD | Manual rate card + tracking ref |
| 7 | **GrabExpress** | `grab_express` | On-demand same-day moto/car (PP, SR, SHV) | **Estimated flat rate / PP zone tier** OR **`pay_to_courier` ($0 on KHQR)** + optional manual override | Real-world price is distance/surge-quoted; predefined rate acts as flat subsidy/estimate or rider-paid | Defer live GrabExpress API to post-v1 |
| 8 | **L192 Express** | `l192_express` | Local & provincial e-commerce courier | Zone tiers (PP vs Provincial) + flat/weight rate | Supports COD | Manual rate card + tracking ref |
| 9 | **Cambodia Post (EMS)** | `cambodia_post` | State postal/EMS domestic & international | Domestic zone/weight tiers; optional international/ASEAN rate | Typically prepaid; tracking number | Manual rate card + tracking ref |
| 10 | **TL Express** | `tl_express` | Local & provincial express courier | Zone tiers (PP vs Provincial) + flat/weight rate | Supports COD | Manual rate card + tracking ref |
| 11 | **Custom delivery providers** | `custom` | Store own rider, freelance moto (PassApp/Tada), provincial taxi/van, or **Store Pickup** | Custom EN/KM name, arbitrary flat/zone rate cards, optional `$0` pickup or manual override | Flexible COD / receiver-pays behavior | First-class core capability |

### Key Architectural Takeaways from Provider Evaluation
1. **1 Provider → N Predefined Rate Tiers**: Stores commonly use multiple carriers (e.g., *GrabExpress* or *In-house Rider* in Phnom Penh, *Vireak Buntham* / *J&T Express* for provinces) and multiple rate tiers per carrier.
2. **Freight Collection Mode (`included_in_order` vs `pay_to_courier`)**: In Cambodia, shoppers frequently pay *GrabExpress*, *Vireak Buntham*, or *Capitol Express* directly upon delivery while paying the merchant via KHQR only for item subtotal. Supporting `feeCollectionMode` keeps KHQR totals accurate while still recording the chosen carrier and rate.
3. **No Carrier API Secrets Needed in v1**: All 11 providers work immediately via predefined store rate cards + optional `trackingUrlTemplate` / manual `trackingNumber` entry at dispatch.

---

## 5. Recommended Database & API Changes

> Per `AGENTS.md`, `0000_init.sql`, `0001_*`, and `0002_*` must never be modified. All schema updates belong in a new idempotent migration (e.g., `packages/db/drizzle/0003_delivery_providers.sql`).

### 5.1 Database Schema Changes (`packages/db/src/schema.ts`)

1. **New Enums**:
   - `delivery_provider_code`: `"vireak_buntham" | "jnt_express" | "capitol_express" | "zto_express" | "kerry_express" | "ce_express" | "grab_express" | "l192_express" | "cambodia_post" | "tl_express" | "custom"`
   - `delivery_fee_collection_mode`: `"included_in_order" | "pay_to_courier"`
   - `order_fulfillment_mode`: `"delivery" | "pickup"`

2. **New Table: `delivery_providers`**:
   - Columns: `id` (`uuid PK`), `store_id` (`uuid FK -> stores.id ON DELETE restrict`), `code` (`delivery_provider_code`), `name` (`text`), `name_km` (`text DEFAULT ''`), `description` (`text DEFAULT ''`), `supports_cod` (`boolean DEFAULT true`), `allow_manual_fee_override` (`boolean DEFAULT false`), `tracking_url_template` (`text`), `is_default` (`boolean DEFAULT false`), `sort_order` (`integer DEFAULT 0`), `active` (`boolean DEFAULT true`), `archived_at` (`timestamptz`), `created_at`, `updated_at`.
   - Constraints: `UNIQUE (store_id, id)`; partial unique index `(store_id, code) WHERE code <> 'custom' AND archived_at IS NULL`; index `(store_id, active, sort_order)`.

3. **New Table: `delivery_rates`**:
   - Columns: `id` (`uuid PK`), `store_id` (`uuid FK -> stores.id ON DELETE restrict`), `provider_id` (`uuid NOT NULL`), `zone_id` (`uuid nullable`), `name` (`text`) (e.g., `"Phnom Penh"`, `"Provincial"`), `name_km` (`text DEFAULT ''`), `currency` (`currency NOT NULL`), `fee_minor` (`bigint DEFAULT 0`), `free_shipping_threshold_minor` (`bigint nullable`), `fee_collection_mode` (`delivery_fee_collection_mode DEFAULT 'included_in_order'`), `estimated_eta` (`text`), `min_weight_grams` (`integer`), `max_weight_grams` (`integer`), `is_default` (`boolean DEFAULT false`), `sort_order` (`integer DEFAULT 0`), `active` (`boolean DEFAULT true`), `archived_at` (`timestamptz`), `created_at`, `updated_at`.
   - Constraints: `UNIQUE (store_id, id)`; composite FK `(store_id, provider_id) -> delivery_providers(store_id, id) ON DELETE restrict`; composite FK `(store_id, zone_id) -> delivery_zones(store_id, id) ON DELETE restrict`; `CHECK (fee_minor >= 0)`; `CHECK (free_shipping_threshold_minor IS NULL OR free_shipping_threshold_minor >= 0)`.

4. **Updates to Existing Tables**:
   - `delivery_zones`: add `archived_at` (`timestamptz`) and `currency` (`currency`, backfilled from `stores.currency`).
   - `stores`: add `delivery_config_json` (`jsonb NOT NULL`, typed `DeliveryConfig`: `pickupEnabled`, `pickupInstructions`, `fallbackFlatFeeMinor` backfilled from `payment_config_json.deliveryFeeMinor`, `defaultProviderId`, `defaultRateId`, `allowStaffManualOverride`).
   - `order_drafts`: add `fulfillment_mode`, `delivery_zone_id`, `delivery_provider_id`, `delivery_rate_id`, `free_shipping`, `delivery_fee_override_minor`.
   - `orders`: add `fulfillment_mode`, `delivery_provider_id`, `delivery_rate_id`, `delivery_provider_name`, `delivery_rate_name`, `delivery_fee_collection_mode`, `tracking_number`, `tracking_url` + composite tenant FKs `(store_id, delivery_provider_id)` and `(store_id, delivery_rate_id)` `ON DELETE restrict`. Snapshot names at creation so historical orders never change when rates are edited.

### 5.2 Shared Contracts & Pure Calculator (`packages/contracts`)

- Add `packages/contracts/src/delivery.ts` (exported from `index.ts`):
  - `DELIVERY_PROVIDER_PRESETS` (11 presets with EN/KM names, default COD support, tracking URL patterns).
  - Zod schemas & DTOs: `deliveryConfigSchema`, `deliveryProviderSchema`, `deliveryRateSchema`, create/patch schemas.
  - **Single pure function** `calculateOrderDeliveryFee(input)` shared across backend services and frontend previews:
    1. `fulfillmentMode === "pickup"` → `0`.
    2. `freeShipping` (staff override when allowed) → `0`.
    3. `deliveryFeeOverrideMinor` (staff-only when `allowStaffManualOverride` is enabled) → override value.
    4. Selected `deliveryRate`: check/convert currency via `convertMinorWithRate`, check `freeShippingThresholdMinor`, apply `feeCollectionMode === "pay_to_courier"` (`chargedFeeMinor = 0`, `courierPayableFeeMinor = feeMinor`).
    5. Legacy `deliveryZone` fallback → `computeDeliveryZoneFee`.
    6. Store fallback → `deliveryConfig.fallbackFlatFeeMinor ?? paymentConfig.deliveryFeeMinor`.
- Extend `createOrderBodySchema` (`schemas.ts`), `createOrderDraftBodySchema` / `confirmOrderDraftBodySchema` (`chat-commerce.ts`), `fulfillBodySchema` (`schemas.ts`, adding optional `deliveryProviderId`, `trackingNumber`, `trackingUrl`), and `realtimeSseEventSchema` (`notifications.ts`, adding `store.delivery_updated`).

### 5.3 API Endpoints (`apps/api`)

| Method & Path | Access | Behavior |
|---|---|---|
| `GET /api/v1/stores/:storeId/delivery-settings` | `requireStoreAccess(null, { isWrite: false })` | Returns `{ config, providers (with nested rates), zones, presets }`. |
| `PATCH /api/v1/stores/:storeId/delivery-config` | `requireStoreAccess("settings:payment", { isWrite: true })` | Updates `stores.delivery_config_json` (and keeps legacy `payment_config_json.deliveryFeeMinor` synced for backward compatibility). |
| `POST / PATCH / DELETE /api/v1/stores/:storeId/delivery-providers(/:providerId)` | `requireStoreAccess("settings:payment", { isWrite: true })` | Provider CRUD + reorder + soft-archive (`archivedAt`) when referenced by orders. |
| `POST / PATCH / DELETE /api/v1/stores/:storeId/delivery-rates(/:rateId)` | `requireStoreAccess("settings:payment", { isWrite: true })` | Rate CRUD under a provider + soft-archive when referenced by orders. |
| `DELETE /api/v1/stores/:storeId/delivery-zones/:zoneId` | `requireStoreAccess("settings:payment", { isWrite: true })` | Catch FK `23503` / soft-archive (`archivedAt`) instead of returning 500. |
| `GET /api/v1/storefront/:storeSlug` & `/catalog` | Public | Include `deliveryConfig` (`pickupEnabled`, `pickupInstructions`, `fallbackFlatFeeMinor`) and active `deliveryProviders` + active `rates` alongside `deliveryZones`. |
| `POST /api/v1/stores/:storeId/orders` & `POST /api/v1/storefront/:storeSlug/orders` & `confirmOrderDraft` | Existing RBAC / TMA | Server computes `deliveryFeeMinor` authoritatively via `calculateOrderDeliveryFee`, snapshots `deliveryProviderName` / `deliveryRateName`, rejects inactive/archived rates (`400/409`), and guards `totalMinor > 0` before `generateKhqr`. |

All mutating delivery settings routes must call `publishStoreCacheInvalidation(storeId, store.slug)` and publish an SSE `"store.delivery_updated"` frame so open dashboard sessions stay synchronized.

---

## 6. Recommended Settings & Order Creation UX

All UI must strictly follow [`DESIGN.md`](../DESIGN.md) (NarakUI tokens, weights 400/500, sentence case, `shadow-none border border-border-gray`, no nested bordered cards, `tabular-nums`, `< 300ms` transitions, `375px` mobile legibility, Khmer `leading-relaxed`).

### 6.1 Settings → Delivery (`apps/web/app/dashboard/settings/page.tsx?tab=delivery`)
- **Checkout delivery defaults (`SettingsGroup`)**:
  - **Store pickup** (`Switch` + optional pickup note/instructions).
  - **Default delivery option** (`Dropdown` selecting default provider + rate).
  - **Allow staff fee override** (`Switch` controlling manual fee edits in Inbox/Orders).
  - **Fallback flat fee** (`Input` in store currency for channels without rate selection such as Telegram Bot `/cart` quick checkout).
- **Delivery providers & predefined rates (`SettingsGroup`)**:
  - `"Add delivery provider"` opens a structured `<Dialog>` with the **11-provider preset picker** (10 Cambodian carriers + *Custom provider*), EN/KM name, COD toggle, default collection mode (`Included in order total` vs `Customer pays courier`), tracking URL template, and initial predefined rate rows (e.g., *Phnom Penh* and *Provincial*).
  - Each configured provider displays as a `SettingsRow` with active `Switch`, active rate summary (`$1.50 – $2.50`, `tabular-nums`), `"Add rate"`, `"Edit"`, and `"Delete"` (`ConfirmDialog`).
  - Nested rate rows inside the provider section use borderless neutral surface (`bg-bg-secondary` / `divide-y divide-border-gray`, never nested bordered cards per `DESIGN.md`) showing rate name, fee (or `Pay courier`), free-shipping threshold (`Free over $25.00`), active `Switch`, edit, and delete.
- **Legacy Delivery Zones**: Keep `SettingsDeliveryZonesSection` below (or collapsible) so existing zone configs remain manageable and linkable to provider rates.

### 6.2 Order Creation & Fulfillment UX
- **Inbox Order Panel (`inbox-order-panel.tsx`)**:
  - Keep `Delivery | Pickup` `SegmentedTabs`.
  - Replace the manual-first zone selector with **Provider → Rate** (`Combobox` or paired `Dropdown`s, pre-selecting the store default rate).
  - Automatically compute `deliveryFeeMinor` and total when provider/rate, `Pickup`, or line subtotal changes, displaying a clear status (`Auto · Free over $25.00` or `Pay courier`).
  - Hide manual fee input behind a secondary `"Override fee"` toggle (only visible when `allowStaffManualOverride` is enabled).
  - Persist `fulfillmentMode`, `deliveryProviderId`, `deliveryRateId`, `deliveryZoneId`, and `freeShipping` in `order_drafts` so draft reload never reverts to `"manual"`.
  - Remove dead [`order-draft-dialog.tsx`](../apps/web/components/inbox/order-draft-dialog.tsx).
- **Telegram Mini App (`mini-app-storefront.tsx`, `checkout-modal.tsx`)**:
  - Remove fake `buildFallbackDeliveryZones` preview zones so displayed totals match server KHQR totals 1:1.
  - Render `"Delivery method"` `Section` in `CheckoutModal` with optional *Store pickup* (if `pickupEnabled`) and active *Provider — Rate* options, retaining the free-shipping `Progress` indicator.
- **Dashboard Orders & Print (`orders/page.tsx`, `order-details-drawer.tsx`, `order-print-dialog.tsx`)**:
  - Display `deliveryProviderName`, `deliveryRateName`, `fulfillmentMode`, and `trackingNumber` in `OrderDetailsDrawer` and on `packing_slip` / `80mm` receipts.
  - Allow attaching `deliveryProviderId` and `trackingNumber` when advancing to `shipped`.
  - Optionally surface a `"+ New order"` flow on `/dashboard/orders` wired to the existing `createStaffOrder` server action.

---

## 7. Potential Risks & Affected Modules

| Risk | Impact | Mitigation |
|---|---|---|
| **KHQR / PayWay Amount Mismatch** | `generateKhqr` and PayWay embed `totalMinor` and `khqrMd5`; client/server fee drift causes failed payment verification. | Share `calculateOrderDeliveryFee` in `@hangbong/contracts`; compute `deliveryFeeMinor` authoritatively on server in `createCheckout` and `createOrderFromDraftInTx`. |
| **Store Currency Switch Desync** | Changing `stores.currency` (`USD <-> KHR`) leaves legacy `delivery_zones` minor units unconverted. | Store explicit `currency` on `delivery_rates` (and `delivery_zones`), validate/convert at calculation time, and warn or convert when updating `stores.currency`. |
| **FK Constraint Failures on Delete** | `orders` uses `ON DELETE restrict` FKs to protect financial history. | Soft-archive (`archivedAt`) providers/rates/zones referenced by any `order` or `order_draft` instead of hard deleting. |
| **Stale Rate Cache Across Tabs / Mini App** | `QUERY_POLICIES.storeSettings` has 5m `staleTime`; Mini App uses SSR `initialData` (`enabled: false`). | Emit `store.delivery_updated` SSE event, split `queryKeys.deliverySettings` out of `queryKeys.finance`, and return `409 DELIVERY_RATE_UNAVAILABLE` if deactivated mid-checkout. |
| **Pay-to-Courier Financial Reporting** | Putting courier-collected fees into `orders.totalMinor` inflates merchant revenue and `settlement_logs`. | For `pay_to_courier`, set `orders.delivery_fee_minor = 0` and track courier/rate snapshot separately for dispatch slips. |
| **Test Cleanup Ordering** | [`apps/api/test/helpers/cleanup.ts`](../apps/api/test/helpers/cleanup.ts) deletes tenant rows in dependency order. | Update cleanup helper to purge `delivery_rates` and `delivery_providers` before `delivery_zones` and `stores`. |

### Affected Modules Summary
- `packages/contracts`: `delivery.ts` (new), `schemas.ts`, `chat-commerce.ts`, `notifications.ts`, `rbac.ts`, `index.ts`
- `packages/db`: `schema.ts`, `drizzle/0003_*.sql`, `delivery.ts` / `finance.ts`, `chat-commerce.ts`, `channel-commerce.ts`, `index.ts`
- `apps/api`: `modules/finance/*` (or `modules/delivery/*`), `modules/orders/service.ts` & `routes.ts`, `modules/inbox/chat-commerce-service.ts` & `routes.ts`, `modules/storefront/routes.ts`, `modules/stores/service.ts`, `bot/cart.ts` & `bot/checkout.ts`
- `apps/web`: `app/dashboard/settings/page.tsx`, `components/dashboard/settings-delivery-*`, `components/inbox/inbox-order-panel.tsx`, `lib/inbox-order-state.ts`, `components/storefront/*`, `components/dashboard/order-details-drawer.tsx`, `components/pos/order-print-dialog.tsx`, `hooks/*`, `lib/query/*`, `lib/realtime/query-cache-sync.ts`, `lib/api/*`
- `apps/worker`: `khqr-poller.ts`, `messenger-commerce.ts`

---

## 8. Proposed Implementation Phases

| Phase | Owner | Scope & Verification Gate |
|---|---|---|
| **Phase 1: Data & Contracts** | `@data-contracts` | Add `packages/contracts/src/delivery.ts` (11 presets, schemas, `calculateOrderDeliveryFee`), update order/draft/SSE contracts, add DB schema + `0003_*.sql` migration + backfill + DB CRUD/archive helpers. Verify: `pnpm --filter @hangbong/contracts --filter @hangbong/db typecheck && pnpm --filter @hangbong/db test`. |
| **Phase 2: Backend API & Checkout** | `@backend` | Implement `/delivery-settings`, `/delivery-config`, `/delivery-providers`, `/delivery-rates` endpoints + SSE/cache invalidation; unify `createCheckout`, `createOrderFromDraftInTx`, `storefront`, `bot`, and `channel-commerce` fee calculation + `fulfillOrder` tracking; update test cleanup. Verify: `pnpm --filter @hangbong/api --filter @hangbong/worker typecheck && pnpm --filter @hangbong/api --filter @hangbong/worker test`. |
| **Phase 3: Settings → Delivery UI** | `@frontend` | Build TanStack Query hooks + SSE cache sync + `Settings → Delivery` provider/rate/pickup management UI following `DESIGN.md`. Verify scoped web checks + visual light/`.dark`/`375px` audit. |
| **Phase 4: Order Creation, Storefront & Verification** | `@frontend` + `@verifier` | Update `InboxOrderPanel` (persisted provider/rate auto-calc, hide manual input), remove Mini App fake fallback zones and render provider/rate/pickup in `CheckoutModal`, enrich `OrderDetailsDrawer` & `OrderPrintDialog`. Verify full gate: `pnpm typecheck && pnpm lint && pnpm lint:design --strict && pnpm test && pnpm build`. |

---

## Open Decisions Before Implementation

1. **RBAC**: Should Settings → Delivery stay **owner-only** (`settings:payment`), or also allow `manager` via a dedicated `settings:delivery` permission?
2. **Freight payment mode (`pay_to_courier`)**: Include `"Customer pays courier directly"` (`deliveryFeeMinor = 0` on KHQR while tracking carrier/rate) in Phase 1, or keep all rates `included_in_order` initially?
3. **Legacy `delivery_zones`**: Keep `delivery_zones` active as a reusable destination table linked via `delivery_rates.zone_id`, or provide a one-click migration into a `"Custom"` provider?
4. **Staff override & Orders page creation**: Should `allowStaffManualOverride` be toggleable in Settings, and should `/dashboard/orders` expose a `"+ New order"` flow using `createStaffOrder`?
