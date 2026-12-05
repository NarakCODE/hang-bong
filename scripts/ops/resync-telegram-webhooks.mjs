#!/usr/bin/env node
import { parseArgs } from "node:util"

const { values } = parseArgs({
  options: {
    "api-url": { type: "string" },
    token: { type: "string" },
    "dry-run": { type: "boolean", default: false },
    "include-suspended": { type: "boolean", default: false },
    "delay-ms": { type: "string", default: "250" },
    help: { type: "boolean", short: "h", default: false },
  },
})

if (values.help) {
  console.log(`Usage:
  API_PUBLIC_URL=https://api.example.com ADMIN_TOKEN=<jwt> \\
    node scripts/ops/resync-telegram-webhooks.mjs [--dry-run] [--include-suspended] [--delay-ms 250]

Flags:
  --api-url <url>        Base URL of HangBong API (or set API_PUBLIC_URL)
  --token <jwt>          Super-admin Bearer JWT with stores:suspend permission (or set ADMIN_TOKEN)
  --dry-run              List matching stores without calling /webhook/resync
  --include-suspended    Also resync suspended stores (default skips them)
  --delay-ms <ms>        Delay between resync requests (default: 250)`)
  process.exit(0)
}

const rawApiUrl = (values["api-url"] ?? process.env.API_PUBLIC_URL ?? "").trim()
const token = (values.token ?? process.env.ADMIN_TOKEN ?? "").trim()
const dryRun = Boolean(values["dry-run"])
const includeSuspended = Boolean(values["include-suspended"])
const delayMs = Number(values["delay-ms"] ?? "250")

if (!rawApiUrl || !/^https?:\/\//i.test(rawApiUrl)) {
  console.error("Error: --api-url or API_PUBLIC_URL must be a valid http(s) URL.")
  process.exit(1)
}
if (!token) {
  console.error("Error: --token or ADMIN_TOKEN (super-admin Bearer JWT) is required.")
  process.exit(1)
}
if (!Number.isFinite(delayMs) || delayMs < 0) {
  console.error("Error: --delay-ms must be a non-negative number.")
  process.exit(1)
}

const apiBase = rawApiUrl.replace(/\/+$/, "")
const headers = {
  Authorization: `Bearer ${token}`,
  Accept: "application/json",
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function listAllStores() {
  const stores = []
  let cursor = null
  for (let page = 0; page < 1000; page++) {
    const url = new URL(`${apiBase}/api/v1/admin/stores`)
    url.searchParams.set("limit", "100")
    if (cursor) url.searchParams.set("cursor", cursor)

    const res = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) })
    const body = await res.json().catch(() => null)
    if (!res.ok) {
      throw new Error(
        `GET ${url.pathname} failed (${res.status}): ${JSON.stringify(body)}`
      )
    }
    const batch = Array.isArray(body?.data) ? body.data : []
    stores.push(...batch)
    if (!body?.meta?.hasMore || !body?.meta?.nextCursor) break
    cursor = body.meta.nextCursor
  }
  return stores
}

async function resyncStore(storeId) {
  const url = `${apiBase}/api/v1/admin/stores/${encodeURIComponent(storeId)}/webhook/resync`
  const res = await fetch(url, {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(20_000),
  })
  const body = await res.json().catch(() => null)
  if (!res.ok) {
    throw new Error(
      `HTTP ${res.status}: ${body?.error?.message ?? JSON.stringify(body)}`
    )
  }
  return body?.data ?? body
}

const allStores = await listAllStores()
const connected = allStores.filter((s) => s.botConnected === true)
const targets = includeSuspended
  ? connected
  : connected.filter((s) => s.status !== "suspended")
const skippedSuspended = connected.length - targets.length

console.log(
  `Found ${allStores.length} stores (${connected.length} with connected bot, ${targets.length} targeted${skippedSuspended ? `, ${skippedSuspended} suspended skipped` : ""}).`
)

if (targets.length === 0) {
  console.log("Nothing to resync.")
  process.exit(0)
}

if (dryRun) {
  for (const s of targets) {
    console.log(
      `[DRY-RUN] would POST /api/v1/admin/stores/${s.id}/webhook/resync  slug=${s.slug}  bot=@${s.botUsername ?? "unknown"}  status=${s.status}`
    )
  }
  process.exit(0)
}

let okCount = 0
let failCount = 0

for (let i = 0; i < targets.length; i++) {
  const s = targets[i]
  try {
    await resyncStore(s.id)
    okCount++
    console.log(
      `[OK]   ${s.id}  slug=${s.slug}  bot=@${s.botUsername ?? "unknown"}`
    )
  } catch (err) {
    failCount++
    console.error(
      `[FAIL] ${s.id}  slug=${s.slug}  bot=@${s.botUsername ?? "unknown"}  error=${err instanceof Error ? err.message : String(err)}`
    )
  }
  if (delayMs > 0 && i < targets.length - 1) await sleep(delayMs)
}

console.log(`Done: ${okCount} succeeded, ${failCount} failed.`)
process.exit(failCount > 0 ? 1 : 0)
