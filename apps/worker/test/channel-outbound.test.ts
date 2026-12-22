import assert from "node:assert/strict"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { describe, it } from "node:test"
import { UnrecoverableError } from "bullmq"
import { GrammyError } from "grammy"

import { BOT_ICON_REGISTRY } from "@hangbong/contracts"

import {
  WorkerOutboundRegistry,
  buildStatusChangedFrame,
  buildSweepOutboundJobId,
  buildTelegramReplyMarkup,
  classifyTelegramOutboundError,
  computeOutboundBackoffMs,
  extractMediaKeyFromStoredUrl,
  type WorkerOutboundAdapter,
} from "../src/channel-outbound-pure.js"
import {
  isStoreScopedPrivateInboxKey,
  readMediaObject,
  readPrivateMedia,
  uploadPrivateMedia,
} from "../src/media.js"

function makeGrammyError(
  code: number,
  description: string,
  retryAfter?: number
): GrammyError {
  return new GrammyError(
    description,
    {
      ok: false,
      error_code: code,
      description,
      ...(retryAfter !== undefined ? { parameters: { retry_after: retryAfter } } : {}),
    },
    "sendMessage",
    {}
  )
}

describe("worker channel-outbound pure helpers", () => {
  it("deterministically rejects unsupported providers in WorkerOutboundRegistry", () => {
    const registry = new WorkerOutboundRegistry()
    const telegramStub: WorkerOutboundAdapter = {
      provider: "telegram",
      send: async () => ({ providerMessageId: "1", acceptedAt: new Date() }),
    }
    registry.register(telegramStub)

    assert.equal(registry.has("telegram"), true)
    assert.equal(registry.get("telegram"), telegramStub)
    for (const unsupported of ["messenger", "instagram", "whatsapp"] as const) {
      assert.equal(registry.has(unsupported), false)
      assert.throws(
        () => registry.get(unsupported),
        (err: unknown) =>
          err instanceof UnrecoverableError &&
          err.message.includes("CHANNEL_UNSUPPORTED")
      )
    }
  })

  it("classifies 429, 401, 403/400 blocked, 5xx, and ambiguous post-dispatch timeouts", () => {
    const rate = classifyTelegramOutboundError(
      makeGrammyError(429, "Too Many Requests", 7),
      true
    )
    assert.equal(rate.outcome, "rate_limited")
    assert.equal(rate.retryAfterSeconds, 7)
    assert.equal(rate.unrecoverable, false)

    const revoked = classifyTelegramOutboundError(
      makeGrammyError(401, "Unauthorized"),
      true
    )
    assert.equal(revoked.outcome, "reauth_required")
    assert.equal(revoked.errorCode, "TOKEN_REVOKED")
    assert.equal(revoked.unrecoverable, true)

    const blocked403 = classifyTelegramOutboundError(
      makeGrammyError(403, "Forbidden: bot was blocked by the user"),
      true
    )
    assert.equal(blocked403.outcome, "blocked")
    assert.equal(blocked403.errorCode, "CHANNEL_POLICY_BLOCKED")
    assert.equal(blocked403.unrecoverable, true)

    const blocked400 = classifyTelegramOutboundError(
      makeGrammyError(400, "Bad Request: chat not found"),
      true
    )
    assert.equal(blocked400.outcome, "blocked")
    assert.equal(blocked400.unrecoverable, true)

    const badReq400 = classifyTelegramOutboundError(
      makeGrammyError(400, "Bad Request: message text is empty"),
      true
    )
    assert.equal(badReq400.outcome, "failed")
    assert.equal(badReq400.unrecoverable, true)

    const server502 = classifyTelegramOutboundError(
      makeGrammyError(502, "Bad Gateway"),
      true
    )
    assert.equal(server502.outcome, "transient")
    assert.equal(server502.unrecoverable, false)

    const timeoutErr = new Error("The operation was aborted due to timeout")
    timeoutErr.name = "TimeoutError"
    const ambiguous = classifyTelegramOutboundError(timeoutErr, true)
    assert.equal(ambiguous.outcome, "unknown")
    assert.equal(ambiguous.errorCode, "AMBIGUOUS_TIMEOUT")
    assert.equal(ambiguous.unrecoverable, true)

    const preDispatch = classifyTelegramOutboundError(
      new Error("connect ECONNREFUSED 127.0.0.1:443"),
      false
    )
    assert.equal(preDispatch.outcome, "transient")
    assert.equal(preDispatch.unrecoverable, false)
  })

  it("computes bounded exponential backoff with jitter", () => {
    assert.equal(computeOutboundBackoffMs(0, () => 0), 750)
    assert.equal(computeOutboundBackoffMs(0, () => 1), 1250)
    assert.equal(computeOutboundBackoffMs(2, () => 0.5), 4000)
    assert.ok(computeOutboundBackoffMs(12, () => 0.5) <= 60_000)
  })

  it("extracts media keys from r2 and /media URLs without photoBase64", () => {
    assert.equal(
      extractMediaKeyFromStoredUrl("r2:stores/s1/products/item.jpg"),
      "stores/s1/products/item.jpg"
    )
    assert.equal(
      extractMediaKeyFromStoredUrl("https://api.example.com/media/stores/s1/qr.png"),
      "stores/s1/qr.png"
    )
    assert.equal(
      extractMediaKeyFromStoredUrl("/media/stores/s1/qr.png?v=1"),
      "stores/s1/qr.png"
    )
    assert.equal(extractMediaKeyFromStoredUrl("https://cdn.example.com/img.png"), null)
  })

  it("reads and writes private/public media via objectKey without photoBase64", async () => {
    const prevCwd = process.cwd()
    const tempDir = await mkdtemp(join(tmpdir(), "hb-worker-ch-media-"))
    try {
      process.chdir(tempDir)
      const privateKey = "private/inbox/11111111-1111-4111-8111-111111111111/test.jpg"
      await uploadPrivateMedia(privateKey, Buffer.from("img-bytes"), "image/jpeg", {
        localRoot: join(tempDir, "var/media"),
      })
      const loadedPrivate = await readPrivateMedia(privateKey)
      assert.deepEqual(loadedPrivate, Buffer.from("img-bytes"))

      const publicKey = "stores/11111111-1111-4111-8111-111111111111/products/p1.png"
      const fullPublic = join(tempDir, "var/media", publicKey)
      await mkdir(dirname(fullPublic), { recursive: true })
      await writeFile(fullPublic, Buffer.from("prod-bytes"))
      const loadedPublic = await readMediaObject(publicKey)
      assert.deepEqual(loadedPublic, Buffer.from("prod-bytes"))
    } finally {
      process.chdir(prevCwd)
      await rm(tempDir, { recursive: true, force: true })
    }
  })

  it("builds status_changed frames for unknown and blocked outcomes", () => {
    const frame = buildStatusChangedFrame({
      storeId: "11111111-1111-4111-8111-111111111111",
      conversationId: "22222222-2222-4222-8222-222222222222",
      messageId: "33333333-3333-4333-8333-333333333333",
      deliveryStatus: "unknown",
      providerMessageId: null,
      deliveryError: "Delivery timed out after dispatch; confirm before retrying",
    })
    assert.equal(frame.type, "inbox.message.status_changed")
    assert.equal(frame.deliveryStatus, "unknown")
  })

  it("enforces store-scoped private/inbox prefix and builds bucketed sweep jobIds", () => {
    const storeId = "11111111-1111-4111-8111-111111111111"
    const otherStoreId = "22222222-2222-4222-8222-222222222222"
    assert.equal(
      isStoreScopedPrivateInboxKey(storeId, `private/inbox/${storeId}/a.jpg`),
      true
    )
    assert.equal(
      isStoreScopedPrivateInboxKey(storeId, `private/inbox/${otherStoreId}/a.jpg`),
      false
    )
    assert.equal(
      isStoreScopedPrivateInboxKey(storeId, `private/inbox/${storeId}/../other.jpg`),
      false
    )
    assert.equal(
      isStoreScopedPrivateInboxKey(storeId, `stores/${storeId}/public.jpg`),
      false
    )

    const outboxId = "33333333-3333-4333-8333-333333333333"
    const bucket1 = buildSweepOutboundJobId(outboxId, 40_000, 20_000)
    const bucket2 = buildSweepOutboundJobId(outboxId, 60_000, 20_000)
    assert.equal(bucket1, `outbox:${outboxId}:sweep:2`)
    assert.equal(bucket2, `outbox:${outboxId}:sweep:3`)
    assert.notEqual(bucket1, bucket2)
  })

  it("builds Telegram inline keyboard markup for callback rows and URL buttons", () => {
    assert.equal(buildTelegramReplyMarkup({}), undefined)
    assert.deepEqual(
      buildTelegramReplyMarkup({
        replyCallbackRows: [[{ text: "🛍 Iced Latte", data: "p:prod-1" }]],
        replyUrlButtons: [{ text: "Open", url: "https://t.me/shop?start=1" }],
      }),
      {
        inline_keyboard: [
          [{ text: "🛍 Iced Latte", callback_data: "p:prod-1" }],
          [{ text: "Open", url: "https://t.me/shop?start=1" }],
        ],
      }
    )

    const withIcon = buildTelegramReplyMarkup({
      replyUrlButtons: [
        { text: "View item", url: "https://t.me/shop?start=1", iconKey: "catalog" },
      ],
    })
    assert.equal(withIcon?.inline_keyboard[0]?.[0]?.text, "View item")
    assert.ok(
      typeof (withIcon?.inline_keyboard[0]?.[0] as { icon_custom_emoji_id?: string })
        ?.icon_custom_emoji_id === "string"
    )
  })

  it("supports https webAppUrl buttons, rejects unsafe URLs, and maps icon/iconKey and style", () => {
    const markup = buildTelegramReplyMarkup({
      replyCallbackRows: [
        [
          {
            text: "View menu",
            webAppUrl: "https://shop.example.com/s/demo",
            style: "primary",
          },
          {
            text: "Open store",
            webAppUrl: "https://shop.example.com/s/demo?product=1",
            icon: "catalog",
            style: "primary",
          },
        ],
        [
          { text: "End AI chat", data: "sup:end", icon: "cross" },
          { text: "Talk to human", data: "sup:human", icon: "profile" },
          {
            text: "IconKey wins",
            data: "m:1",
            iconKey: "catalog",
            icon: "profile",
          },
        ],
      ],
      replyUrlButtons: [
        { text: "Help", url: "https://t.me/shop_support", icon: "profile" },
      ],
    })

    assert.deepEqual(markup, {
      inline_keyboard: [
        [
          { text: "View menu", web_app: { url: "https://shop.example.com/s/demo" } },
          {
            text: "Open store",
            web_app: { url: "https://shop.example.com/s/demo?product=1" },
            icon_custom_emoji_id: BOT_ICON_REGISTRY.catalog.id,
            style: "primary",
          },
        ],
        [
          {
            text: "End AI chat",
            callback_data: "sup:end",
            icon_custom_emoji_id: BOT_ICON_REGISTRY.cross.id,
          },
          {
            text: "Talk to human",
            callback_data: "sup:human",
            icon_custom_emoji_id: BOT_ICON_REGISTRY.profile.id,
          },
          {
            text: "IconKey wins",
            callback_data: "m:1",
            icon_custom_emoji_id: BOT_ICON_REGISTRY.catalog.id,
          },
        ],
        [
          {
            text: "Help",
            url: "https://t.me/shop_support",
            icon_custom_emoji_id: BOT_ICON_REGISTRY.profile.id,
          },
        ],
      ],
    })

    assert.equal(
      buildTelegramReplyMarkup({
        replyCallbackRows: [
          [
            { text: "HTTP", webAppUrl: "http://shop.example.com/s/demo" },
            { text: "JS", webAppUrl: "javascript:alert(1)" },
            { text: "LeadWS", webAppUrl: " https://shop.example.com/s/demo" },
            { text: "InnerWS", webAppUrl: "https://shop.example.com/s/my shop" },
            { text: "Bad", webAppUrl: "not-a-url" },
            { text: "Empty", webAppUrl: "" },
          ],
        ],
      }),
      undefined
    )
  })
})
