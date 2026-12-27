import assert from "node:assert/strict"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { describe, it } from "node:test"

process.env.REDIS_URL ??= "redis://127.0.0.1:6379"

import {
  computeMessagingWindowState,
  type OutboundDispatchContext,
} from "@hangbong/db"

import {
  MetaSendApiError,
  MessengerOutboundAdapter,
  buildMessengerSendPayload,
  classifyMessengerOutboundError,
} from "../src/messenger-outbound.js"

const STORE_ID = "11111111-1111-4111-8111-111111111111"
const CONNECTION_ID = "22222222-2222-4222-8222-222222222222"
const CONV_ID = "33333333-3333-4333-8333-333333333333"
const MSG_ID = "44444444-4444-4444-8444-444444444444"
const CONTACT_ID = "55555555-5555-4555-8555-555555555555"

function makeContext(
  msgOverrides: Record<string, unknown> = {},
  convOverrides: Record<string, unknown> = {},
  attachments: Array<Record<string, unknown>> = []
): OutboundDispatchContext {
  return {
    message: {
      id: MSG_ID,
      storeId: STORE_ID,
      conversationId: CONV_ID,
      type: "text",
      body: "Hello from store",
      mediaUrl: null,
      mediaMimeType: null,
      metadata: {},
      status: "queued",
      attempts: 0,
      ...msgOverrides,
    },
    attachments,
    conversation: {
      id: CONV_ID,
      storeId: STORE_ID,
      provider: "messenger",
      connectionId: CONNECTION_ID,
      contactId: CONTACT_ID,
      externalThreadId: "psid-customer-1",
      policyWindowExpiresAt: new Date(Date.now() + 3_600_000),
      ...convOverrides,
    },
    connection: {
      id: CONNECTION_ID,
      storeId: STORE_ID,
      provider: "messenger",
      externalAccountId: "page-100",
      status: "active",
      capabilities: {},
    },
  } as unknown as OutboundDispatchContext
}

