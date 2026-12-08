# HangBong v2.1 — Phase 0 Repository Audit & Tightened Scope

**Audit Date:** 02 December 2026  
**Status:** Approved for Phase 0 & Pilot Implementation  
**Supersedes:** HangBong Product Enhancement & Strategic Roadmap v2.0

---

## 1. Executive Changes from v2.0 → v2.1

1. **Standardize on existing WebSocket hub (`WsHub`):** Replace all SSE references with `@fastify/websocket` at `/api/v1/ws` (`apps/api/src/modules/notifications/routes.ts` + `apps/api/src/lib/ws-hub.ts`) plus REST cursor backfill.
2. **Trim Pilot P0 from 47 items to 21 items:** Defer `PLT-03` (pricing/quotas), full `reconciliation_cases` engine (`PAY-08`), and heavy team assignment queues (`INB-08`) to P1 until post-pilot demand is validated.
3. **Add Telegram Bot Entry Kit:** Ship shareable `t.me/<bot>?start=p_<slug>` product deep links and store QR cards in Phase 1/2 to bridge Cambodian personal-DM buyers into merchant bots; evaluate **Telegram Business Bot API** alongside Messenger in Phase 5.
4. **Scope Transactional Outbox to financial/order commits:** Use transactional outbox for payment verification and order transitions; keep regular chat replies fast on BullMQ (`apps/worker/src/telegram-outbound.ts`) + `WsHub`.

---

## 2. Phase 0 Gap Register

| Area | Implemented | Partial (Needs Inbox Hookup) | Missing (Net-New for Pilot) | Needs Live Verification |
| :--- | :--- | :--- | :--- | :--- |
| **Inbox** | — | Webhook ingress (`/webhooks/telegram/:storeId`), update deduplication (`bot/update-guard.ts`), `WsHub`, BullMQ outbound (`telegram-outbound.ts`), media pipeline (`media.ts`), customer/order tables, `social-chat` UI prototype | `conversations`, `messages`, `message_attachments`, `conversation_reads`, `quick_replies`, `modules/inbox`, `/dashboard/inbox`, human handover flag, bot entry kit | `/api/v1/ws` reconnect & proxy behavior on VPS + Vercel |
| **Pay** | Dynamic KHQR (`khqr.ts`, `khqr-card.ts`), Bakong client (`bakong.ts`), automated receipts | Slip upload/notify (`notifySlip`), `/s/[slug]` storefront | `payment_requests` (order-optional), inbox KHQR action, `/pay/[token]` status link, `staff_confirmed` vs `provider_verified` UI | Live Bakong Open API polling from worker (`khqr-poller.ts`), digital-goods Telegram Stars policy boundary |
| **Shop & Auto** | Catalog, variants, reservations (`reservation-expiry.ts`), orders, bot/Mini App, channel publishing (`bot/channel.ts`), daily ops summary (`daily-ops-summary.ts`) | Delivery/Cambodia map (`delivery.ts`) | Composer product picker, Telegram product cards, `order_drafts` (catalog + custom quote) | — |
| **Platform** | Onboarding, OAuth/OTP/TOTP/RBAC, CI/CD + rollback workflows | `storeEntitlements` (defer quotas to P1), Khmer i18n | Private chat attachment route, tenant-isolation inbox tests, inbox/poller alerts, tested DB restore drill | Live pre-prod OAuth & staging smoke tests |

---

## 3. Pilot MVP Scope (Phases 0–3, 21 P0 Items)

### Phase 0 — Gate Checks
1. Verify live Bakong KHQR polling (`apps/worker/src/khqr-poller.ts`) from production worker (token refresh, rate limits, MD5 verification latency).
2. Enforce pilot merchant boundary: physical/local-service goods only until `PAY-17` (Telegram Stars) is implemented.
3. Verify `/api/v1/ws` sticky connections/reconnect behavior through VPS reverse proxy + Vercel.

### Phase 1 — Telegram Shared Inbox
4. Add `conversations`, `messages`, `message_attachments`, `conversation_reads`, `quick_replies` (all `store_id`-scoped).
5. Hook `/webhooks/telegram/:storeId` (`bot/handlers.ts`) to persist customer messages, auto-reopen resolved threads, and publish `message.created` / `conversation.updated` via `WsHub`.
6. Human handover (`automation_paused_at` / `handover_mode`): auto-pause bot menu flows on merchant reply with 1-click "Resume bot".
7. Outbound reply lifecycle: persist `pending` → enqueue `telegram-outbound` → update `sent`/`failed` + retry → push `message.status_changed` via `WsHub`.
8. Private chat attachments stored under private R2 prefix and served only via authenticated store-scoped API route (never public `/media/*`).
9. Build `/dashboard/inbox` (3-column desktop, split mobile + customer sheet, cursor pagination, search/status filters, Khmer/English quick replies, customer order/payment sidebar).
10. Bot entry kit: shareable `t.me/<bot>?start=p_<slug>` links and printable/shareable store QR card.
11. Smart default landing: route merchants with a connected bot to `/dashboard/inbox`; otherwise route to channel onboarding.

### Phase 2 — Chat-to-Order & Chat-to-KHQR
12. Composer product picker + Telegram product card sender (cached `file_id`, price, stock, deep link).
13. `order_drafts` (catalog items or custom quotes with server-validated USD/KHR totals) → confirm into existing `modules/orders`.
14. `payment_requests` (order-linked or payment-only) → send KHQR image + expiry card in chat + shareable payment status link → verify via `khqr-poller.ts`.
15. Atomic Bakong verification (transactional outbox + unique provider tx ref) → push `payment.verified` over `WsHub` + insert receipt in conversation timeline.
16. Payments inbox (`pending / verified / expired / review_required`) + screenshot review distinguishing `staff_confirmed` from `provider_verified` with immutable audit note.

### Phase 3 — Pilot Production Readiness
17. Dashboard KPIs: unread/unanswered counts + USD/KHR verified totals kept strictly separate.
18. Cross-tenant isolation tests for conversations, private attachments, WS channel auth, and payment requests.
19. Khmer/English localization and mobile/Telegram WebView QA.
20. Monitoring & alerts on webhook errors, `telegram-outbound` queue lag, `khqr-poller` failures, and WS disconnect spikes.
21. Isolated PostgreSQL backup restore drill + pending payment reconciliation check.

### Deferred to P1 / P2 (Post-Pilot)
- `PLT-03` Subscription quota enforcement & billing tiers
- `INB-08` Full agent assignment queues & `DASH-05` workload metrics
- `INB-11` Internal notes/mentions & `INB-13` voice playback
- `PAY-08` Full `reconciliation_cases` engine, `PAY-12` exports, `PAY-14` partial payments/deposits, `PAY-15` refunds, `PAY-16` COD
- `INB-14` Facebook Page Messenger + **Telegram Business Bot API** research (Phase 5)
- `AUT-09`–`AUT-12` Broadcasts & AI drafting/translation (Phase 6)
