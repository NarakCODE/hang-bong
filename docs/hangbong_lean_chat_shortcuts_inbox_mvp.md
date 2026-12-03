# HangBong — Lean Telegram Chat & Shortcuts Inbox (MVP)

## 1. Product Vision & Scope

HangBong's shared inbox is **not** a bloated omnichannel CRM. It is a fast, lightweight Telegram chat workspace embedded directly inside the merchant control panel so store owners and counter staff can stay in one place—answering customer questions, taking manual orders, and settling payments via Bakong KHQR without switching between personal Telegram apps.

### In-Scope for MVP
- **Real-time 1-on-1 Telegram chat sync** (text and photos) via webhooks and WebSockets (`ws-hub.ts`).
- **Noise-filtered database storage** so bot menu clicks do not bloat the database or clutter the inbox.
- **Commerce-native slash commands & shortcuts** (`/khqr`, `/item`, bilingual Khmer/English quick replies).
- **Clean Bot-to-Human handover** with automatic return-to-bot timeout.
- **Tier-based retention & media lifecycle rules** to keep database and object storage costs predictable.

### Out-of-Scope for MVP
- Group chat / channel syncing.
- Historical message backfill (Telegram Bot API does not support fetching messages prior to webhook capture).
- Voice notes, video, stickers, or complex multi-agent routing rules.

---

## 2. Architecture: Keeping the Database Lean

Because Telegram does not provide a history API for bots, HangBong must persist messages as webhooks arrive. To prevent unbounded database and storage growth, the MVP enforces four guardrails:

### A. Filter Bot UI Noise Before Writing to DB
In `apps/api/src/bot/handlers.ts` (`capturePrivateInboundMessage`), skip persisting mechanical bot navigation so only real human conversation is stored:
1. **Ignore slash commands:** Skip messages where `text.startsWith("/")` (e.g., `/start`, `/cart`, `/orders`).
2. **Ignore persistent keyboard taps:** Check `resolvePersistentActionFromText(store.botUiConfigJson, text)` before calling `recordInboundMessage`.
3. **Ignore catalog search inputs:** Skip text messages when `screen.awaitingSearch` is active, unless the conversation is already in human-handover mode.

### B. Decouple Chat Media from Payment Slips
Photos are the primary driver of storage cost (~150–400 KB per normalized JPEG).
- **Separate storage prefixes:**
  - Casual chat photos: `private/inbox/{storeId}/{uuid}.jpg`
  - Verified payment slips: `private/slips/{storeId}/{uuid}.jpg`
- **Bucket lifecycle policy:** Auto-expire `private/inbox/*` objects after **30–90 days** to cap storage costs, while keeping `private/slips/*` intact for financial audits.
- **Fallback:** Keep `telegramFileId` stored on the message record if you later prefer on-demand proxying for casual images.

### C. Tier-Based Retention Policy (Nightly Worker Job)
Run a scheduled nightly cleanup job in `Dockerfile.worker` to prune expired message rows in small batches. This keeps the database fast while creating a natural upgrade path across HangBong's plans:

| Plan | Price | Chat History Retention | Inbox Features |
| :--- | :--- | :--- | :--- |
| **Starter** | $0 / mo | 14–30 days (or latest 100 msgs/thread) | Basic live chat & manual replies |
| **Pro** | $24 / mo | 90 days | Full slash commands (`/khqr`, `/item`) & bilingual snippets |
| **Multi-branch** | $65 / mo | 12 months | Full history, branch-aware stock shortcuts, & team audit trail |

### D. Fast Indexing & Pagination
- **Messages table index:** Composite index on `(conversation_id, created_at DESC, id DESC)`.
- **Thread loading:** Load only the newest **30 messages** per open conversation using cursor pagination.
- **Sidebar performance:** Store denormalized summary fields (`last_message_preview`, `last_message_at`, `unread_count`, `handover_mode`) directly on the `conversations` table so the inbox list never scans the `messages` table.

---

## 3. Bot-to-Human Handover Flow

Prevent the automated bot and human staff from talking over each other:

1. **Bot Mode (Default):** `shouldRunBotAutomation()` returns `true`. Customers browse the catalog, tap menus, and check out normally.
2. **Staff Takeover:** When a merchant or cashier sends a reply from the HangBong web inbox, the conversation switches to **Human Mode** (`handover_mode = "human"`, `handover_expires_at = now + 45m`).
3. **Paused Automation:** While in Human Mode, incoming customer text messages are saved to the inbox and pushed over WebSockets, but the bot does not trigger catalog search or automated replies.
4. **Auto-Return to Bot:** The conversation automatically returns to Bot Mode when either:
   - Staff click **Resolve / Return to Bot**, or
   - `handover_expires_at` passes with no staff activity.
5. **Webhook Guard Fix (`update-guard.ts`):** Ensure regular text messages in Human Mode are **not** dropped by the `1_000 ms` debounce timer or out-of-order checks, so rapid-fire customer texts always reach `recordInboundMessage`.

---

## 4. Commerce-Native Shortcuts & Commands

Give counter staff keyboard-first speed inside the web inbox composer:

| Command | Action | Store Owner Benefit |
| :--- | :--- | :--- |
| `/khqr <amount> [note]` | Generates a dynamic Bakong KHQR and sends the QR card straight into the Telegram chat. | Close custom or chat-based orders in seconds with automated ABA, ACLEDA, & Wing verification. |
| `/item <query>` | Searches catalog and sends a product card with live branch stock and a quick-buy button. | Answer "Do you have this in stock?" without leaving the chat. |
| `/order <ref>` | Pulls order status and sends a clean bilingual summary or receipt to the customer. | Instant support for delivery or pickup inquiries. |
| `/km` / `/en` | Inserts saved Khmer or English canned replies (e.g., store hours, BKK1 location, delivery fee). | Consistent bilingual replies with one keystroke. |

---

## 5. Real-Time Delivery

- **WebSockets (`apps/api/src/lib/ws-hub.ts`):** Emit `inbox.message.created` and `inbox.conversation.updated` whenever a message is persisted so all open merchant tabs stay in sync.
- **Counter Reliability (Optional Phase 2):** Pair WebSockets with Firebase Cloud Messaging (FCM) so locked counter tablets still chime when a customer messages or pays.

---

## 6. MVP Implementation Checklist

- [ ] **Filter noise in `apps/api/src/bot/handlers.ts`:** Skip `/commands` and persistent keyboard actions in `capturePrivateInboundMessage`.
- [ ] **Protect rapid messages in `apps/api/src/bot/update-guard.ts`:** Bypass debounce for human-handover text messages.
- [ ] **Separate media prefixes in `apps/api/src/lib/media.ts`:** Route casual chat photos to `private/inbox/` with a bucket lifecycle rule.
- [ ] **Add nightly retention job in `Dockerfile.worker`:** Prune expired messages based on store plan tier.
- [ ] **Ship composer shortcuts in `apps/web`:** Wire `/khqr`, `/item`, and bilingual canned replies into the inbox input bar.