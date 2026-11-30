#!/usr/bin/env node

function requiredEnv(name) {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return value.replace(/\/+$/, "")
}

async function fetchWithTimeout(url, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, {
      method: "GET",
      signal: controller.signal,
      headers: { "user-agent": "hangbong-ci-smoke/1.0" },
    })
  } finally {
    clearTimeout(timer)
  }
}

async function checkTarget(target, retries, delayMs, timeoutMs) {
  let lastError = "unknown error"
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const response = await fetchWithTimeout(target.url, timeoutMs)
      if (response.status !== 200) {
        lastError = `HTTP ${response.status}`
      } else if (target.expectJsonOk) {
        const body = await response.json()
        if (body?.data?.ok === true) {
          console.log(`smoke-check: PASS ${target.name} (${target.url})`)
          return
        }
        lastError = `unexpected JSON payload: ${JSON.stringify(body)}`
      } else {
        console.log(`smoke-check: PASS ${target.name} (${target.url})`)
        return
      }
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
  throw new Error(`${target.name} (${target.url}) failed after ${retries} attempts: ${lastError}`)
}

async function main() {
  const dryRun = process.argv.includes("--dry-run")
  const apiBase = requiredEnv("API_PUBLIC_URL")
  const webBase = requiredEnv("WEB_PUBLIC_URL")
  const workerBase = process.env.WORKER_HEALTH_URL?.trim().replace(/\/+$/, "")
  const slug = process.env.SMOKE_STOREFRONT_SLUG?.trim()

  const retries = Number(process.env.SMOKE_RETRIES ?? 18)
  const delayMs = Number(process.env.SMOKE_DELAY_MS ?? 5000)
  const timeoutMs = Number(process.env.SMOKE_TIMEOUT_MS ?? 10000)

  const targets = [
    { name: "api-health", url: `${apiBase}/health`, expectJsonOk: true },
    { name: "api-ready", url: `${apiBase}/ready`, expectJsonOk: true },
    { name: "web-login", url: `${webBase}/login`, expectJsonOk: false },
  ]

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
    console.log(
      JSON.stringify({ dryRun: true, retries, delayMs, timeoutMs, targets })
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
