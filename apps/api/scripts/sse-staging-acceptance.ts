import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import http from "node:http"
import https from "node:https"
import path from "node:path"
import { performance } from "node:perf_hooks"
import { fileURLToPath } from "node:url"

export type StagingAcceptanceOptions = {
  apiUrl: string
  webUrl?: string
  corsOrigin?: string
  tokens: string[]
  storeId?: string
  conversationId?: string
  sendTestMessage?: boolean
  payToken?: string
  metricsToken?: string
  soakSeconds?: number
  connections?: number
  maxConnsPerUser?: number
  reconnectIntervalSeconds?: number
  expectRestrictedMetrics?: boolean
  allowProxyFallbackOnly?: boolean
  allowDrops?: boolean
  tlsInsecure?: boolean
}

export type StagingAcceptanceReport = {
  scope: "sse-staging-wan-acceptance"
  apiUrl: string
  webUrl: string | null
  operationalChecks: {
    healthOk: boolean
    readyOk: boolean
    realtimeSubscriber: string
    unauthReadyScrubbed: boolean
    metricsRestrictedStatus: number
    proxyChainRestrictedStatus: number
    authenticatedMetricsVerified: boolean
  }
  corsAndAuth: {
    preflightStatus: number | null
    allowOriginMatched: boolean
    apiUnauthTicketStatus: number
    webUnauthTicketStatus: number | null
    apiUnauthStreamStatus: number
  }
  ticketAndFallback: {
    webDirectEnabled: boolean | null
    streamOrigin: string | null
    directSseConnected: boolean
    ticketReplayStatus: number
    freshTicketReconnectOk: boolean
    webProxyFallbackVerified: boolean
    webProxyCacheControl: string | null
    payDirectConnected: boolean | null
    payProxyConnected: boolean | null
    payCheckStatus: number | null
  }
  liveMessageRoundtrip: {
    executed: boolean
    createStatus: number | null
    sseDeliveryMs: number | null
    telegramStatusUpdated: boolean | null
  }
  soak: {
    durationSeconds: number
    connections: number
    connectTimeMs: number
    eventsReceived: number
    heartbeatsReceived: number
    unexpectedDrops: number
    freshTicketRotations: number
    metricsStartRssMb: number | null
    metricsEndRssMb: number | null
    rssDriftMb: number | null
    alertsFiringAtEnd: string[]
  }
}

type SseEvent = {
  id: string | null
  event: string
  data: unknown
}

class RemoteSseClient {
  readonly events: SseEvent[] = []
  totalEvents = 0
  heartbeats = 0
  unexpectedDrops = 0
  lastEventId: string | null = null
  statusCode = 0
  responseHeaders: http.IncomingHttpHeaders = {}
  closed = false

  private req: http.ClientRequest | null = null
  private res: http.IncomingMessage | null = null
  private buffer = ""
  private waiters: Array<() => void> = []
  private dropRecorded = false
  private connectedSettled = false
  private resolveConnected!: () => void
  private rejectConnected!: (err: Error) => void
  readonly connectedPromise: Promise<void>

  constructor(
    private readonly url: string,
    private readonly headers: Record<string, string>,
    private readonly agent: http.Agent | https.Agent,
    private readonly tlsInsecure: boolean
  ) {
    this.connectedPromise = new Promise<void>((resolve, reject) => {
      this.resolveConnected = resolve
      this.rejectConnected = reject
    })
    this.start()
  }

  private settleConnected(err?: Error): void {
    if (this.connectedSettled) return
    this.connectedSettled = true
    if (err) this.rejectConnected(err)
    else this.resolveConnected()
  }

  private notify(): void {
    const list = this.waiters.splice(0, this.waiters.length)
    for (const wake of list) wake()
  }

