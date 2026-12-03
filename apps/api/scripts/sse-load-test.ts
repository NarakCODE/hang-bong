import assert from "node:assert/strict"
import { execFileSync, spawn, type ChildProcess } from "node:child_process"
import { createRequire } from "node:module"
import { randomUUID } from "node:crypto"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import http from "node:http"
import https from "node:https"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { performance } from "node:perf_hooks"
import { fileURLToPath } from "node:url"

import { inArray, sql } from "drizzle-orm"

import {
  defaultBotUiConfig,
  defaultPaymentConfig,
  defaultUiConfig,
} from "@hangbong/contracts"
import {
  claimPendingOutboxEvents,
  closeDb,
  createPaymentRequest,
  customers,
  encryptSecret,
  getDb,
  markOutboxEventProcessed,
  recordInboundMessage,
  recordOutboxEventFailure,
  storeMembers,
  stores,
  users,
  verifyPaymentRequestAtomically,
} from "@hangbong/db"

import { signJwt } from "../src/lib/jwt.js"
import { redis } from "../src/lib/redis.js"
import {
  publishInboxRealtimeWith,
  sseStoreInboxStreamKey,
} from "../src/lib/realtime-pure.js"
import {
  dispatchPaymentOutboxEvents,
  type OutboxDispatchDeps,
} from "../../worker/src/khqr-poller-batch.js"
import {
  publishWorkerInboxFrame,
  type WorkerInboxFrame,
} from "../../worker/src/realtime-publish.js"
import {
  queueConnection as workerQueueConnection,
  redis as workerRedis,
} from "../../worker/src/redis.js"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const API_ROOT = path.resolve(__dirname, "..")
const REPO_ROOT = path.resolve(API_ROOT, "../..")
const WEB_ROOT = path.resolve(REPO_ROOT, "apps/web")
const WORKER_ROOT = path.resolve(REPO_ROOT, "apps/worker")

function parseArg(name: string, fallback: string): string {
  const prefix = `--${name}=`
  const hit = process.argv.find((arg) => arg.startsWith(prefix))
  return hit ? hit.slice(prefix.length) : fallback
}

const STAGES = parseArg("stages", "100,500,1000,2500")
  .split(",")
  .map((s) => Number(s.trim()))
  .filter((n) => Number.isInteger(n) && n > 0)
const SOAK_SECONDS = Number(parseArg("soak-seconds", "20"))
const SOAK_CONNECTIONS = Number(parseArg("soak-connections", "500"))
const STORM_CONNECTIONS = Number(parseArg("storm-connections", "500"))
const POOL_MAX = Number(parseArg("pool-max", "15"))

const STORE_COUNT = 25
const USERS_PER_STORE = 10
const runId = randomUUID().slice(0, 8)
const db = getDb()

const createdStoreIds: string[] = []
const createdUserIds: string[] = []

type SeededUser = {
  id: string
  token: string
  storeId: string
  customerId: string
  conversationId: string
  latestSeq: number
}

type SeededStore = {
  id: string
  slug: string
  customerId: string
  conversationId: string
  latestSeq: number
  users: SeededUser[]
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.unref()
    srv.on("error", reject)
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address() as net.AddressInfo
      srv.close(() => resolve(addr.port))
    })
  })
}

async function waitForHttpReady(url: string, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url)
      await res.body?.cancel().catch(() => {})
      if (res.ok) return
    } catch {
      // Retry until ready.
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error(`Timed out waiting for readiness at ${url}`)
}

function parsePromMetrics(text: string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("#")) continue
    const idx = line.lastIndexOf(" ")
    if (idx === -1) continue
    const key = line.slice(0, idx).trim()
    const val = Number(line.slice(idx + 1).trim())
    if (Number.isFinite(val)) out[key] = val
  }
  return out
}

let activeMetricsToken: string | undefined

async function fetchMetrics(
  baseUrl: string,
  metricsToken = activeMetricsToken
): Promise<Record<string, number>> {
  const res = await fetch(`${baseUrl}/metrics`, {
    headers: metricsToken ? { authorization: `Bearer ${metricsToken}` } : {},
  })
  assert.equal(res.status, 200)
  return parsePromMetrics(await res.text())
}

function sampleProcStats(pid: number): { cpuPct: number; rssMb: number } {
  try {
    const raw = execFileSync("ps", ["-o", "%cpu=,rss=", "-p", String(pid)], {
      encoding: "utf8",
    }).trim()
    const [cpuStr, rssStr] = raw.split(/\s+/)
    return {
      cpuPct: Number(cpuStr ?? 0),
      rssMb: Math.round((Number(rssStr ?? 0) / 1024) * 10) / 10,
    }
  } catch {
    return { cpuPct: 0, rssMb: 0 }
  }
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))
  return Math.round(sorted[idx]! * 100) / 100
}

type SseEvent = {
  id: string | null
  event: string
  data: unknown
}

class BenchSseClient {
  private req: http.ClientRequest | null = null
  private res: http.IncomingMessage | null = null
  private buffer = ""
  private waiters: Array<() => void> = []
  private connectedResolve!: () => void
  private connectedReject!: (err: Error) => void
  private connectedDone = false
  readonly connectedPromise: Promise<void>
  readonly events: SseEvent[] = []
  lastEventId: string | null = null
  statusCode = 0
  responseHeaders: http.IncomingHttpHeaders = {}
  endedCleanly = false
  closed = false

  onEvent?: (ev: SseEvent) => void

  constructor(
    private readonly url: string,
    private readonly headers: Record<string, string>,
    private readonly agent: http.Agent | https.Agent,
    private readonly tlsInsecure = false,
    private readonly maxStoredEvents = Number.POSITIVE_INFINITY
  ) {
    this.connectedPromise = new Promise<void>((resolve, reject) => {
      this.connectedResolve = resolve
      this.connectedReject = reject
    })
    this.start()
  }

  private notify(): void {
    const list = this.waiters.splice(0, this.waiters.length)
    for (const wake of list) wake()
  }

  private settleConnected(err?: Error): void {
    if (this.connectedDone) return
    this.connectedDone = true
    if (err) this.connectedReject(err)
    else this.connectedResolve()
  }

  private parseChunk(chunk: string): void {
    this.buffer += chunk.replace(/\r\n/g, "\n")
    let sep = this.buffer.indexOf("\n\n")
    while (sep !== -1) {
      const block = this.buffer.slice(0, sep)
      this.buffer = this.buffer.slice(sep + 2)
      sep = this.buffer.indexOf("\n\n")
      if (!block.trim()) continue

      let id: string | null = null
      let event = "message"
      const dataLines: string[] = []
      let commentOnly = true

      for (const line of block.split("\n")) {
        if (line.startsWith(":")) continue
        commentOnly = false
        const colon = line.indexOf(":")
        const field = colon === -1 ? line : line.slice(0, colon)
        const val =
          colon === -1
            ? ""
            : line.slice(colon + 1).startsWith(" ")
              ? line.slice(colon + 2)
              : line.slice(colon + 1)
        if (field === "id") id = val
        else if (field === "event") event = val
        else if (field === "data") dataLines.push(val)
      }
      if (commentOnly) {
        this.notify()
        continue
      }
      if (id) this.lastEventId = id
      const raw = dataLines.join("\n")
      let parsed: unknown = raw
      try {
        parsed = JSON.parse(raw)
      } catch {
        // Keep string payload.
      }
      const ev = { id, event, data: parsed }
      if (this.maxStoredEvents > 0) {
        this.events.push(ev)
        if (this.events.length > this.maxStoredEvents) {
          this.events.shift()
        }
      }
      this.onEvent?.(ev)
      this.notify()
    }
  }