describe("messenger outbound error classification, payloads & 24h window", () => {
  it("classifies Graph 190 as reauth_required, 10/2018278/551 as blocked, 4/17/32/613/429 as rate_limited, and post-dispatch timeout as unknown", () => {
    const authErr = classifyMessengerOutboundError(
      new MetaSendApiError(401, 190, 463, null, "Token expired"),
      false
    )
    assert.equal(authErr.outcome, "reauth_required")
    assert.equal(authErr.unrecoverable, true)

    for (const code of [10, 2018278, 551]) {
      const blocked = classifyMessengerOutboundError(
        new MetaSendApiError(400, code, null, null, "Outside window"),
        false
      )
      assert.equal(blocked.outcome, "blocked")
      assert.equal(blocked.unrecoverable, true)
    }

    for (const code of [4, 17, 32, 613]) {
      const rl = classifyMessengerOutboundError(
        new MetaSendApiError(429, code, null, 15, "Rate limit"),
        false
      )
      assert.equal(rl.outcome, "rate_limited")
      assert.equal(rl.retryAfterSeconds, 15)
      assert.equal(rl.unrecoverable, false)
    }

    const timeoutPreDispatch = classifyMessengerOutboundError(
      new Error("ETIMEDOUT connecting to graph.facebook.com"),
      false
    )
    assert.equal(timeoutPreDispatch.outcome, "transient")
    assert.equal(timeoutPreDispatch.unrecoverable, false)

    const timeoutPostDispatch = classifyMessengerOutboundError(
      new Error("UND_ERR_HEADERS_TIMEOUT"),
      true
    )
    assert.equal(timeoutPostDispatch.outcome, "unknown")
    assert.equal(timeoutPostDispatch.unrecoverable, true)
  })

  it("builds generic template payload for product_card and button template for payment_request", () => {
    const productPayload = buildMessengerSendPayload(
      makeContext({
        type: "product_card",
        body: "Matcha Latte",
        metadata: {
          name: "Matcha Latte",
          priceLabel: "$4.50",
          imageUrl: "https://cdn.hangbong.test/matcha.jpg",
          deepLink: "https://app.hangbong.test/s/demo/p/1",
        },
      })
    )
    assert.deepEqual(productPayload, {
      recipient: { id: "psid-customer-1" },
      messaging_type: "RESPONSE",
      message: {
        metadata: JSON.stringify({ hbMsgId: MSG_ID }),
        attachment: {
          type: "template",
          payload: {
            template_type: "generic",
            elements: [
              {
                title: "Matcha Latte",
                subtitle: "$4.50",
                image_url: "https://cdn.hangbong.test/matcha.jpg",
                buttons: [
                  {
                    type: "web_url",
                    url: "https://app.hangbong.test/s/demo/p/1",
                    title: "View item",
                  },
                ],
              },
            ],
          },
        },
      },
    })

    const paymentPayload = buildMessengerSendPayload(
      makeContext({
        type: "payment_request",
        body: "Please pay $12.00",
        metadata: {
          replyUrlButtons: [
            { text: "Pay Now", url: "https://app.hangbong.test/pay/tok123" },
          ],
        },
      })
    )
    assert.deepEqual(paymentPayload, {
      recipient: { id: "psid-customer-1" },
      messaging_type: "RESPONSE",
      message: {
        metadata: JSON.stringify({ hbMsgId: MSG_ID }),
        attachment: {
          type: "template",
          payload: {
            template_type: "button",
            text: "Please pay $12.00",
            buttons: [
              {
                type: "web_url",
                url: "https://app.hangbong.test/pay/tok123",
                title: "Pay Now",
              },
            ],
          },
        },
      },
    })
  })

  it("uploads private store-scoped image via multipart formdata without exposing local/R2 URLs", async () => {
    const objectKey = `private/inbox/${STORE_ID}/${CONV_ID}/sample.png`
    const fullPath = resolve(process.cwd(), "var/media", objectKey)
    await mkdir(dirname(fullPath), { recursive: true })
    await writeFile(fullPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))

    let capturedBody: unknown = null
    let capturedAuth: string | null = null

    const adapter = new MessengerOutboundAdapter({
      graphVersion: "v21.0",
      fetchImpl: async (_url, init) => {
        capturedBody = init?.body
        capturedAuth = (init?.headers as Record<string, string>)?.authorization ?? null
        return new Response(JSON.stringify({ message_id: "mid.sent.img" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      },
    })

    try {
      const result = await adapter.send({
        context: makeContext(
          {
            type: "image",
            body: null,
          },
          {},
          [{ objectKey, mimeType: "image/png" }]
        ),
        accessToken: "page-access-token",
      })
      assert.equal(result.providerMessageId, "mid.sent.img")
      assert.equal(capturedAuth, "Bearer page-access-token")
      assert.equal(capturedBody instanceof FormData, true)
      const form = capturedBody as FormData
      assert.equal(JSON.parse(String(form.get("recipient"))).id, "psid-customer-1")
      const msgJson = JSON.parse(String(form.get("message")))
      assert.equal(msgJson.attachment.type, "image")
      assert.deepEqual(JSON.parse(msgJson.metadata), { hbMsgId: MSG_ID })
      assert.ok(form.get("filedata") instanceof Blob)
    } finally {
      await rm(fullPath, { force: true })
    }
  })

  it("computes Messenger 24h messaging window open, closing_soon, and closed states", () => {
    const now = new Date("2026-12-04T12:00:00.000Z")
    assert.equal(
      computeMessagingWindowState(
        "messenger",
        new Date("2026-12-04T20:00:00.000Z"),
        now
      ).status,
      "open"
    )
    assert.equal(
      computeMessagingWindowState(
        "messenger",
        new Date("2026-12-04T13:00:00.000Z"),
        now
      ).status,
      "closing_soon"
    )
    assert.equal(
      computeMessagingWindowState(
        "messenger",
        new Date("2026-12-04T11:59:59.000Z"),
        now
      ).status,
      "closed"
    )
    assert.equal(
      computeMessagingWindowState("messenger", null, now).status,
      "unknown"
    )
  })

  it("dispatches Instagram DMs to /{igAccountId}/messages, caps text at 1000 chars, and uses URL attachments for KHQR", async () => {
    const requests: Array<{ url: string; body: Record<string, unknown> }> = []
    const adapter = new MessengerOutboundAdapter({
      provider: "instagram",
      graphVersion: "v21.0",
      fetchImpl: async (url, init) => {
        requests.push({
          url,
          body: JSON.parse(String(init.body ?? "{}")) as Record<string, unknown>,
        })
        return new Response(JSON.stringify({ message_id: "ig.mid.sent" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      },
    })

    const baseCtx = makeContext(
      { type: "text", body: "a".repeat(1200) },
      { provider: "instagram", externalThreadId: "igsid-99" }
    )
    baseCtx.connection.provider = "instagram"
    baseCtx.connection.externalAccountId = "ig-acct-777"

    const res = await adapter.send({
      context: baseCtx,
      accessToken: "ig-page-token",
    })
    assert.equal(res.providerMessageId, "ig.mid.sent")
    assert.equal(
      requests[0]?.url,
      "https://graph.facebook.com/v21.0/ig-acct-777/messages"
    )
    assert.equal(
      ((requests[0]?.body.message as { text?: string }).text ?? "").length,
      1000
    )

    const paymentCtx = makeContext(
      {
        type: "payment_request",
        body: "Pay $9.00",
        metadata: {
          khqrImageUrl: "https://cdn.hangbong.test/qr.png",
          replyUrlButtons: [
            { text: "Pay now", url: "https://app.hangbong.test/pay/tok99" },
          ],
        },
      },
      { provider: "instagram", externalThreadId: "igsid-99" }
    )
    paymentCtx.connection.provider = "instagram"
    paymentCtx.connection.externalAccountId = "ig-acct-777"

    await adapter.send({
      context: paymentCtx,
      accessToken: "ig-page-token",
    })
    assert.equal(requests.length, 3)
    assert.deepEqual(
      (requests[1]?.body.message as { attachment?: unknown }).attachment,
      {
        type: "image",
        payload: { url: "https://cdn.hangbong.test/qr.png", is_reusable: true },
      }
    )

    const igErr = classifyMessengerOutboundError(
      new MetaSendApiError(400, 2018278, null, null, "Outside window"),
      false,
      "instagram"
    )
    assert.equal(igErr.outcome, "blocked")
    assert.match(igErr.errorMessage, /Instagram/)
  })
})