  private parseChunk(chunk: string): void {
    this.buffer += chunk.replace(/\r\n/g, "\n")
    let sepIndex = this.buffer.indexOf("\n\n")
    while (sepIndex !== -1) {
      const rawBlock = this.buffer.slice(0, sepIndex)
      this.buffer = this.buffer.slice(sepIndex + 2)
      sepIndex = this.buffer.indexOf("\n\n")
      if (!rawBlock.trim()) continue

      let id: string | null = null
      let event = "message"
      const dataLines: string[] = []
      let hasField = false

      for (const line of rawBlock.split("\n")) {
        if (!line) continue
        if (line.startsWith(":")) {
          this.heartbeats += 1
          continue
        }
        hasField = true
        const colon = line.indexOf(":")
        const field = colon === -1 ? line : line.slice(0, colon)
        const val =
          colon === -1
            ? ""
            : line[colon + 1] === " "
              ? line.slice(colon + 2)
              : line.slice(colon + 1)
        if (field === "id") id = val
        else if (field === "event") event = val
        else if (field === "data") dataLines.push(val)
      }

      if (!hasField) {
        this.notify()
        continue
      }
      if (id) this.lastEventId = id
      const raw = dataLines.join("\n")
      let parsed: unknown = raw
      try {
        parsed = JSON.parse(raw)
      } catch {
        // Keep raw payload text when non-JSON.
      }
      this.totalEvents += 1
      this.events.push({ id, event, data: parsed })
      if (this.events.length > 50) this.events.shift()
      this.notify()
    }
  }

  private start(): void {
    const parsedUrl = new URL(this.url)
    const isHttps = parsedUrl.protocol === "https:"
    const transport = isHttps ? https : http
    const req = transport.request(
      {
        protocol: parsedUrl.protocol,
        hostname: parsedUrl.hostname,
        port: Number(parsedUrl.port || (isHttps ? 443 : 80)),
        path: `${parsedUrl.pathname}${parsedUrl.search}`,
        method: "GET",
        agent: this.agent,
        headers: {
          accept: "text/event-stream",
          ...this.headers,
        },
        ...(isHttps && this.tlsInsecure ? { rejectUnauthorized: false } : {}),
      },
      (res) => {
        this.res = res
        this.statusCode = res.statusCode ?? 0
        this.responseHeaders = res.headers
        if (this.statusCode !== 200) {
          res.resume()
          this.settleConnected(
            new Error(`Unexpected SSE HTTP status ${this.statusCode} on ${this.url}`)
          )
          return
        }
        this.settleConnected()
        res.setEncoding("utf8")
        res.on("data", (chunk: string) => this.parseChunk(chunk))
        const markDrop = () => {
          if (!this.closed && !this.dropRecorded) {
            this.dropRecorded = true
            this.unexpectedDrops += 1
          }
          this.notify()
        }
        res.on("end", markDrop)
        res.on("close", () => {
          if (!res.complete) markDrop()
          else this.notify()
        })
        res.on("error", markDrop)
      }
    )
    this.req = req
    req.setTimeout(0)
    req.on("error", (err) => {
      if (!this.closed) {
        if (!this.dropRecorded) {
          this.dropRecorded = true
          this.unexpectedDrops += 1
        }
        this.settleConnected(err instanceof Error ? err : new Error(String(err)))
      }
      this.notify()
    })
    req.end()
  }

  async waitForEvent(
    predicate: (ev: SseEvent) => boolean,
    timeoutMs = 15_000
  ): Promise<SseEvent> {
    const hit = this.events.find(predicate)
    if (hit) return hit
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 25)
        this.waiters.push(() => {
          clearTimeout(timer)
          resolve()
        })
      })
      const next = this.events.find(predicate)
      if (next) return next
    }
    throw new Error(
      `Timed out after ${timeoutMs}ms waiting on ${this.url}; seen: ${this.events
        .map((e) => e.event)
        .join(",")}`
    )
  }

  close(): void {
    this.closed = true
    this.settleConnected()
    try {
      this.res?.destroy()
    } catch {
      // Ignore socket destroy errors.
    }
    try {
      this.req?.destroy()
    } catch {
      // Ignore request destroy errors.
    }
    this.notify()
  }
}