  private start(): void {
    const parsedUrl = new URL(this.url)
    const isHttps = parsedUrl.protocol === "https:"
    const transport = isHttps ? https : http
    const options: https.RequestOptions = {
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
    }

    const req = transport.request(options, (res) => {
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
      res.on("data", (chunk: string) => {
        this.parseChunk(chunk)
      })
      res.on("end", () => {
        this.endedCleanly = true
        this.notify()
      })
      res.on("error", () => {
        this.notify()
      })
    })
    this.req = req
    req.setTimeout(0)
    req.on("error", (err) => {
      if (!this.closed) {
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
    const existing = this.events.find(predicate)
    if (existing) return existing
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 25)
        this.waiters.push(() => {
          clearTimeout(timer)
          resolve()
        })
      })
      const hit = this.events.find(predicate)
      if (hit) return hit
    }
    throw new Error(
      `Timed out after ${timeoutMs}ms on ${this.url}. Events seen: ${this.events
        .slice(-10)
        .map((e) => e.event)
        .join(",")}`
    )
  }

  async waitForEnd(timeoutMs = 5_000): Promise<boolean> {
    if (this.endedCleanly) return true
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 25)
        this.waiters.push(() => {
          clearTimeout(timer)
          resolve()
        })
      })
      if (this.endedCleanly) return true
    }
    return false
  }

  close(): void {
    this.closed = true
    this.settleConnected()
    try {
      this.res?.destroy()
    } catch {
      // Ignore.
    }
    try {
      this.req?.destroy()
    } catch {
      // Ignore.
    }
    this.notify()
  }
}

async function seedFixture(): Promise<{
  stores: SeededStore[]
  users: SeededUser[]
}> {
  const seededStores: SeededStore[] = []
  const allUsers: SeededUser[] = []
  const baseTgUserId = 800_000_000 + Math.floor(Math.random() * 100_000)

  // Batch-insert users cleanly so seeding 250 accounts completes in < 1s
  const userRowsInput: Array<{
    email: string
    displayName: string
    passwordHash: string
  }> = []
  for (let s = 0; s < STORE_COUNT; s += 1) {
    for (let u = 0; u < USERS_PER_STORE; u += 1) {
      userRowsInput.push({
        email: `bench-${runId}-s${s}-u${u}@example.test`,
        displayName: `Bench S${s} U${u}`,
        passwordHash: "$argon2id$v=19$m=65536,t=3,p=1$stubhashforbench$stubhash",
      })
    }
  }
  const insertedUsers = await db
    .insert(users)
    .values(userRowsInput)
    .returning({ id: users.id, email: users.email })
  for (const u of insertedUsers) createdUserIds.push(u.id)

  for (let s = 0; s < STORE_COUNT; s += 1) {
    const slug = `bench-${runId}-${s}`
    const name = `Bench Store ${runId}-${s}`
    const [storeRow] = await db
      .insert(stores)
      .values({
        name,
        slug,
        currency: "USD",
        status: "active",
        botId: `${950000 + s}${Math.floor(Math.random() * 1000)}`,
        botUsername: `bench_${runId}_${s}`,
        botTokenEncrypted: encryptSecret(`987654:bench-tok-${runId}-${s}`),
        botUiConfigJson: defaultBotUiConfig(name),
        uiConfigJson: defaultUiConfig(name),
        paymentConfigJson: defaultPaymentConfig({
          merchantName: name,
          currency: "USD",
        }),
      })
      .returning({ id: stores.id })
    const storeId = storeRow!.id
    createdStoreIds.push(storeId)

    const slice = insertedUsers.slice(
      s * USERS_PER_STORE,
      (s + 1) * USERS_PER_STORE
    )
    await db.insert(storeMembers).values(
      slice.map((u, idx) => ({
        storeId,
        userId: u.id,
        role: idx === 0 ? ("owner" as const) : ("cashier" as const),
      }))
    )

    const [cust] = await db
      .insert(customers)
      .values({
        storeId,
        telegramUserId: baseTgUserId + s,
        telegramUsername: `bench_cust_${runId}_${s}`,
        firstName: "Sophea",
        lastName: `Store${s}`,
        languageCode: "en",
      })
      .returning({ id: customers.id })

    const initialMsg = await recordInboundMessage({
      storeId,
      customerId: cust!.id,
      externalChatId: 910_000_000 + s,
      type: "text",
      body: `Seed message s${s}`,
      providerMessageId: `bench-seed-${runId}-${s}`,
    })

    const storeUsers: SeededUser[] = slice.map((u) => {
      const token = signJwt(
        {
          sub: u.id,
          email: u.email,
          platformRole: "user",
          mfaEnabled: false,
          amr: ["pwd"],
          typ: "access",
          sv: 1,
        },
        3600
      )
      const su: SeededUser = {
        id: u.id,
        token,
        storeId,
        customerId: cust!.id,
        conversationId: initialMsg.conversation.id,
        latestSeq: initialMsg.message.seq,
      }
      allUsers.push(su)
      return su
    })

    seededStores.push({
      id: storeId,
      slug,
      customerId: cust!.id,
      conversationId: initialMsg.conversation.id,
      latestSeq: initialMsg.message.seq,
      users: storeUsers,
    })
  }

  return { stores: seededStores, users: allUsers }
}

async function clearRateLimitKeys(): Promise<void> {
  const keys = await redis.keys("fastify-rate-limit-*")
  if (keys.length > 0) {
    await redis.del(...keys)
  }
}

type ConnectTarget = {
  url: string
  headers: Record<string, string>
  maxStoredEvents?: number
}

async function connectInBatches(
  targets: ConnectTarget[],
  agent: http.Agent,
  batchSize = 100
): Promise<{
  clients: BenchSseClient[]
  connectElapsedMs: number
  errors: number
  errorSamples: string[]
}> {
  const clients: BenchSseClient[] = []
  let errors = 0
  const errorSamples: string[] = []
  const start = performance.now()
  for (let i = 0; i < targets.length; i += batchSize) {
    const batch = targets.slice(i, i + batchSize)
    const batchClients = batch.map(
      (t) =>
        new BenchSseClient(
          t.url,
          t.headers,
          agent,
          false,
          t.maxStoredEvents ?? Number.POSITIVE_INFINITY
        )
    )
    const settled = await Promise.allSettled(
      batchClients.map(async (c) => {
        await c.connectedPromise
        await c.waitForEvent((e) => e.event === "inbox.connected", 15_000)
      })
    )
    for (let j = 0; j < settled.length; j += 1) {
      if (settled[j]!.status === "fulfilled") {
        clients.push(batchClients[j]!)
      } else {
        errors += 1
        if (errorSamples.length < 5) {
          const reason = (settled[j] as PromiseRejectedResult).reason
          errorSamples.push(reason instanceof Error ? reason.message : String(reason))
        }
        batchClients[j]!.close()
      }
    }
  }
  const connectElapsedMs = Math.round(performance.now() - start)
  return { clients, connectElapsedMs, errors, errorSamples }
}

async function closeAllClients(
  clients: BenchSseClient[],
  metricsBaseUrl: string
): Promise<void> {
  for (const c of clients) c.close()
  const deadline = Date.now() + 5_000
  while (Date.now() < deadline) {
    const m = await fetchMetrics(metricsBaseUrl)
    if ((m.hangbong_sse_clients_active ?? 0) === 0) return
    await new Promise((r) => setTimeout(r, 40))
  }
}

