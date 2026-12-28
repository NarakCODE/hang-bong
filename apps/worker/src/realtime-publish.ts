import type { WsServerFrame } from "@hangbong/contracts"

import { redis } from "./redis.js"
import { storeInboxChannel } from "./telegram-outbound-pure.js"

const SSE_STREAM_MAX_LEN = 1_000
const SSE_STREAM_TTL_SECONDS = 3_600

const PUBLISH_WORKER_INBOX_LUA = `
local streamId = redis.call('XADD', KEYS[1], 'MAXLEN', '~', ARGV[1], '*', 'payload', ARGV[3])
redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2]))
local envelope = '{"id":"' .. streamId .. '","frame":' .. ARGV[3] .. '}'
redis.call('PUBLISH', KEYS[2], envelope)
redis.call('PUBLISH', KEYS[3], ARGV[3])
if KEYS[4] and KEYS[4] ~= '' and ARGV[4] and ARGV[4] ~= '' then
  redis.call('PUBLISH', KEYS[4], ARGV[4])
end
return streamId
`

export type WorkerInboxFrame = Extract<
  WsServerFrame,
  {
    type:
      | "inbox.message.created"
      | "inbox.message.status_changed"
      | "inbox.conversation.updated"
      | "inbox.unread_count"
      | "payment.verified"
      | "inbox.payment_request.updated"
      | "channel.connection.updated"
      | "live.comment.captured"
      | "live.session.updated"
  }
>

export async function publishWorkerInboxFrame(
  storeId: string,
  frame: WorkerInboxFrame
): Promise<void> {
  const frameJson = JSON.stringify(frame)
  const streamKey = `sse:store:${storeId}:log`
  const sseChannel = `sse:store:${storeId}:inbox`
  const wsChannel = storeInboxChannel(storeId)

  const payPayload =
    frame.type === "payment.verified" ||
    frame.type === "inbox.payment_request.updated"
      ? JSON.stringify({
          type: "payment.status_changed",
          publicToken: frame.paymentRequest.publicToken,
          status: frame.paymentRequest.status,
          verifiedAt: frame.paymentRequest.verifiedAt,
          verificationSource: frame.paymentRequest.verificationSource,
          providerTxRef: frame.paymentRequest.providerTxRef,
          updatedAt: frame.paymentRequest.updatedAt,
        })
      : ""
  const payChannel =
    frame.type === "payment.verified" ||
    frame.type === "inbox.payment_request.updated"
      ? `sse:pay:${frame.paymentRequest.publicToken}`
      : ""

  if (typeof redis.eval === "function") {
    try {
      await redis.eval(
        PUBLISH_WORKER_INBOX_LUA,
        4,
        streamKey,
        sseChannel,
        wsChannel,
        payChannel,
        String(SSE_STREAM_MAX_LEN),
        String(SSE_STREAM_TTL_SECONDS),
        frameJson,
        payPayload
      )
      return
    } catch {
      // Fallback below.
    }
  }

  let streamId: string | null = null
  try {
    const added = await redis.xadd(
      streamKey,
      "MAXLEN",
      "~",
      String(SSE_STREAM_MAX_LEN),
      "*",
      "payload",
      frameJson
    )
    if (typeof added === "string" && added.length > 0) {
      streamId = added
    }
    await redis.expire(streamKey, SSE_STREAM_TTL_SECONDS).catch(() => {})
  } catch {
    streamId = null
  }

  const sseEnvelope = JSON.stringify({
    ...(streamId ? { id: streamId } : {}),
    frame,
  })

  const tasks: Array<Promise<unknown>> = [
    redis.publish(sseChannel, sseEnvelope),
    redis.publish(wsChannel, frameJson),
  ]
  if (payChannel && payPayload) {
    tasks.push(redis.publish(payChannel, payPayload))
  }
  const results = await Promise.allSettled(tasks)
  if (results.every((r) => r.status === "rejected")) {
    const firstRejected = results.find(
      (r): r is PromiseRejectedResult => r.status === "rejected"
    )
    throw firstRejected?.reason instanceof Error
      ? firstRejected.reason
      : new Error("Failed to publish worker realtime event to Redis")
  }
}