async function httpRequest(
  targetUrl: string,
  options: {
    method?: string
    headers?: Record<string, string>
    body?: string
    tlsInsecure?: boolean
    timeoutMs?: number
  } = {}
): Promise<{
  status: number
  headers: http.IncomingHttpHeaders
  text: string
}> {
  const parsed = new URL(targetUrl)
  const isHttps = parsed.protocol === "https:"
  const transport = isHttps ? https : http
  return new Promise((resolve, reject) => {
    const req = transport.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: Number(parsed.port || (isHttps ? 443 : 80)),
        path: `${parsed.pathname}${parsed.search}`,
        method: options.method ?? "GET",
        headers: options.headers ?? {},
        ...(isHttps && options.tlsInsecure ? { rejectUnauthorized: false } : {}),
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)))
        res.on("end", () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            text: Buffer.concat(chunks).toString("utf8"),
          })
        })
      }
    )
    req.setTimeout(options.timeoutMs ?? 15_000, () => {
      req.destroy(new Error(`HTTP timeout on ${targetUrl}`))
    })
    req.on("error", reject)
    if (options.body) req.write(options.body)
    req.end()
  })
}

function parsePromSample(text: string): {
  rssMb: number | null
  firingAlerts: string[]
} {
  let rssBytes: number | null = null
  const firingAlerts: string[] = []
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("#")) continue
    if (line.startsWith("hangbong_process_resident_memory_bytes ")) {
      const val = Number(line.split(" ")[1])
      if (Number.isFinite(val)) rssBytes = val
    } else if (line.startsWith("hangbong_sse_alerts_active{")) {
      const match = /^hangbong_sse_alerts_active\{alert="([^"]+)"\}\s+(\d+(?:\.\d+)?)/.exec(
        line
      )
      if (match && Number(match[2]) >= 1) firingAlerts.push(match[1]!)
    }
  }
  return {
    rssMb: rssBytes !== null ? Math.round((rssBytes / (1024 * 1024)) * 10) / 10 : null,
    firingAlerts,
  }
}