function spawnNodeProcess(input: {
  cwd: string
  args: string[]
  env: Record<string, string | undefined>
  label: string
}): ChildProcess {
  const child = spawn(process.execPath, input.args, {
    cwd: input.cwd,
    env: {
      ...process.env,
      ...input.env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  })
  child.stdout?.on("data", (buf: Buffer) => {
    const text = buf.toString("utf8").trim()
    if (text && process.env.BENCH_VERBOSE === "1") {
      console.log(`[${input.label}:out] ${text}`)
    }
  })
  child.stderr?.on("data", (buf: Buffer) => {
    const text = buf.toString("utf8").trim()
    if (text && process.env.BENCH_VERBOSE === "1") {
      console.error(`[${input.label}:err] ${text}`)
    }
  })
  return child
}

async function stopChildGracefully(
  child: ChildProcess,
  signal: NodeJS.Signals = "SIGTERM",
  timeoutMs = 10_000
): Promise<{ exitCode: number | null; signal: NodeJS.Signals | null; elapsedMs: number }> {
  const start = performance.now()
  if (child.exitCode !== null) {
    return { exitCode: child.exitCode, signal: child.signalCode, elapsedMs: 0 }
  }
  return new Promise((resolve) => {
    let settled = false
    const done = (code: number | null, sig: NodeJS.Signals | null) => {
      if (settled) return
      settled = true
      clearTimeout(killer)
      resolve({
        exitCode: code,
        signal: sig,
        elapsedMs: Math.round(performance.now() - start),
      })
    }
    child.once("exit", done)
    child.kill(signal)
    const killer = setTimeout(() => {
      child.kill("SIGKILL")
    }, timeoutMs)
  })
}

function generateSelfSignedCert(tmpDir: string): {
  keyPath: string
  certPath: string
} {
  const keyPath = path.join(tmpDir, "tls-key.pem")
  const certPath = path.join(tmpDir, "tls-cert.pem")
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-sha256",
      "-days",
      "1",
      "-nodes",
      "-keyout",
      keyPath,
      "-out",
      certPath,
      "-subj",
      "/CN=127.0.0.1",
    ],
    { stdio: "ignore" }
  )
  return { keyPath, certPath }
}

