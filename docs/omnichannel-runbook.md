# HangBong Omnichannel Messaging — Rollout, Migration & Rollback Runbook

## 1. Architecture Summary

- **Providers:** `telegram` (GA via adapter), `messenger` (feature-flagged behind `OMNICHANNEL_MESSENGER_ENABLED`, gated by Meta App Review), `instagram` & `whatsapp` (extension points only; deterministically rejected with `CHANNEL_UNSUPPORTED`).
- **Realtime transport:** Existing Fastify SSE (`realtimeHub` + Redis Streams `sse:store:{storeId}:log`). No secondary WebSocket stack.
- **Payment isolation:** `khqr-poller`, `payway-reconcile`, and `reservation-expiry` workers run independently of `channel-inbound` and `channel-outbound`. Public `/pay/:token` payment verification continues even if a Messenger 24h messaging window closes.

## 2. Database Migration & Backfill Sequence

Migration `packages/db/drizzle/0015_omnichannel_foundation.sql` is additive, idempotent, and non-destructive. Existing `stores.bot_*`, `customers.telegram_user_id`, and `conversations.external_chat_id` columns remain populated and readable during rollout.

1. Run schema migration (uses `pg_advisory_lock`):
   ```bash
   pnpm --filter @hangbong/db db:migrate:prod
   ```
2. Dry-run ambiguity & estimate check:
   ```bash
   pnpm --filter @hangbong/db db:backfill:channels -- --dry-run
   ```
   Aborts non-zero if any active store has duplicate `bot_id` or `bot_token_encrypted IS NOT NULL AND bot_id IS NULL`.
3. Execute restartable batched backfill (keyset batches of 500) + parity verification:
   ```bash
   pnpm --filter @hangbong/db db:backfill:channels -- --batch-size=500
   ```
4. Re-verify parity anytime:
   ```bash
   pnpm --filter @hangbong/db db:backfill:channels -- --verify-only
   ```

## 3. Feature-Flag Rollout Sequence

All omnichannel flags default to `false` across API and worker:

1. **Stage 1 — Telegram durable outbound:** Set `OMNICHANNEL_TELEGRAM_ADAPTER_ENABLED=true` on API + worker. Verify `channel-outbound` worker leases, rate limits (`25/s`), `401 -> reauth_required`, and ambiguous timeout -> `unknown`.
2. **Stage 2 — Telegram durable inbound:** Set `OMNICHANNEL_DURABLE_INBOUND_ENABLED=true` on API + worker. Interactive `callback_query`, slash commands, and `botstate` flows remain on the fast webhook lane; customer messages/media persist to `inbound_events` before `200` and download off-webhook in `channel-inbound`.
3. **Stage 3 — Facebook Messenger (test stores / after Meta approval):**
   - Configure `META_APP_ID`, `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`, `META_OAUTH_REDIRECT_URI`, and `META_GRAPH_API_VERSION`.
   - Verify Meta webhook subscription (`GET/POST /webhooks/messenger`) and Business Login OAuth (`pages_messaging`, `pages_show_list`, `pages_manage_metadata`).
   - Enable `OMNICHANNEL_MESSENGER_ENABLED=true` in staging/authorized test stores first, then production once Meta App Review + Advanced Access are approved.

## 4. Instant Rollback Procedure

- **Do NOT drop `0015` tables or restore database snapshots over paid orders.**
- To revert Messenger immediately: set `OMNICHANNEL_MESSENGER_ENABLED=false` and restart API/worker.
- To revert Telegram to the legacy inline/Grammy path immediately: set `OMNICHANNEL_TELEGRAM_ADAPTER_ENABLED=false` and `OMNICHANNEL_DURABLE_INBOUND_ENABLED=false`. Legacy dual-written `stores.bot_*`, `conversations.external_chat_id`, and `customers.telegram_user_id` remain intact.
- Pending `message_outbox` rows whose send state is ambiguous (`unknown`) are never auto-replayed; merchants retry manually with an explicit duplicate-delivery warning.

## 5. Credential Key Rotation (`channel_credentials`)

- Legacy v1 ciphertexts (`encryptSecret`) remain unprefixed AES-256-GCM under `MASTER_ENCRYPTION_KEY`.
- Versioned channel credentials (`encryptSecretWithVersion`) emit `v2:<keyVersion>:<base64>`.
- To rotate: set `MASTER_ENCRYPTION_KEY_V2=<32-byte-hex-or-base64>` and `MASTER_ENCRYPTION_KEY_VERSION=2` while keeping `MASTER_ENCRYPTION_KEY` (v1) configured until all existing `key_version=1` rows are re-encrypted.
