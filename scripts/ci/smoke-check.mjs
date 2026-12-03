#!/usr/bin/env node

function requiredEnv(name) {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return value.replace(/\/+$/, "")
}

async function fetchWithTimeout(target, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(target.url, {
      method: target.method ?? "GET",
      signal: controller.signal,
      headers: {
        "user-agent": "hangbong-ci-smoke/1.0",
        ...(target.headers ?? {}),
      },
    })
  } finally {
    clearTimeout(timer)
  }
}

async function evaluateResponse(target, response) {
  const expectedStatuses = target.expectedStatuses ?? [200]
  if (!expectedStatuses.includes(response.status)) {
    await response.body?.cancel().catch(() => {})
    return `HTTP ${response.status}`
  }

  if (target.requiredHeaders) {
    for (const [headerName, expectedValue] of Object.entries(
      target.requiredHeaders
    )) {
      const actual = response.headers.get(headerName)
      if (actual !== expectedValue) {
        await response.body?.cancel().catch(() => {})
        return `header ${headerName} expected "${expectedValue}", got "${actual ?? ""}"`
      }
    }
  }

  if (target.expectJsonOk) {
    const body = await response.json()
    if (body?.data?.ok !== true) {
      return `unexpected JSON payload: ${JSON.stringify(body)}`
    }
    if (
      target.expectRealtimeSubscriberOk &&
      body?.data?.checks?.realtimeSubscriber !== "ok"
    ) {
      return `realtimeSubscriber not ok: ${JSON.stringify(body?.data?.checks)}`
    }
    return null
  }

  if (target.expectBodyIncludes) {
    const text = await response.text()
    if (!text.includes(target.expectBodyIncludes)) {
      return `response missing "${target.expectBodyIncludes}"`
    }
    return null
  }

  await response.body?.cancel().catch(() => {})
  return null
}

async function checkTarget(target, retries, delayMs, timeoutMs) {
  let lastError = "unknown error"
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const response = await fetchWithTimeout(target, timeoutMs)
      const failure = await evaluateResponse(target, response)
      if (!failure) {
        console.log(`smoke-check: PASS ${target.name} (${target.url})`)
        return
      }
      lastError = failure
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }

    if (attempt < retries) {
      console.log(
        `smoke-check: waiting for ${target.name} (${attempt}/${retries}): ${lastError}`
      )
      await new Promise((resolve) => setTimeout(resolve, delayMs))
    }
  }
  throw new Error(
    `${target.name} (${target.url}) failed after ${retries} attempts: ${lastError}`
  )
}

async function main() {
  const dryRun = process.argv.includes("--dry-run")
  const verifySse =
    process.env.SMOKE_VERIFY_SSE === "true" ||
    process.argv.includes("--verify-sse")
  const apiBase = requiredEnv("API_PUBLIC_URL")
  const webBase = requiredEnv("WEB_PUBLIC_URL")
  const workerBase = process.env.WORKER_HEALTH_URL?.trim().replace(/\/+$/, "")
  const slug = process.env.SMOKE_STOREFRONT_SLUG?.trim()
  const metricsToken = process.env.METRICS_TOKEN?.trim()

  const retries = Number(process.env.SMOKE_RETRIES ?? 18)
  const delayMs = Number(process.env.SMOKE_DELAY_MS ?? 5000)
  const timeoutMs = Number(process.env.SMOKE_TIMEOUT_MS ?? 10000)

  const targets = [
    { name: "api-health", url: `${apiBase}/health`, expectJsonOk: true },
    {
      name: "api-ready",
      url: `${apiBase}/ready`,
      expectJsonOk: true,
      expectRealtimeSubscriberOk: verifySse,
    },
    { name: "web-login", url: `${webBase}/login`, expectJsonOk: false },
  ]

  if (verifySse) {
    const webOrigin = new URL(webBase).origin
    targets.push(
      {
        name: "api-metrics-restricted",
        url: `${apiBase}/metrics`,
        expectedStatuses: [403],
      },
      {
        name: "api-proxy-chain-restricted",
        url: `${apiBase}/health/proxy-chain`,
        expectedStatuses: [403],
      },
      {
        name: "api-sse-ticket-auth",
        method: "POST",
        url: `${apiBase}/api/v1/realtime/ticket`,
        expectedStatuses: [401],
      },
      {
        name: "web-sse-ticket-auth",
        method: "POST",
        url: `${webBase}/api/realtime/ticket`,
        expectedStatuses: [401],
      },
      {
        name: "api-cors-preflight",
        method: "OPTIONS",
        url: `${apiBase}/api/v1/realtime/events`,
        headers: {
          origin: webOrigin,
          "access-control-request-method": "GET",
          "access-control-request-headers": "last-event-id",
        },
        expectedStatuses: [200, 204],
        requiredHeaders: {
          "access-control-allow-origin": webOrigin,
        },
      }
    )
    if (metricsToken) {
      targets.push({
        name: "api-metrics-auth",
        url: `${apiBase}/metrics`,
        headers: { authorization: `Bearer ${metricsToken}` },
        expectedStatuses: [200],
        expectBodyIncludes: "hangbong_sse_clients_active",
      })
    }
  }

  if (slug) {
    targets.push({
      name: "web-storefront",
      url: `${webBase}/s/${encodeURIComponent(slug)}`,
      expectJsonOk: false,
    })
  }
  if (workerBase) {
    targets.push({
      name: "worker-health",
      url: `${workerBase}/health`,
      expectJsonOk: true,
    })
  }

  if (dryRun) {
    const sanitizedTargets = targets.map(({ headers: _h, ...rest }) => rest)
    console.log(
      JSON.stringify({
        dryRun: true,
        verifySse,
        retries,
        delayMs,
        timeoutMs,
        targets: sanitizedTargets,
      })
    )
    return
  }

  for (const target of targets) {
    await checkTarget(target, retries, delayMs, timeoutMs)
  }

  console.log(`smoke-check: ALL ${targets.length} CHECKS PASSED`)
}

main().catch((error) => {
  console.error(`smoke-check: ERROR: ${error.message}`)
  process.exit(1)
})