async function main(): Promise<void> {
  const apiPort1 = await getFreePort()
  const apiPort2 = await getFreePort()
  const workerPort = await getFreePort()
  const nextPort = await getFreePort()
  const tlsProxyPort = await getFreePort()

  const pod1Url = `http://127.0.0.1:${apiPort1}`
  const pod2Url = `http://127.0.0.1:${apiPort2}`
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "hangbong-sse-bench-"))
  const children: ChildProcess[] = []

  const agent = new http.Agent({ keepAlive: false, maxSockets: 4096 })
  let tlsProxyServer: https.Server | null = null

  try {
    const pgMaxRes = await db.execute(sql`SHOW max_connections`)
    const pgMaxConnections = (pgMaxRes.rows[0] as { max_connections?: string })?.max_connections ?? "unknown"

    const seeded = await seedFixture()
    activeMetricsToken = `bench-metrics-${runId}`

    const pod1 = spawnNodeProcess({
      cwd: API_ROOT,
      args: ["dist/index.js"],
      env: {
        PORT: String(apiPort1),
        LOG_LEVEL: "warn",
        API_PUBLIC_URL: pod1Url,
        MINI_APP_BASE_URL: `https://127.0.0.1:${tlsProxyPort}`,
        CORS_ORIGIN: `http://127.0.0.1:${nextPort},https://127.0.0.1:${tlsProxyPort}`,
        DATABASE_POOL_MAX: String(POOL_MAX),
        METRICS_TOKEN: activeMetricsToken,
      },
      label: "api-pod-1",
    })
    children.push(pod1)

    const pod2 = spawnNodeProcess({
      cwd: API_ROOT,
      args: ["dist/index.js"],
      env: {
        PORT: String(apiPort2),
        LOG_LEVEL: "warn",
        API_PUBLIC_URL: pod2Url,
        MINI_APP_BASE_URL: `https://127.0.0.1:${tlsProxyPort}`,
        CORS_ORIGIN: `http://127.0.0.1:${nextPort},https://127.0.0.1:${tlsProxyPort}`,
        DATABASE_POOL_MAX: String(POOL_MAX),
        METRICS_TOKEN: activeMetricsToken,
      },
      label: "api-pod-2",
    })
    children.push(pod2)

    const workerProc = spawnNodeProcess({
      cwd: WORKER_ROOT,
      args: ["dist/index.js"],
      env: {
        WORKER_HEALTH_PORT: String(workerPort),
        DATABASE_POOL_MAX: "3",
      },
      label: "worker",
    })
    children.push(workerProc)

    await Promise.all([
      waitForHttpReady(`${pod1Url}/ready`),
      waitForHttpReady(`${pod2Url}/ready`),
      waitForHttpReady(`http://127.0.0.1:${workerPort}/ready`),
    ])

    // Verify operational metrics/diagnostic restriction and unauthenticated /ready scrubbing.
    const unauthMetrics = await fetch(`${pod1Url}/metrics`)
    assert.equal(unauthMetrics.status, 403)
    await unauthMetrics.body?.cancel().catch(() => {})

    const unauthProxyChain = await fetch(`${pod1Url}/health/proxy-chain`)
    assert.equal(unauthProxyChain.status, 403)
    await unauthProxyChain.body?.cancel().catch(() => {})

    const unauthReadyRes = await fetch(`${pod1Url}/ready`)
    assert.equal(unauthReadyRes.status, 200)
    const unauthReadyJson = (await unauthReadyRes.json()) as {
      data: { realtime?: unknown; process?: unknown; checks: { db: string; redis: string } }
    }
    assert.equal(unauthReadyJson.data.realtime, undefined)
    assert.equal(unauthReadyJson.data.process, undefined)

    const authReadyRes = await fetch(`${pod1Url}/ready`, {
      headers: { authorization: `Bearer ${activeMetricsToken}` },
    })
    assert.equal(authReadyRes.status, 200)
    const authReadyJson = (await authReadyRes.json()) as {
      data: { realtime?: unknown; process?: unknown }
    }
    assert.ok(authReadyJson.data.realtime)
    assert.ok(authReadyJson.data.process)

    const capacityStages: Array<Record<string, unknown>> = []

    // 1. Capacity Ladder: 100, 500, 1,000, 2,500 concurrent connections on Pod 1
    for (const targetConnections of STAGES) {
      await clearRateLimitKeys()
      const preStageMetrics = await fetchMetrics(pod1Url)
      const stageClockStart = performance.now()
      const targets: Array<{ url: string; headers: Record<string, string> }> = []
      for (let i = 0; i < targetConnections; i += 1) {
        const user = seeded.users[i % seeded.users.length]!
        targets.push({
          url: `${pod1Url}/api/v1/stores/${user.storeId}/inbox/events`,
          headers: { authorization: `Bearer ${user.token}` },
        })
      }

      const { clients, connectElapsedMs, errors, errorSamples } =
        await connectInBatches(targets, agent, 100)
      assert.equal(
        errors,
        0,
        `Stage ${targetConnections} had ${errors} connect errors: ${errorSamples.join(" | ")}`
      )
      assert.equal(clients.length, targetConnections)

      const burstRounds = 5
      const sentAtByTag = new Map<string, number>()
      const latenciesMs: number[] = []
      let deliveries = 0

      for (const c of clients) {
        c.onEvent = (ev) => {
          if (ev.event !== "inbox.message.status_changed") return
          const tag = (ev.data as { providerMessageId?: string })?.providerMessageId
          if (!tag || !tag.startsWith(`cap-${targetConnections}-`)) return
          const sentAt = sentAtByTag.get(tag)
          if (sentAt !== undefined) {
            latenciesMs.push(performance.now() - sentAt)
            deliveries += 1
          }
        }
      }

      const burstStart = performance.now()
      for (let r = 0; r < burstRounds; r += 1) {
        await Promise.all(
          seeded.stores.map(async (st, sIdx) => {
            const tag = `cap-${targetConnections}-${r}-${sIdx}`
            const msgId = `00000000-0000-4000-8${String(targetConnections).padStart(3, "0")}-${String(r * 100 + sIdx).padStart(12, "0")}`
            sentAtByTag.set(tag, performance.now())
            await publishInboxRealtimeWith(
              st.id,
              {
                type: "inbox.message.status_changed",
                storeId: st.id,
                conversationId: st.conversationId,
                messageId: msgId,
                deliveryStatus: "sent",
                providerMessageId: tag,
                deliveryError: null,
              },
              redis
            )
          })
        )
      }

      const expectedDeliveries = targetConnections * burstRounds
      const waitDeadline = Date.now() + 20_000
      while (deliveries < expectedDeliveries && Date.now() < waitDeadline) {
        await new Promise((r) => setTimeout(r, 15))
      }
      const burstElapsedMs = Math.round(performance.now() - burstStart)
      assert.equal(
        deliveries,
        expectedDeliveries,
        `Stage ${targetConnections}: expected ${expectedDeliveries}, got ${deliveries}`
      )

      latenciesMs.sort((a, b) => a - b)
      const pod1Metrics = await fetchMetrics(pod1Url)
      const stageWallSec = Math.max(
        0.001,
        (performance.now() - stageClockStart) / 1000
      )
      const cpuSecDelta = Math.max(
        0,
        (pod1Metrics.hangbong_process_cpu_seconds_total ?? 0) -
          (preStageMetrics.hangbong_process_cpu_seconds_total ?? 0)
      )
      const psPod1 = pod1.pid ? sampleProcStats(pod1.pid) : { cpuPct: 0, rssMb: 0 }

      capacityStages.push({
        connections: targetConnections,
        connectElapsedMs,
        connectErrors: errors,
        burstRounds,
        expectedDeliveries,
        actualDeliveries: deliveries,
        dropped: expectedDeliveries - deliveries,
        burstElapsedMs,
        deliveriesPerSec: Math.round(
          (deliveries / Math.max(1, burstElapsedMs)) * 1000
        ),
        latencyMs: {
          p50: percentile(latenciesMs, 50),
          p95: percentile(latenciesMs, 95),
          p99: percentile(latenciesMs, 99),
          max: Math.round((latenciesMs.at(-1) ?? 0) * 100) / 100,
        },
        serverTelemetry: {
          activeClientsGauge: pod1Metrics.hangbong_sse_clients_active ?? 0,
          activeRedisChannels: pod1Metrics.hangbong_sse_redis_channels_active ?? 0,
          rssMb: Math.round(
            ((pod1Metrics.hangbong_process_resident_memory_bytes ?? 0) /
              (1024 * 1024)) *
              10
          ) / 10,
          heapUsedMb: Math.round(
            ((pod1Metrics.hangbong_process_heap_used_bytes ?? 0) /
              (1024 * 1024)) *
              10
          ) / 10,
          cpuUsedMs: Math.round(cpuSecDelta * 1000),
          stageCpuPct: Math.round((cpuSecDelta / stageWallSec) * 1000) / 10,
          eluPct: Math.round(
            (pod1Metrics.hangbong_nodejs_eventloop_utilization ?? 0) * 1000
          ) / 10,
          psRssMb: psPod1.rssMb,
        },
      })

      await closeAllClients(clients, pod1Url)
    }

    // 2. Multi-Instance Cross-Pod Fan-Out (Pod 1 <-> Redis <-> Pod 2)
    await clearRateLimitKeys()
    const multiTargets = Array.from({ length: 500 }, (_, i) => {
      const u = seeded.users[i % seeded.users.length]!
      const podUrl = i % 2 === 0 ? pod1Url : pod2Url
      return {
        url: `${podUrl}/api/v1/stores/${u.storeId}/inbox/events`,
        headers: { authorization: `Bearer ${u.token}` },
      }
    })
    const multiConn = await connectInBatches(multiTargets, agent, 100)
    assert.equal(multiConn.errors, 0)
    const multiLatencies: number[] = []
    let multiDelivered = 0
    const multiSent = new Map<string, number>()
    for (const c of multiConn.clients) {
      c.onEvent = (ev) => {
        if (ev.event !== "inbox.message.status_changed") return
        const tag = (ev.data as { providerMessageId?: string })?.providerMessageId
        if (!tag || !tag.startsWith("mpod-")) return
        const s = multiSent.get(tag)
        if (s !== undefined) {
          multiLatencies.push(performance.now() - s)
          multiDelivered += 1
        }
      }
    }
    const mpStart = performance.now()
    await Promise.all(
      seeded.stores.map(async (st, idx) => {
        const tag = `mpod-${idx}`
        multiSent.set(tag, performance.now())
        await publishInboxRealtimeWith(
          st.id,
          {
            type: "inbox.message.status_changed",
            storeId: st.id,
            conversationId: st.conversationId,
            messageId: `00000000-0000-4000-8999-${String(idx).padStart(12, "0")}`,
            deliveryStatus: "sent",
            providerMessageId: tag,
            deliveryError: null,
          },
          redis
        )
      })
    )
    const mpDeadline = Date.now() + 10_000
    while (multiDelivered < 500 && Date.now() < mpDeadline) {
      await new Promise((r) => setTimeout(r, 15))
    }
    assert.equal(multiDelivered, 500)
    multiLatencies.sort((a, b) => a - b)
    const multiPodMetrics1 = await fetchMetrics(pod1Url)
    const multiPodMetrics2 = await fetchMetrics(pod2Url)
    const multiInstanceResult = {
      connectionsTotal: 500,
      pod1Clients: multiPodMetrics1.hangbong_sse_clients_active ?? 0,
      pod2Clients: multiPodMetrics2.hangbong_sse_clients_active ?? 0,
      delivered: multiDelivered,
      elapsedMs: Math.round(performance.now() - mpStart),
      latencyMs: {
        p50: percentile(multiLatencies, 50),
        p95: percentile(multiLatencies, 95),
        p99: percentile(multiLatencies, 99),
        max: Math.round((multiLatencies.at(-1) ?? 0) * 100) / 100,
      },
    }

    // 3. Reconnect Storm (drop 500 across Pod1/Pod2, publish 25 missed, reconnect all 500 immediately)
    for (const c of multiConn.clients) c.close()
    await new Promise((r) => setTimeout(r, 80))

    const stormLastIds = multiConn.clients.map((c) => c.lastEventId)
    const missedTags = new Map<string, string>()
    await Promise.all(
      seeded.stores.map(async (st, idx) => {
        const msgId = `00000000-0000-4000-8888-${String(idx).padStart(12, "0")}`
        const tag = `storm-${runId}-${idx}`
        missedTags.set(st.id, msgId)
        await publishInboxRealtimeWith(
          st.id,
          {
            type: "inbox.message.status_changed",
            storeId: st.id,
            conversationId: st.conversationId,
            messageId: msgId,
            deliveryStatus: "sent",
            providerMessageId: tag,
            deliveryError: null,
          },
          redis
        )
      })
    )

    await clearRateLimitKeys()
    const stormStart = performance.now()
    const ticketCount = Math.min(100, STORM_CONNECTIONS)
    const issuedStormTickets = await Promise.all(
      Array.from({ length: ticketCount }, async (_, i) => {
        const u = seeded.users[i % seeded.users.length]!
        const res = await fetch(`${pod2Url}/api/v1/realtime/ticket`, {
          method: "POST",
          headers: { authorization: `Bearer ${u.token}` },
        })
        assert.equal(res.status, 200)
        const json = (await res.json()) as { data: { ticket: string } }
        return json.data.ticket
      })
    )
    const stormTargets = Array.from({ length: STORM_CONNECTIONS }, (_, i) => {
      const u = seeded.users[i % seeded.users.length]!
      const podUrl = i % 2 === 0 ? pod2Url : pod1Url
      const prevId = stormLastIds[i % stormLastIds.length]
      const directTicket =
        i < issuedStormTickets.length ? issuedStormTickets[i] : undefined
      return {
        url: directTicket
          ? `${podUrl}/api/v1/realtime/events?ticket=${encodeURIComponent(directTicket)}&inboxStoreId=${u.storeId}&afterInboxSeq=${u.latestSeq}`
          : `${podUrl}/api/v1/stores/${u.storeId}/inbox/events?afterSeq=${u.latestSeq}`,
        headers: directTicket
          ? { ...(prevId ? { "last-event-id": prevId } : {}) }
          : {
              authorization: `Bearer ${u.token}`,
              ...(prevId ? { "last-event-id": prevId } : {}),
            },
        storeId: u.storeId,
      }
    })
    const stormBatch = await connectInBatches(stormTargets, agent, STORM_CONNECTIONS)
    const stormRecoveries = await Promise.all(
      stormBatch.clients.map(async (c, i) => {
        const expectedMsgId = missedTags.get(stormTargets[i]!.storeId)!
        await c.waitForEvent(
          (e) =>
            e.event === "inbox.message.status_changed" &&
            (e.data as { messageId?: string }).messageId === expectedMsgId,
          10_000
        )
        return true
      })
    )
    const stormElapsedMs = Math.round(performance.now() - stormStart)
    const stormM1 = await fetchMetrics(pod1Url)
    const stormM2 = await fetchMetrics(pod2Url)
    const reconnectStormResult = {
      connections: STORM_CONNECTIONS,
      directTicketConnections: issuedStormTickets.length,
      connectErrors: stormBatch.errors,
      recoveredCount: stormRecoveries.length,
      stormTotalElapsedMs: stormElapsedMs,
      streamReplaysRecorded:
        (stormM1['hangbong_sse_replay_total{source="stream"}'] ?? 0) +
        (stormM2['hangbong_sse_replay_total{source="stream"}'] ?? 0),
    }
    await closeAllClients(stormBatch.clients, pod1Url)
    await closeAllClients([], pod2Url)

    // 4. Redis Stream Retention (MAXLEN ~ 1000 + TTL ~ 3600) & DB Recovery Fallback
    const retentionStore = seeded.stores[0]!
    let retentionLastId = ""
    for (let i = 0; i < 1_250; i += 25) {
      const ids = await Promise.all(
        Array.from({ length: 25 }, (_, offset) => {
          const n = i + offset
          return publishInboxRealtimeWith(
            retentionStore.id,
            {
              type: "inbox.message.status_changed",
              storeId: retentionStore.id,
              conversationId: retentionStore.conversationId,
              messageId: `00000000-0000-4000-8777-${String(n).padStart(12, "0")}`,
              deliveryStatus: "sent",
              providerMessageId: `ret-${n}`,
              deliveryError: null,
            },
            redis
          )
        })
      )
      retentionLastId = ids.at(-1) ?? retentionLastId
    }
    const streamKey = sseStoreInboxStreamKey(retentionStore.id)
    const streamLen = await redis.xlen(streamKey)
    const streamTtl = await redis.ttl(streamKey)
    assert.ok(streamLen <= 1_150, `Expected Redis stream XLEN bounded near 1000, got ${streamLen}`)
    assert.ok(streamTtl > 0 && streamTtl <= 3_600)

    // Simulate expired/trimmed stream -> DB fallback recovery via ?afterSeq
    await redis.del(streamKey)
    const beforeDbSeq = retentionStore.latestSeq
    const dbAdded1 = await recordInboundMessage({
      storeId: retentionStore.id,
      customerId: retentionStore.customerId,
      externalChatId: 910_000_000,
      type: "text",
      body: `DB recovery check #1 ${runId}`,
      providerMessageId: `bench-dbrec-${runId}-1`,
    })
    const dbAdded2 = await recordInboundMessage({
      storeId: retentionStore.id,
      customerId: retentionStore.customerId,
      externalChatId: 910_000_000,
      type: "text",
      body: `DB recovery check #2 ${runId}`,
      providerMessageId: `bench-dbrec-${runId}-2`,
    })
    retentionStore.latestSeq = dbAdded2.message.seq

    const dbUser = retentionStore.users[0]!
    const dbClient = new BenchSseClient(
      `${pod1Url}/api/v1/stores/${retentionStore.id}/inbox/events?afterSeq=${beforeDbSeq}`,
      {
        authorization: `Bearer ${dbUser.token}`,
        "last-event-id": retentionLastId,
      },
      agent
    )
    await dbClient.connectedPromise
    await dbClient.waitForEvent(
      (e) =>
        e.event === "inbox.message.created" &&
        (e.data as { message: { id: string } }).message.id === dbAdded1.message.id
    )
    await dbClient.waitForEvent(
      (e) =>
        e.event === "inbox.message.created" &&
        (e.data as { message: { id: string } }).message.id === dbAdded2.message.id
    )
    await dbClient.waitForEvent((e) => e.event === "inbox.connected")
    const postDbMetrics = await fetchMetrics(pod1Url)
    dbClient.close()
    await new Promise((r) => setTimeout(r, 50))
    const retentionAndDbResult = {
      publishedEvents: 1250,
      observedStreamXlen: streamLen,
      observedStreamTtlSeconds: streamTtl,
      dbRecoveredMessages: 2,
      dbRecoveryCounter: postDbMetrics['hangbong_sse_replay_total{source="db"}'] ?? 0,
    }

    // 5. Slow Consumer Backpressure Stress (raw paused socket overflowing >256 writes)
    await clearRateLimitKeys()
    const slowStore = seeded.stores[1]!
    const slowUser = slowStore.users[0]!
    const fastClient = new BenchSseClient(
      `${pod1Url}/api/v1/stores/${slowStore.id}/inbox/events`,
      { authorization: `Bearer ${slowStore.users[1]!.token}` },
      agent
    )
    await fastClient.connectedPromise
    await fastClient.waitForEvent((e) => e.event === "inbox.connected")

    const metricsBeforeSlow = await fetchMetrics(pod1Url)
    const shedBefore = metricsBeforeSlow.hangbong_sse_slow_consumers_shed_total ?? 0

    const slowSocketResult = await new Promise<{
      serverShed: boolean
      shedDelta: number
      clientEndedAfterResume: boolean
    }>((resolve) => {
      const sock = net.connect(apiPort1, "127.0.0.1", () => {
        sock.write(
          `GET /api/v1/stores/${slowStore.id}/inbox/events HTTP/1.1\r\n` +
            `Host: 127.0.0.1:${apiPort1}\r\n` +
            `Accept: text/event-stream\r\n` +
            `Authorization: Bearer ${slowUser.token}\r\n\r\n`
        )
      })
      let headersDone = false
      let acc = ""
      let ended = false
      sock.on("close", () => {
        ended = true
      })
      sock.on("end", () => {
        ended = true
      })
      sock.on("data", (chunk: Buffer) => {
        if (headersDone) return
        acc += chunk.toString("utf8")
        if (acc.includes("inbox.connected")) {
          headersDone = true
          // Pause reading so TCP kernel send window + write queue fills and sheds stalled client
          sock.pause()
          void (async () => {
            const pad = "x".repeat(16_384)
            let shedDelta = 0
            for (let b = 0; b < 900; b += 50) {
              if (sock.destroyed) break
              await Promise.all(
                Array.from({ length: 50 }, (_, o) =>
                  publishInboxRealtimeWith(
                    slowStore.id,
                    {
                      type: "inbox.message.status_changed",
                      storeId: slowStore.id,
                      conversationId: slowStore.conversationId,
                      messageId: `00000000-0000-4000-8666-${String(b + o).padStart(12, "0")}`,
                      deliveryStatus: "sent",
                      providerMessageId: `slow-${b + o}-${pad}`,
                      deliveryError: null,
                    },
                    redis
                  )
                )
              )
              const m = await fetchMetrics(pod1Url)
              shedDelta =
                (m.hangbong_sse_slow_consumers_shed_total ?? 0) - shedBefore
              if (shedDelta >= 1) break
            }
            // Wait briefly for destroy FIN/RST, then resume read to verify server closed TCP stream
            sock.resume()
            const deadline = Date.now() + 3_000
            while (!ended && Date.now() < deadline) {
              await new Promise((r) => setTimeout(r, 25))
            }
            const mFinal = await fetchMetrics(pod1Url)
            const finalDelta =
              (mFinal.hangbong_sse_slow_consumers_shed_total ?? 0) - shedBefore
            sock.destroy()
            resolve({
              serverShed: finalDelta >= 1,
              shedDelta: finalDelta,
              clientEndedAfterResume: ended,
            })
          })()
        }
      })
      setTimeout(() => {
        sock.destroy()
        resolve({ serverShed: false, shedDelta: 0, clientEndedAfterResume: false })
      }, 20_000).unref()
    })

    const healthyReceived = fastClient.events.filter(
      (e) => e.event === "inbox.message.status_changed"
    ).length
    fastClient.close()
    assert.ok(slowSocketResult.serverShed, "Slow TCP consumer was not shed")
    assert.ok(slowSocketResult.clientEndedAfterResume, "Server did not close shed slow socket")
    assert.ok(healthyReceived >= 200, `Fast sibling lost events: ${healthyReceived}`)
    const slowConsumerResult = {
      pausedTcpShed: slowSocketResult.serverShed,
      clientEndedAfterResume: slowSocketResult.clientEndedAfterResume,
      slowConsumersShedDelta: slowSocketResult.shedDelta,
      healthySiblingDelivered: healthyReceived,
    }

    // 6. Worker Failure Recovery & Offline /pay/:token/check Fallback
    const recoverPr = await createPaymentRequest({
      storeId: slowStore.id,
      conversationId: slowStore.conversationId,
      customerId: slowStore.customerId,
      createdByUserId: slowUser.id,
      publicToken: `bench_pay_${runId}`,
      amountMinor: 2500,
      currency: "USD",
      title: "Bench Worker Recovery",
      khqrTier: "tier2",
      khqrMd5: `benchmd5${runId}`,
      recipientBakongAccountId: "shop@aba",
      recipientMerchantName: "BenchCafe",
      recipientMerchantCity: "Phnom Penh",
      expiresAt: new Date(Date.now() + 15 * 60_000),
    })
    const verified = await verifyPaymentRequestAtomically({
      storeId: slowStore.id,
      paymentRequestId: recoverPr.id,
      source: "provider_verified",
      providerTxRef: `bakong-bench-${runId}`,
    })
    assert.equal(verified.applied, true)
    const outboxId = verified.outboxEvents[0]!.id
    await recordOutboxEventFailure(outboxId, "simulated worker crash during bench")

    const payClient = new BenchSseClient(
      `${pod2Url}/api/v1/pay/${recoverPr.publicToken}/events`,
      {},
      agent
    )
    const payInboxClient = new BenchSseClient(
      `${pod2Url}/api/v1/stores/${slowStore.id}/inbox/events`,
      { authorization: `Bearer ${slowUser.token}` },
      agent
    )
    await Promise.all([
      payClient.waitForEvent((e) => e.event === "payment.connected"),
      payInboxClient.waitForEvent((e) => e.event === "inbox.connected"),
    ])

    const claimed = await claimPendingOutboxEvents(25)
    const targetOutbox = claimed.filter((e) => e.id === outboxId)
    assert.equal(targetOutbox.length, 1)
    const recoveryDeps: OutboxDispatchDeps = {
      publishInboxFrame: async (storeId, frame) => {
        await publishWorkerInboxFrame(storeId, frame as WorkerInboxFrame)
      },
      enqueueTelegram: async () => {},
      getCustomerChatId: async () => 910_000_001,
      hasBotToken: async () => false,
      hasDigitalFulfillment: async () => false,
      getOrderSyncProductIds: async () => [],
      markProcessed: markOutboxEventProcessed,
      recordFailure: recordOutboxEventFailure,
    }
    const dispatched = await dispatchPaymentOutboxEvents(targetOutbox, recoveryDeps)
    assert.equal(dispatched.processed, 1)

    await Promise.all([
      payClient.waitForEvent(
        (e) =>
          e.event === "payment.status_changed" &&
          (e.data as { status?: string }).status === "verified"
      ),
      payInboxClient.waitForEvent(
        (e) =>
          e.event === "payment.verified" &&
          (e.data as { paymentRequest?: { id?: string } }).paymentRequest?.id ===
            recoverPr.id
      ),
    ])
    payClient.close()
    payInboxClient.close()

    const fallbackPay = await createPaymentRequest({
      storeId: slowStore.id,
      conversationId: slowStore.conversationId,
      customerId: slowStore.customerId,
      createdByUserId: slowUser.id,
      publicToken: `bench_off_${runId}`,
      amountMinor: 1100,
      currency: "USD",
      title: "Offline Poll Fallback",
      khqrTier: "tier1",
      recipientBakongAccountId: "shop@aba",
      recipientMerchantName: "BenchCafe",
      recipientMerchantCity: "Phnom Penh",
      expiresAt: new Date(Date.now() + 15 * 60_000),
    })
    const offRes = await fetch(`${pod1Url}/api/v1/pay/${fallbackPay.publicToken}/check`, {
      method: "POST",
    })
    assert.equal(offRes.status, 200)
    await offRes.body?.cancel().catch(() => {})

    const workerRecoveryResult = {
      outboxRecovered: dispatched.processed,
      crossInstancePaySseDelivered: true,
      offlinePayCheckHttpStatus: offRes.status,
    }

    // 7. Sustained Soak Test (SOAK_SECONDS at SOAK_CONNECTIONS, bounded client memory for multi-hour runs)
    await clearRateLimitKeys()
    const soakTargets = Array.from({ length: SOAK_CONNECTIONS }, (_, i) => {
      const u = seeded.users[i % seeded.users.length]!
      return {
        url: `${pod1Url}/api/v1/stores/${u.storeId}/inbox/events`,
        headers: { authorization: `Bearer ${u.token}` },
        maxStoredEvents: 10,
      }
    })
    const soakConn = await connectInBatches(soakTargets, agent, 100)
    assert.equal(soakConn.errors, 0)
    let soakDelivered = 0
    for (const c of soakConn.clients) {
      c.onEvent = (ev) => {
        if (ev.event === "inbox.message.status_changed") {
          const tag = (ev.data as { providerMessageId?: string })?.providerMessageId
          if (tag?.startsWith("soak-")) soakDelivered += 1
        }
      }
    }

    const soakSamples: Array<{
      sec: number
      rssMb: number
      heapUsedMb: number
      eluPct: number
      deliveredSoFar: number
    }> = []
    const soakStart = Date.now()
    let tick = 0
    while (Date.now() - soakStart < SOAK_SECONDS * 1000) {
      tick += 1
      await Promise.all(
        seeded.stores.map((st, idx) =>
          publishInboxRealtimeWith(
            st.id,
            {
              type: "inbox.message.status_changed",
              storeId: st.id,
              conversationId: st.conversationId,
              messageId: `00000000-0000-4000-8555-${String(tick * 100 + idx).padStart(12, "0")}`,
              deliveryStatus: "sent",
              providerMessageId: `soak-${tick}-${idx}`,
              deliveryError: null,
            },
            redis
          )
        )
      )
      if (tick % 4 === 1 || Date.now() - soakStart >= SOAK_SECONDS * 1000) {
        const m = await fetchMetrics(pod1Url)
        soakSamples.push({
          sec: Math.round(((Date.now() - soakStart) / 1000) * 10) / 10,
          rssMb:
            Math.round(
              ((m.hangbong_process_resident_memory_bytes ?? 0) / (1024 * 1024)) * 10
            ) / 10,
          heapUsedMb:
            Math.round(
              ((m.hangbong_process_heap_used_bytes ?? 0) / (1024 * 1024)) * 10
            ) / 10,
          eluPct:
            Math.round((m.hangbong_nodejs_eventloop_utilization ?? 0) * 1000) / 10,
          deliveredSoFar: soakDelivered,
        })
      }
      await new Promise((r) => setTimeout(r, 450))
    }
    await new Promise((r) => setTimeout(r, 150))
    const expectedSoakDeliveries = tick * SOAK_CONNECTIONS
    assert.equal(soakDelivered, expectedSoakDeliveries)
    await closeAllClients(soakConn.clients, pod1Url)
    const postSoakMetrics = await fetchMetrics(pod1Url)
    const soakResult = {
      connections: SOAK_CONNECTIONS,
      durationSeconds: SOAK_SECONDS,
      publishTicks: tick,
      expectedDeliveries: expectedSoakDeliveries,
      actualDeliveries: soakDelivered,
      dropped: expectedSoakDeliveries - soakDelivered,
      rssDriftMb:
        Math.round(
          ((soakSamples.at(-1)?.rssMb ?? 0) - (soakSamples[0]?.rssMb ?? 0)) * 10
        ) / 10,
      heapDriftMb:
        Math.round(
          ((soakSamples.at(-1)?.heapUsedMb ?? 0) -
            (soakSamples[0]?.heapUsedMb ?? 0)) *
            10
        ) / 10,
      postCloseActiveClients: postSoakMetrics.hangbong_sse_clients_active ?? -1,
      samples: soakSamples,
    }

    // 8. Production Next.js Server (`next start`) + OpenSSL TLS Reverse Proxy + Network Simulation
    await clearRateLimitKeys()
    const requireFromWeb = createRequire(path.join(WEB_ROOT, "package.json"))
    const nextCli = requireFromWeb.resolve("next/dist/bin/next")
    const nextProc = spawnNodeProcess({
      cwd: WEB_ROOT,
      args: [nextCli, "start", "-p", String(nextPort), "-H", "127.0.0.1"],
      env: {
        NODE_ENV: "production",
        API_PUBLIC_URL: pod1Url,
        INBOX_MOCK: "false",
      },
      label: "next-start",
    })
    children.push(nextProc)
    await waitForHttpReady(`http://127.0.0.1:${nextPort}/login`, 25_000)

    const { keyPath, certPath } = generateSelfSignedCert(tmpDir)
    const tlsDownstreamSockets = new Set<net.Socket>()
    tlsProxyServer = https.createServer(
      {
        key: readFileSync(keyPath),
        cert: readFileSync(certPath),
      },
      (clientReq, clientRes) => {
        if (clientRes.socket) {
          tlsDownstreamSockets.add(clientRes.socket)
          clientRes.socket.on("close", () =>
            tlsDownstreamSockets.delete(clientRes.socket!)
          )
        }
        const upstreamReq = http.request(
          {
            hostname: "127.0.0.1",
            port: nextPort,
            path: clientReq.url,
            method: clientReq.method,
            headers: {
              ...clientReq.headers,
              host: `127.0.0.1:${nextPort}`,
              "x-forwarded-proto": "https",
            },
          },
          (upstreamRes) => {
            clientRes.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers)
            upstreamRes.on("data", (chunk) => {
              if (!clientRes.destroyed) clientRes.write(chunk)
            })
            upstreamRes.on("end", () => clientRes.end())
            upstreamRes.on("close", () => {
              if (!clientRes.writableEnded) clientRes.destroy()
            })
          }
        )
        const closeUpstream = () => {
          if (!upstreamReq.destroyed) upstreamReq.destroy()
        }
        clientReq.on("aborted", closeUpstream)
        clientRes.on("close", closeUpstream)
        clientReq.pipe(upstreamReq)
      }
    )
    await new Promise<void>((resolve) => {
      tlsProxyServer!.listen(tlsProxyPort, "127.0.0.1", () => resolve())
    })

    const tlsUrl = `https://127.0.0.1:${tlsProxyPort}`
    const tlsAgent = new https.Agent({ keepAlive: false, rejectUnauthorized: false })
    const proxyUser = seeded.stores[2]!.users[0]!
    const tlsClient = new BenchSseClient(
      `${tlsUrl}/api/inbox/${proxyUser.storeId}/events`,
      { cookie: `hb_session=${proxyUser.token}` },
      tlsAgent,
      true
    )
    await tlsClient.connectedPromise
    await tlsClient.waitForEvent((e) => e.event === "inbox.connected", 10_000)
    assert.match(
      String(tlsClient.responseHeaders["cache-control"] ?? ""),
      /no-transform/
    )
    assert.equal(tlsClient.responseHeaders["x-accel-buffering"], "no")

    const beforeTlsDm = performance.now()
    const tlsMsg = await recordInboundMessage({
      storeId: proxyUser.storeId,
      customerId: proxyUser.customerId,
      externalChatId: 910_000_002,
      type: "text",
      body: `TLS streamed DM ${runId}`,
      providerMessageId: `bench-tls-${runId}-1`,
    })
    await publishInboxRealtimeWith(
      proxyUser.storeId,
      {
        type: "inbox.message.created",
        storeId: proxyUser.storeId,
        conversationId: proxyUser.conversationId,
        message: tlsMsg.message,
      },
      redis
    )
    await tlsClient.waitForEvent(
      (e) =>
        e.event === "inbox.message.created" &&
        (e.data as { message?: { id?: string } }).message?.id === tlsMsg.message.id,
      10_000
    )
    const tlsLiveDeliveryMs = Math.round((performance.now() - beforeTlsDm) * 100) / 100
    const tlsCheckpointId = tlsClient.lastEventId

    // Simulate CDN proxy abrupt connection drop mid-stream + missed event recovery over TLS
    for (const s of tlsDownstreamSockets) s.destroy()
    tlsClient.close()

    const tlsMissed = await recordInboundMessage({
      storeId: proxyUser.storeId,
      customerId: proxyUser.customerId,
      externalChatId: 910_000_002,
      type: "text",
      body: `Missed across CDN drop ${runId}`,
      providerMessageId: `bench-tls-${runId}-2`,
    })
    await publishInboxRealtimeWith(
      proxyUser.storeId,
      {
        type: "inbox.message.created",
        storeId: proxyUser.storeId,
        conversationId: proxyUser.conversationId,
        message: tlsMissed.message,
      },
      redis
    )

    const tlsReconnect = new BenchSseClient(
      `${tlsUrl}/api/inbox/${proxyUser.storeId}/events?afterSeq=${tlsMsg.message.seq}`,
      {
        cookie: `hb_session=${proxyUser.token}`,
        ...(tlsCheckpointId ? { "last-event-id": tlsCheckpointId } : {}),
      },
      tlsAgent,
      true
    )
    await tlsReconnect.connectedPromise
    await tlsReconnect.waitForEvent(
      (e) =>
        e.event === "inbox.message.created" &&
        (e.data as { message?: { id?: string } }).message?.id === tlsMissed.message.id,
      10_000
    )

    // Public pay SSE route through TLS + Next.js proxy
    const tlsPayClient = new BenchSseClient(
      `${tlsUrl}/api/pay/${fallbackPay.publicToken}/events`,
      {},
      tlsAgent,
      true
    )
    await tlsPayClient.connectedPromise
    await tlsPayClient.waitForEvent((e) => e.event === "payment.connected", 10_000)

    // Simulated degraded/throttled mobile link over TLS proxy + abrupt disconnect leak check
    const throttledTlsClosed = new Promise<boolean>((resolve) => {
      const throttledReq = https.request(
        {
          hostname: "127.0.0.1",
          port: tlsProxyPort,
          path: `/api/inbox/${proxyUser.storeId}/events`,
          method: "GET",
          agent: tlsAgent,
          rejectUnauthorized: false,
          headers: {
            accept: "text/event-stream",
            cookie: `hb_session=${proxyUser.token}`,
          },
        },
        (res) => {
          res.once("data", () => {
            res.pause()
            setTimeout(() => {
              throttledReq.destroy()
              resolve(true)
            }, 80)
          })
          res.on("error", () => resolve(true))
        }
      )
      throttledReq.on("error", () => resolve(true))
      throttledReq.end()
    })
    assert.equal(await throttledTlsClosed, true)

    tlsReconnect.close()
    tlsPayClient.close()
    let activeAfterTls = -1
    const tlsCleanDeadline = Date.now() + 2_000
    while (Date.now() < tlsCleanDeadline) {
      const m = await fetchMetrics(pod1Url)
      activeAfterTls = m.hangbong_sse_clients_active ?? 0
      if (activeAfterTls === 0) break
      await new Promise((r) => setTimeout(r, 40))
    }
    assert.equal(activeAfterTls, 0, `Expected 0 leaked SSE clients after TLS close, got ${activeAfterTls}`)
    const tlsProxyResult = {
      tlsLiveDeliveryMs,
      cacheControlHeader: String(tlsClient.responseHeaders["cache-control"] ?? ""),
      xAccelBufferingHeader: String(
        tlsClient.responseHeaders["x-accel-buffering"] ?? ""
      ),
      cdnDropReconnectRecovered: true,
      publicPayTlsProxyConnected: true,
      throttledDisconnectClean: true,
      postCloseUpstreamLeaks: activeAfterTls,
    }

    // 9. Graceful SIGTERM Shutdown Validation (Pod 1 holding 100 active SSE clients + Worker)
    await clearRateLimitKeys()
    const shutdownTargets = Array.from({ length: 100 }, (_, i) => {
      const u = seeded.users[i % seeded.users.length]!
      return {
        url: `${pod1Url}/api/v1/stores/${u.storeId}/inbox/events`,
        headers: { authorization: `Bearer ${u.token}` },
      }
    })
    const shutdownConn = await connectInBatches(shutdownTargets, agent, 100)
    assert.equal(shutdownConn.errors, 0)

    const readyBefore = await fetch(`${pod1Url}/ready`)
    assert.equal(readyBefore.status, 200)
    await readyBefore.body?.cancel().catch(() => {})

    const workerReadyBefore = await fetch(`http://127.0.0.1:${workerPort}/ready`)
    assert.equal(workerReadyBefore.status, 200)
    await workerReadyBefore.body?.cancel().catch(() => {})

    const [pod1Stop, pod2Stop, workerStop, endedStreams] = await Promise.all([
      stopChildGracefully(pod1, "SIGTERM", 10_000),
      stopChildGracefully(pod2, "SIGTERM", 10_000),
      stopChildGracefully(workerProc, "SIGTERM", 15_000),
      Promise.all(shutdownConn.clients.map((c) => c.waitForEnd(5_000))),
    ])
    for (const c of shutdownConn.clients) c.close()

    assert.equal(pod1Stop.exitCode, 0)
    assert.equal(pod2Stop.exitCode, 0)
    assert.equal(workerStop.exitCode, 0)
    assert.ok(endedStreams.every(Boolean), "Not all SSE streams ended cleanly on SIGTERM")

    const gracefulShutdownResult = {
      activeClientsAtSigterm: 100,
      allStreamsClosedCleanly: endedStreams.every(Boolean),
      pod1ExitCode: pod1Stop.exitCode,
      pod1ShutdownMs: pod1Stop.elapsedMs,
      pod2ExitCode: pod2Stop.exitCode,
      pod2ShutdownMs: pod2Stop.elapsedMs,
      workerExitCode: workerStop.exitCode,
      workerShutdownMs: workerStop.elapsedMs,
    }

    const report = {
      scope: "sse-production-scale-validation",
      hardware: {
        cpus: os.cpus().length,
        memoryGb: Math.round((os.totalmem() / (1024 ** 3)) * 10) / 10,
        nodeVersion: process.version,
        postgresMaxConnections: pgMaxConnections,
        apiDbPoolMax: POOL_MAX,
      },
      capacityStages,
      multiInstanceResult,
      reconnectStormResult,
      retentionAndDbResult,
      slowConsumerResult,
      workerRecoveryResult,
      soakResult,
      tlsProxyResult,
      gracefulShutdownResult,
    }

    console.log(JSON.stringify(report, null, 2))
  } finally {
    if (tlsProxyServer) {
      tlsProxyServer.closeAllConnections?.()
      await new Promise<void>((resolve) => tlsProxyServer!.close(() => resolve()))
    }
    for (const child of children) {
      if (child.exitCode === null) {
        child.kill("SIGKILL")
      }
    }
    for (const sid of createdStoreIds) {
      await redis.del(sseStoreInboxStreamKey(sid)).catch(() => {})
    }
    await clearRateLimitKeys().catch(() => {})
    if (createdStoreIds.length > 0) {
      await db.delete(stores).where(inArray(stores.id, createdStoreIds)).catch(() => {})
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds)).catch(() => {})
    }
    rmSync(tmpDir, { recursive: true, force: true })
    agent.destroy()
    await Promise.allSettled([
      redis.quit(),
      workerRedis.quit(),
      workerQueueConnection.quit(),
    ])
    await closeDb().catch(() => {})
  }
}

await main()
