# HangBong Phase 1 — Telegram Shared Inbox Implementation Plan

**Roadmap Reference:** `docs/roadmap-v2.1.md` (Items #4–#11)  
**Prerequisites:** Builds directly on existing `WsHub` (`/api/v1/ws`), `telegram-outbound` BullMQ worker, `bot/routes.ts` webhook ingress, `media.ts`, and `0007_notifications.sql` conventions.

---

## 1. Database Schema & Migration (`packages/db`)

Create `packages/db/drizzle/0008_inbox.sql` (matching `0007_notifications.sql` idempotent enum/FK/index conventions) and mirror definitions in `packages/db/src/schema.ts` + `packages/db/src/inbox.ts`:

### Enums
- `conversation_channel`: `'telegram'` (extensible to `'messenger'` in Phase 5)
- `conversation_status`: `'open' | 'pending' | 'resolved'`
- `message_direction`: `'inbound' | 'outbound' | 'system'`
- `message_type`: `'text' | 'image' | 'product_card' | 'payment_request' | 'receipt'`
- `message_delivery_status`: `'pending' | 'sent' | 'failed'`

### Tables
1. **`conversations`**: `id`, `store_id`, `customer_id`, `channel`, `external_chat_id`, `status`, `automation_paused_at`, `automation_paused_by`, `last_message_seq`, `last_message_preview`, `last_message_at`, `created_at`, `updated_at`.
   - Indexes: `UNIQUE (store_id, channel, external_chat_id)`, `INDEX (store_id, status, last_message_at DESC, id DESC)`, `INDEX (store_id, customer_id)`.
2. **`messages`**: `id`, `seq bigserial`, `store_id`, `conversation_id`, `direction`, `type`, `body`, `metadata jsonb`, `sender_user_id`, `provider_message_id`, `delivery_status`, `delivery_error`, `created_at`.
   - Indexes: `UNIQUE (seq)`, `INDEX (conversation_id, seq DESC)`, `UNIQUE (conversation_id, direction, provider_message_id) WHERE provider_message_id IS NOT NULL`.
3. **`message_attachments`**: `id`, `store_id`, `message_id`, `object_key` (`private/inbox/<storeId>/<messageId>/...`), `mime_type`, `byte_size`, `telegram_file_id`, `created_at`.
   - Index: `INDEX (message_id)`.
4. **`conversation_reads`**: PK `(conversation_id, user_id)`, `last_read_seq bigint`, `updated_at`.
5. **`quick_replies`**: `id`, `store_id`, `shortcut`, `title`, `body_en`, `body_km`, `created_at`, `updated_at`.
   - Index: `UNIQUE (store_id, shortcut)`.

---

## 2. Shared Contracts & Real-Time Events (`packages/contracts`)

- Add `packages/contracts/src/inbox.ts` (`conversationListQuerySchema`, `messageListQuerySchema`, `sendInboxMessageBodySchema`, `patchConversationBodySchema`, `markConversationReadBodySchema`, `quickReplyBodySchema`, `quickReplyPatchSchema`).
- Extend `WsClientFrame` / `WsServerFrame` in `packages/contracts/src/notifications.ts` with `subscribe_inbox`, `unsubscribe_inbox`, `inbox.message.created`, `inbox.message.status_changed`, and `inbox.conversation.updated`.
- Extend `telegramOutboundJobSchema` in `packages/contracts/src/jobs.ts` with optional `inboxMessageId` and `conversationId`.

---

## 3. API Module, Telegram Hook & Private Media (`apps/api`)

- **Extend `WsHub`** (`ws-hub-pure.ts` / `ws-hub.ts`): add `ws:store:${storeId}:inbox` Redis pub/sub channel with store RBAC verification and `publishInboxEvent(storeId, frame)`.
- **New `apps/api/src/modules/inbox/`** registered in `apps/api/src/app.ts`:
  - `GET /api/v1/stores/:storeId/inbox/conversations`
  - `GET /api/v1/stores/:storeId/inbox/conversations/:conversationId` (includes customer orders & payments sidebar context)
  - `GET /api/v1/stores/:storeId/inbox/conversations/:conversationId/messages` (`cursor` + `afterSeq` resync)
  - `POST /api/v1/stores/:storeId/inbox/conversations/:conversationId/messages` (persists `pending`, pauses bot automation, enqueues `telegram-outbound`, emits WS event)
  - `POST /api/v1/stores/:storeId/inbox/conversations/:conversationId/messages/:messageId/retry`
  - `PATCH /api/v1/stores/:storeId/inbox/conversations/:conversationId` (`status`, `automationPaused`)
  - `POST /api/v1/stores/:storeId/inbox/conversations/:conversationId/read`
  - `POST /api/v1/stores/:storeId/inbox/attachments` & authenticated `GET /api/v1/stores/:storeId/inbox/attachments/:attachmentId` (private R2 prefix, never public `/media/*`)
  - `GET/POST/PATCH/DELETE /api/v1/stores/:storeId/inbox/quick-replies`
  - `GET /api/v1/stores/:storeId/inbox/entry-kit` (reuses `buildProductDeepLink` + store QR payload)
- **Hook `apps/api/src/bot/handlers.ts`**:
  - Persist inbound private text/photo messages on every webhook update, auto-reopen resolved conversations, emit `WsHub` events.
  - Respect `automation_paused_at !== null` (human handover) before running auto-catalog search; store incoming photos privately and still run `ingestSlip` when awaiting payment slip.

---

## 4. Worker Outbound Status Updates (`apps/worker`)

- Update `apps/worker/src/telegram-outbound.ts`: when `inboxMessageId` is present, update `messages` (`sent` + `provider_message_id`, or `failed` + `delivery_error` on permanent/final failure) and publish `inbox.message.status_changed` to `ws:store:${storeId}:inbox`.

---

## 5. Merchant Inbox UI & Navigation (`apps/web`)

- Build `apps/web/app/dashboard/inbox/page.tsx` + `apps/web/components/inbox/` (3-column desktop, split mobile + customer sheet, `use-inbox-socket.ts` with `afterSeq` reconnect backfill, `/` Khmer/English quick replies, handover pause/resume bar, pending/sent/failed retry UI, and bot entry-kit QR modal).
- Add `Inbox` to `apps/web/components/app-sidebar.tsx` with unread badge, and route stores with a connected bot to `/dashboard/inbox` by default.

---

## 6. Verification Gates

- API tests: `inbox-handover.test.ts`, `inbox-isolation.test.ts`, `unit/ws-hub.test.ts`.
- Web tests: `inbox-state.test.ts`.
- Repo checks: `pnpm typecheck && pnpm lint && pnpm lint:design && pnpm --filter @hangbong/api test && pnpm --filter web test`.