export async function runStagingSseAcceptance(
  opts: StagingAcceptanceOptions
): Promise<StagingAcceptanceReport> {
  const apiUrl = opts.apiUrl.replace(/\/+$/, "")
  const webUrl = opts.webUrl?.replace(/\/+$/, "") ?? null
  const webOrigin = opts.corsOrigin ?? (webUrl ? new URL(webUrl).origin : null)
  const expectRestrictedMetrics = opts.expectRestrictedMetrics ?? true
  const tlsInsecure = opts.tlsInsecure ?? false
  const soakSeconds = opts.soakSeconds ?? 10
  const maxPerUser = Math.min(10, Math.max(1, opts.maxConnsPerUser ?? 8))
  const totalConns = Math.max(
    1,
    Math.min(opts.connections ?? maxPerUser * opts.tokens.length, maxPerUser * opts.tokens.length)
  )
  const reconnectIntervalSeconds = opts.reconnectIntervalSeconds ?? 300

  assert.ok(opts.tokens.length > 0, "At least one merchant access token is required")

  const agent = apiUrl.startsWith("https://")
    ? new https.Agent({ keepAlive: true, maxSockets: 256, rejectUnauthorized: !tlsInsecure })
    : new http.Agent({ keepAlive: true, maxSockets: 256 })
  const activeClients = new Set<RemoteSseClient>()

  try {
    // 1. Operational endpoints & readiness
    const [healthRes, readyRes, metricsUnauth, proxyUnauth] = await Promise.all([
      httpRequest(`${apiUrl}/health`, { tlsInsecure }),
      httpRequest(`${apiUrl}/ready`, { tlsInsecure }),
      httpRequest(`${apiUrl}/metrics`, { tlsInsecure }),
      httpRequest(`${apiUrl}/health/proxy-chain`, { tlsInsecure }),
    ])
    assert.equal(healthRes.status, 200, `/health failed: ${healthRes.status}`)
    const healthJson = JSON.parse(healthRes.text) as { data?: { ok?: boolean } }
    assert.equal(healthJson.data?.ok, true)

    assert.equal(readyRes.status, 200, `/ready failed: ${readyRes.status}`)
    const readyJson = JSON.parse(readyRes.text) as {
      data?: {
        ok?: boolean
        checks?: { db?: string; redis?: string; realtimeSubscriber?: string }
        realtime?: unknown
        process?: unknown
      }
    }
    assert.equal(readyJson.data?.ok, true)
    assert.equal(readyJson.data?.checks?.db, "ok")
    assert.equal(readyJson.data?.checks?.redis, "ok")
    assert.equal(readyJson.data?.checks?.realtimeSubscriber, "ok")
    const unauthReadyScrubbed =
      readyJson.data?.realtime === undefined && readyJson.data?.process === undefined
    if (expectRestrictedMetrics) {
      assert.equal(unauthReadyScrubbed, true, "Unauthenticated /ready must omit realtime and process")
      assert.equal(
        metricsUnauth.status,
        403,
        `Expected 403 on unauth /metrics, got ${metricsUnauth.status}`
      )
      assert.equal(
        proxyUnauth.status,
        403,
        `Expected 403 on unauth /health/proxy-chain, got ${proxyUnauth.status}`
      )
    }

    let authenticatedMetricsVerified = false
    let metricsStartRssMb: number | null = null
    if (opts.metricsToken || !expectRestrictedMetrics) {
      const authHeaders: Record<string, string> = opts.metricsToken
        ? { authorization: `Bearer ${opts.metricsToken}` }
        : {}
      const [authMetrics, authProxy, authReady] = await Promise.all([
        httpRequest(`${apiUrl}/metrics`, { headers: authHeaders, tlsInsecure }),
        httpRequest(`${apiUrl}/health/proxy-chain`, { headers: authHeaders, tlsInsecure }),
        httpRequest(`${apiUrl}/ready`, { headers: authHeaders, tlsInsecure }),
      ])
      assert.equal(authMetrics.status, 200, `Authenticated /metrics returned ${authMetrics.status}`)
      assert.ok(authMetrics.text.includes("hangbong_sse_clients_active"))
      assert.equal(authProxy.status, 200, `Authenticated /health/proxy-chain returned ${authProxy.status}`)
      assert.equal(authReady.status, 200)
      const authReadyJson = JSON.parse(authReady.text) as {
        data?: { realtime?: unknown; process?: unknown }
      }
      assert.ok(authReadyJson.data?.realtime && authReadyJson.data?.process)
      metricsStartRssMb = parsePromSample(authMetrics.text).rssMb
      authenticatedMetricsVerified = true
    }

    // 2. CORS preflight + unauthenticated auth gates
    let preflightStatus: number | null = null
    let allowOriginMatched = false
    let webUnauthTicketStatus: number | null = null
    if (webUrl && webOrigin) {
      const [preflightRes, webUnauth] = await Promise.all([
        httpRequest(`${apiUrl}/api/v1/realtime/events`, {
          method: "OPTIONS",
          headers: {
            origin: webOrigin,
            "access-control-request-method": "GET",
            "access-control-request-headers": "last-event-id",
          },
          tlsInsecure,
        }),
        httpRequest(`${webUrl}/api/realtime/ticket`, { method: "POST", tlsInsecure }),
      ])
      preflightStatus = preflightRes.status
      assert.ok(preflightStatus === 200 || preflightStatus === 204)
      allowOriginMatched =
        preflightRes.headers["access-control-allow-origin"] === webOrigin
      assert.equal(allowOriginMatched, true, `CORS mismatch for origin ${webOrigin}`)
      webUnauthTicketStatus = webUnauth.status
      assert.equal(webUnauthTicketStatus, 401)
    }

    const [apiUnauthTicket, apiUnauthStream] = await Promise.all([
      httpRequest(`${apiUrl}/api/v1/realtime/ticket`, { method: "POST", tlsInsecure }),
      httpRequest(`${apiUrl}/api/v1/realtime/events`, { tlsInsecure }),
    ])
    assert.equal(apiUnauthTicket.status, 401)
    assert.equal(apiUnauthStream.status, 401)

    // 3. Ticket minting (prefer web proxy), replay check, fresh-ticket reconnect, proxy fallback
    const mintTicket = async (
      token: string
    ): Promise<{ ticket: string; streamOrigin: string; viaWeb: boolean }> => {
      if (webUrl) {
        const res = await httpRequest(`${webUrl}/api/realtime/ticket`, {
          method: "POST",
          headers: { cookie: `hb_session=${token}` },
          tlsInsecure,
        })
        assert.equal(res.status, 200, `POST ${webUrl}/api/realtime/ticket returned ${res.status}`)
        const body = JSON.parse(res.text) as {
          ticket: string | null
          streamOrigin: string | null
        }
        if (body.ticket && body.streamOrigin) {
          return {
            ticket: body.ticket,
            streamOrigin: body.streamOrigin.replace(/\/+$/, ""),
            viaWeb: true,
          }
        }
        assert.equal(
          opts.allowProxyFallbackOnly ?? false,
          true,
          "Web /api/realtime/ticket returned null ticket (NEXT_PUBLIC_SSE_ORIGIN unset)"
        )
      }
      const res = await httpRequest(`${apiUrl}/api/v1/realtime/ticket`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        tlsInsecure,
      })
      assert.equal(res.status, 200, `POST ${apiUrl}/api/v1/realtime/ticket returned ${res.status}`)
      const body = JSON.parse(res.text) as { data: { ticket: string } }
      return {
        ticket: body.data.ticket,
        streamOrigin: apiUrl,
        viaWeb: false,
      }
    }

    const primaryToken = opts.tokens[0]!
    const firstTicket = await mintTicket(primaryToken)
    const storeQs = opts.storeId ? `&inboxStoreId=${encodeURIComponent(opts.storeId)}` : ""

    const directClient = new RemoteSseClient(
      `${firstTicket.streamOrigin}/api/v1/realtime/events?ticket=${encodeURIComponent(firstTicket.ticket)}${storeQs}`,
      webOrigin ? { origin: webOrigin } : {},
      agent,
      tlsInsecure
    )
    activeClients.add(directClient)
    await directClient.connectedPromise
    await directClient.waitForEvent((e) => e.event === "auth.ok")
    if (opts.storeId) {
      await directClient.waitForEvent((e) => e.event === "inbox.connected")
    }

    const replayRes = await httpRequest(
      `${firstTicket.streamOrigin}/api/v1/realtime/events?ticket=${encodeURIComponent(firstTicket.ticket)}`,
      { tlsInsecure }
    )
    assert.equal(replayRes.status, 401, `Reused ticket should return 401, got ${replayRes.status}`)

    const checkpointId = directClient.lastEventId
    directClient.close()
    activeClients.delete(directClient)

    const freshTicket = await mintTicket(primaryToken)
    const reconnectClient = new RemoteSseClient(
      `${freshTicket.streamOrigin}/api/v1/realtime/events?ticket=${encodeURIComponent(freshTicket.ticket)}${storeQs}`,
      {
        ...(webOrigin ? { origin: webOrigin } : {}),
        ...(checkpointId ? { "last-event-id": checkpointId } : {}),
      },
      agent,
      tlsInsecure
    )
    activeClients.add(reconnectClient)
    await reconnectClient.connectedPromise
    await reconnectClient.waitForEvent((e) => e.event === "auth.ok")
    reconnectClient.close()
    activeClients.delete(reconnectClient)

    let webProxyFallbackVerified = false
    let webProxyCacheControl: string | null = null
    if (webUrl) {
      const proxyClient = new RemoteSseClient(
        `${webUrl}/api/realtime/events${opts.storeId ? `?inboxStoreId=${encodeURIComponent(opts.storeId)}` : ""}`,
        { cookie: `hb_session=${primaryToken}` },
        agent,
        tlsInsecure
      )
      activeClients.add(proxyClient)
      await proxyClient.connectedPromise
      await proxyClient.waitForEvent((e) => e.event === "auth.ok")
      webProxyCacheControl = String(proxyClient.responseHeaders["cache-control"] ?? "")
      assert.ok(webProxyCacheControl.includes("no-cache"))
      proxyClient.close()
      activeClients.delete(proxyClient)
      webProxyFallbackVerified = true
    }

    let payDirectConnected: boolean | null = null
    let payProxyConnected: boolean | null = null
    let payCheckStatus: number | null = null
    if (opts.payToken) {
      const payDirect = new RemoteSseClient(
        `${firstTicket.streamOrigin}/api/v1/pay/${encodeURIComponent(opts.payToken)}/events`,
        {},
        agent,
        tlsInsecure
      )
      activeClients.add(payDirect)
      await payDirect.connectedPromise
      await payDirect.waitForEvent((e) => e.event === "payment.connected")
      payDirect.close()
      activeClients.delete(payDirect)
      payDirectConnected = true

      if (webUrl) {
        const payProxy = new RemoteSseClient(
          `${webUrl}/api/pay/${encodeURIComponent(opts.payToken)}/events`,
          {},
          agent,
          tlsInsecure
        )
        activeClients.add(payProxy)
        await payProxy.connectedPromise
        await payProxy.waitForEvent((e) => e.event === "payment.connected")
        payProxy.close()
        activeClients.delete(payProxy)
        payProxyConnected = true
      }

      const payCheck = await httpRequest(
        `${apiUrl}/api/v1/pay/${encodeURIComponent(opts.payToken)}/check`,
        { method: "POST", tlsInsecure }
      )
      assert.equal(payCheck.status, 200)
      payCheckStatus = payCheck.status
    }

    // 4. Optional live message roundtrip
    let liveExecuted = false
    let createStatus: number | null = null
    let sseDeliveryMs: number | null = null
    let telegramStatusUpdated: boolean | null = null
    if (opts.storeId && opts.conversationId && opts.sendTestMessage) {
      liveExecuted = true
      const msgTicket = await mintTicket(primaryToken)
      const listener = new RemoteSseClient(
        `${msgTicket.streamOrigin}/api/v1/realtime/events?ticket=${encodeURIComponent(msgTicket.ticket)}&inboxStoreId=${encodeURIComponent(opts.storeId)}`,
        {},
        agent,
        tlsInsecure
      )
      activeClients.add(listener)
      await listener.connectedPromise
      await listener.waitForEvent((e) => e.event === "inbox.connected")

      const t0 = performance.now()
      const clientMessageId = randomUUID()
      const sendRes = await httpRequest(
        `${apiUrl}/api/v1/stores/${encodeURIComponent(opts.storeId)}/inbox/conversations/${encodeURIComponent(opts.conversationId)}/messages`,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${primaryToken}`,
            "content-type": "application/json",
            "idempotency-key": randomUUID(),
          },
          body: JSON.stringify({
            type: "text",
            body: `[staging-sse-acceptance] ${new Date().toISOString()}`,
            clientMessageId,
          }),
          tlsInsecure,
        }
      )
      createStatus = sendRes.status
      assert.equal(sendRes.status, 201, `Send message returned ${sendRes.status}`)
      const sendJson = JSON.parse(sendRes.text) as { data?: { message?: { id?: string } } }
      const messageId = sendJson.data?.message?.id
      await listener.waitForEvent(
        (e) =>
          e.event === "inbox.message.created" &&
          (e.data as { message?: { id?: string } }).message?.id === messageId,
        15_000
      )
      sseDeliveryMs = Math.round((performance.now() - t0) * 10) / 10
      telegramStatusUpdated = await listener
        .waitForEvent(
          (e) =>
            e.event === "inbox.message.status_changed" &&
            (e.data as { messageId?: string }).messageId === messageId,
          10_000
        )
        .then(() => true)
        .catch(() => false)
      listener.close()
      activeClients.delete(listener)
    }

    // 5. Sustained WAN soak
    const soakConnectStart = performance.now()
    const soakClients: Array<{ client: RemoteSseClient; token: string }> = []
    for (let i = 0; i < totalConns; i += 1) {
      const token = opts.tokens[i % opts.tokens.length]!
      const t = await mintTicket(token)
      const c = new RemoteSseClient(
        `${t.streamOrigin}/api/v1/realtime/events?ticket=${encodeURIComponent(t.ticket)}${storeQs}`,
        webOrigin ? { origin: webOrigin } : {},
        agent,
        tlsInsecure
      )
      activeClients.add(c)
      await c.connectedPromise
      await c.waitForEvent((e) => e.event === "auth.ok")
      soakClients.push({ client: c, token })
    }
    const connectTimeMs = Math.round(performance.now() - soakConnectStart)

    let freshTicketRotations = 0
    const soakEndAt = Date.now() + soakSeconds * 1000
    let nextRotateAt =
      reconnectIntervalSeconds > 0
        ? Date.now() + reconnectIntervalSeconds * 1000
        : Number.POSITIVE_INFINITY

    while (Date.now() < soakEndAt) {
      const waitMs = Math.min(5_000, Math.max(50, soakEndAt - Date.now()))
      await new Promise((r) => setTimeout(r, waitMs))
      if (Date.now() >= nextRotateAt && soakClients.length > 0) {
        const idx = freshTicketRotations % soakClients.length
        const target = soakClients[idx]!
        const lastId = target.client.lastEventId
        target.client.close()
        activeClients.delete(target.client)
        const nextTicket = await mintTicket(target.token)
        const replacement = new RemoteSseClient(
          `${nextTicket.streamOrigin}/api/v1/realtime/events?ticket=${encodeURIComponent(nextTicket.ticket)}${storeQs}`,
          {
            ...(webOrigin ? { origin: webOrigin } : {}),
            ...(lastId ? { "last-event-id": lastId } : {}),
          },
          agent,
          tlsInsecure
        )
        activeClients.add(replacement)
        await replacement.connectedPromise
        await replacement.waitForEvent((e) => e.event === "auth.ok")
        soakClients[idx] = { client: replacement, token: target.token }
        freshTicketRotations += 1
        nextRotateAt = Date.now() + reconnectIntervalSeconds * 1000
      }
    }

    let eventsReceived = 0
    let heartbeatsReceived = 0
    let unexpectedDrops = 0
    for (const entry of soakClients) {
      eventsReceived += entry.client.totalEvents
      heartbeatsReceived += entry.client.heartbeats
      unexpectedDrops += entry.client.unexpectedDrops
      entry.client.close()
      activeClients.delete(entry.client)
    }
    if (!opts.allowDrops) {
      assert.equal(
        unexpectedDrops,
        0,
        `Detected ${unexpectedDrops} unexpected SSE stream drops during ${soakSeconds}s soak`
      )
    }

    let metricsEndRssMb: number | null = null
    let alertsFiringAtEnd: string[] = []
    if (opts.metricsToken || !expectRestrictedMetrics) {
      const endMetrics = await httpRequest(`${apiUrl}/metrics`, {
        headers: opts.metricsToken
          ? { authorization: `Bearer ${opts.metricsToken}` }
          : {},
        tlsInsecure,
      })
      assert.equal(endMetrics.status, 200)
      const parsedEnd = parsePromSample(endMetrics.text)
      metricsEndRssMb = parsedEnd.rssMb
      alertsFiringAtEnd = parsedEnd.firingAlerts
    }

    return {
      scope: "sse-staging-wan-acceptance",
      apiUrl,
      webUrl,
      operationalChecks: {
        healthOk: true,
        readyOk: true,
        realtimeSubscriber: readyJson.data?.checks?.realtimeSubscriber ?? "unknown",
        unauthReadyScrubbed,
        metricsRestrictedStatus: metricsUnauth.status,
        proxyChainRestrictedStatus: proxyUnauth.status,
        authenticatedMetricsVerified,
      },
      corsAndAuth: {
        preflightStatus,
        allowOriginMatched,
        apiUnauthTicketStatus: apiUnauthTicket.status,
        webUnauthTicketStatus,
        apiUnauthStreamStatus: apiUnauthStream.status,
      },
      ticketAndFallback: {
        webDirectEnabled: webUrl ? firstTicket.viaWeb : null,
        streamOrigin: firstTicket.streamOrigin,
        directSseConnected: true,
        ticketReplayStatus: replayRes.status,
        freshTicketReconnectOk: true,
        webProxyFallbackVerified,
        webProxyCacheControl,
        payDirectConnected,
        payProxyConnected,
        payCheckStatus,
      },
      liveMessageRoundtrip: {
        executed: liveExecuted,
        createStatus,
        sseDeliveryMs,
        telegramStatusUpdated,
      },
      soak: {
        durationSeconds: soakSeconds,
        connections: soakClients.length,
        connectTimeMs,
        eventsReceived,
        heartbeatsReceived,
        unexpectedDrops,
        freshTicketRotations,
        metricsStartRssMb,
        metricsEndRssMb,
        rssDriftMb:
          metricsStartRssMb !== null && metricsEndRssMb !== null
            ? Math.round((metricsEndRssMb - metricsStartRssMb) * 10) / 10
            : null,
        alertsFiringAtEnd,
      },
    }
  } finally {
    for (const c of activeClients) c.close()
    agent.destroy()
  }
}

function parseArg(name: string): string | undefined {
  const prefix = `--${name}=`
  const hit = process.argv.find((arg) => arg.startsWith(prefix))
  return hit ? hit.slice(prefix.length) : undefined
}

async function main(): Promise<void> {
  const apiUrl = parseArg("api-url") ?? process.env.API_PUBLIC_URL
  assert.ok(apiUrl, "Pass --api-url=https://... or set API_PUBLIC_URL")
  const tokensRaw = parseArg("tokens") ?? parseArg("token") ?? process.env.SSE_TEST_TOKEN ?? ""
  const tokens = tokensRaw
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)

  const report = await runStagingSseAcceptance({
    apiUrl,
    webUrl: parseArg("web-url") ?? process.env.WEB_PUBLIC_URL,
    corsOrigin: parseArg("cors-origin"),
    tokens,
    storeId: parseArg("store-id"),
    conversationId: parseArg("conversation-id"),
    sendTestMessage: parseArg("send-test-message") === "true",
    payToken: parseArg("pay-token"),
    metricsToken: parseArg("metrics-token") ?? process.env.METRICS_TOKEN,
    soakSeconds: Number(parseArg("soak-seconds") ?? 7200),
    connections: parseArg("conns") ? Number(parseArg("conns")) : undefined,
    reconnectIntervalSeconds: Number(parseArg("reconnect-interval-seconds") ?? 300),
    expectRestrictedMetrics: parseArg("allow-open-metrics") !== "true",
    allowProxyFallbackOnly: parseArg("allow-proxy-only") === "true",
    allowDrops: parseArg("allow-drops") === "true",
    tlsInsecure: parseArg("tls-insecure") === "true",
  })

  console.log(JSON.stringify(report, null, 2))
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]!) === fileURLToPath(import.meta.url)

if (isMain) {
  await main()
}
