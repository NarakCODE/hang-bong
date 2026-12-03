# HangBong — Store Management MVP (Pre-Launch)

## 1. Context & Problem Statement

Currently, merchants can **create** stores (`POST /api/v1/stores` via `StoreSwitcher`), but store management is incomplete:

1. **Incomplete Store Editing:**
   - `PATCH /api/v1/stores/:storeId` exists, but the `location` field is missing from the dashboard settings form.
   - Updating a store's `slug` invalidates caches, but does not call `syncTelegram(updated)` to update the connected Telegram bot's Mini App button (`/s/${slug}`).
2. **Missing Store Deletion:**
   - There is no API route, database support, or UI flow to delete a store.
   - Because HangBong is **pre-launch (no live clients yet)**, full production safeguards (financial obligation preflight checks, new RBAC permissions, custom error codes, and a multi-store management hub) are out of scope.

### Why Soft Delete (`deleted_at`) Is Still Used Pre-Launch

Even without live merchants, a hard `DELETE FROM stores` will fail at the PostgreSQL layer because:
- `packages/db/src/schema.ts` enforces `ON DELETE RESTRICT` across `orders`, `order_items`, `products`, `stock_reservations`, and `stock_adjustment_logs`.
- `platform_audit_logs` has an immutable trigger (`platform_audit_logs_no_mutation`) that blocks deletes.

Adding a single nullable `deleted_at` column with a partial unique slug index avoids rewriting database constraints while immediately allowing deleted slugs to be reused.

---

## 2. Scope Summary (Pre-Launch MVP vs. Deferred)

| Layer | Build Now (Pre-Launch MVP) | Deferred (Post-Launch) |
|---|---|---|
| **Database** | `stores.deleted_at` + partial unique slug index | `'deleted'` status enum, `deleted_by_user_id`, status index |
| **Contracts & RBAC** | Reuse existing owner-only `settings:payment` permission | Dedicated `settings:store` / `store:delete` permissions, custom error codes |
| **Backend API** | `DELETE /api/v1/stores/:storeId`, `isNull(stores.deletedAt)` filters, `syncTelegram` on slug change | `GET /deletion-check` preflight, currency lock guards, worker updates, audit log writes |
| **Frontend UI** | `Location` input in Settings + owner-only Danger Zone using existing `ConfirmDialog` | Custom logo uploader, blocker modal with links, `/dashboard/stores` hub |

---

## 3. Implementation Architecture

### 3.1 Database (`packages/db`)

1. **New Migration (`packages/db/drizzle/0010_store_soft_delete.sql`):**
   Add `deleted_at` and replace `stores_slug_uidx` with a partial unique index so deleted slugs are freed immediately:
   ```sql
   ALTER TABLE stores ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

   DROP INDEX IF EXISTS stores_slug_uidx;
   CREATE UNIQUE INDEX IF NOT EXISTS stores_slug_active_uidx
     ON stores (slug)
     WHERE deleted_at IS NULL;
   ```
2. **Schema Mirror (`packages/db/src/schema.ts`):**
   - Add `deletedAt: timestamp("deleted_at", { withTimezone: true })` to the `stores` table.
   - Update the `stores` slug unique index to `.where(sql`${table.deletedAt} IS NULL`)`.

---

### 3.2 Backend (`apps/api`)

1. **Route (`apps/api/src/modules/stores/routes.ts`):**
   - Add `DELETE /api/v1/stores/:storeId` guarded by `requireUser` and `requireStoreAccess("settings:payment", { isWrite: true })` (already owner-only and blocks read-only impersonation).
2. **Service (`apps/api/src/modules/stores/service.ts`):**
   - **Fix `updateStoreBasics`:** When `input.slug !== undefined && input.slug !== store.slug`, call `await syncTelegram(updated)` after committing so the bot's Mini App button updates to `/s/${updated.slug}`.
   - **Add `deleteStore(storeId)`:**
     1. Load the active store via `loadStore(storeId)`.
     2. Best-effort webhook teardown: if `store.botTokenEncrypted` is set, decrypt and call `new Api(token).deleteWebhook()`.
     3. Update `stores`: set `deletedAt: new Date()`, `botTokenEncrypted: null`, `webhookSecretHash: null`, and `updatedAt: new Date()`.
     4. Clear caches: `invalidateStoreCache(storeId, store.slug)`, `await invalidateStoreAccess(storeId)`, and `await clearStoreTelegramFileCache(storeId)`.
     5. Return `{ id: storeId, deleted: true }`.
3. **Deleted-Store Query Filters:**
   Add `isNull(stores.deletedAt)` to:
   - `apps/api/src/modules/stores/service.ts` → `listMyStores`, `loadStore`, `loadStoreBySlug`
   - `apps/api/src/middleware/rbac.ts` → `loadMember`
   - `apps/api/src/modules/auth/service.ts` → membership query used by `/auth/me`

   *(Public storefront `/s/[slug]` and Telegram webhooks rely on `loadStoreBySlugCached` / `loadStoreCached`, so they automatically return `404` once filtered.)*

---

### 3.3 Frontend (`apps/web`)

1. **API Action (`apps/web/lib/api/stores.ts`):**
   - Add `deleteStore(storeId: string, call?: ApiCall)` calling `DELETE /api/v1/stores/${requireUuid(storeId)}`.
2. **Provider (`apps/web/components/dashboard/hangbong-provider.tsx`):**
   - Forward `location` in `updateStoreSettings` → `updateStoreBasicsAction` and keep `stores` in sync.
3. **Settings Page (`apps/web/app/dashboard/settings/page.tsx`):**
   - **Edit Form:** Add the `Location` `Input` (`activeStore.location`) into the existing `Store` `SettingsGroup` and wire it into dirty-state tracking, discard, and save.
   - **Danger Zone:** At the bottom of the left column (gated by owner-only `canManageSettings`), add a `Danger zone` `SettingsGroup` with a destructive `"Delete store"` button.
   - **Confirmation Flow:** Reuse `@workspace/ui/components/ui/confirm-dialog`. On confirm:
     1. Call `deleteStore(activeStore.id)`.
     2. Clear the `hb_active_store` cookie (`document.cookie = "hb_active_store=; Path=/; Max-Age=0; SameSite=Lax"`) and call `clearQueryCache()`.
     3. If the user has other stores, navigate to `/dashboard` and call `router.refresh()`; otherwise navigate to `/onboarding`.

---

## 4. Verification Checklist

- [ ] Run `pnpm typecheck && pnpm lint && pnpm lint:design && pnpm test`.
- [ ] Create a store, then edit its name, slug, and location; verify the changes persist and the Telegram Mini App URL updates.
- [ ] Delete the store as the owner and verify:
  - Redirects to `/dashboard` (if another store exists) or `/onboarding` (if none remain).
  - `/s/[slug]` returns `404`.
  - A new store can be created using the same slug immediately.