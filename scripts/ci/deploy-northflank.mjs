#!/usr/bin/env node
import { appendFileSync } from "node:fs"

const NORTHFLANK_API = "https://api.northflank.com/v1"

function requiredEnv(name) {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return value
}

function writeGithubOutput(key, value) {
  const outPath = process.env.GITHUB_OUTPUT
  if (!outPath || !value) return
  appendFileSync(outPath, `${key}=${value}\n`, "utf8")
}

async function northflankFetch(path, token, init = {}) {
  const response = await fetch(`${NORTHFLANK_API}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
  })
  const text = await response.text()
  let parsed = null
  try {
    parsed = text ? JSON.parse(text) : null
  } catch {
    parsed = { raw: text }
  }
  if (!response.ok) {
    throw new Error(
      `Northflank API ${init.method ?? "GET"} ${path} failed (${response.status}): ${JSON.stringify(parsed)}`
    )
  }
  return parsed
}

function extractCurrentImage(servicePayload) {
  return (
    servicePayload?.data?.deployment?.external?.imagePath ??
    servicePayload?.deployment?.external?.imagePath ??
    ""
  )
}

function extractDeployStatus(servicePayload) {
  return (
    servicePayload?.data?.status?.deployment?.status ??
    servicePayload?.data?.deployment?.status ??
    servicePayload?.status?.deployment?.status ??
    "UNKNOWN"
  )
}

async function main() {
  const args = process.argv.slice(2)
  const dryRun = args.includes("--dry-run")
  const subcommand = args.find((arg) => !arg.startsWith("--")) ?? "deploy"

  if (subcommand !== "deploy") {
    throw new Error(`Unsupported subcommand: ${subcommand}`)
  }

  const projectId = requiredEnv("NORTHFLANK_PROJECT_ID")
  const serviceId = requiredEnv("NORTHFLANK_SERVICE_ID")
  const imagePath = requiredEnv("IMAGE_PATH")
  const credentialId = process.env.NORTHFLANK_REGISTRY_CREDENTIAL_ID?.trim()
  const timeoutSeconds = Number(process.env.DEPLOY_TIMEOUT_SECONDS ?? 300)

  if (
    process.env.ALLOW_MUTABLE_TAG !== "true" &&
    !imagePath.includes("@sha256:")
  ) {
    throw new Error(
      `IMAGE_PATH must be an immutable @sha256 digest (got "${imagePath}")`
    )
  }

  const payload = {
    external: {
      imagePath,
      ...(credentialId ? { credentials: credentialId } : {}),
    },
  }

  if (dryRun) {
    console.log(
      JSON.stringify({
        dryRun: true,
        projectId,
        serviceId,
        endpoint: `${NORTHFLANK_API}/projects/${projectId}/services/${serviceId}/deployment`,
        payload,
        timeoutSeconds,
      })
    )
    return
  }

  const token = requiredEnv("NORTHFLANK_API_TOKEN")
  const servicePath = `/projects/${encodeURIComponent(projectId)}/services/${encodeURIComponent(serviceId)}`

  const currentService = await northflankFetch(servicePath, token)
  const previousImage = extractCurrentImage(currentService)
  if (previousImage) {
    writeGithubOutput("previous_image", previousImage)
    console.log(`Recorded previous image: ${previousImage}`)
  }

  console.log(`Deploying ${imagePath} to Northflank service ${serviceId}...`)
  await northflankFetch(`${servicePath}/deployment`, token, {
    method: "PATCH",
    body: JSON.stringify(payload),
  })

  const deadline = Date.now() + timeoutSeconds * 1000
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10_000))
    const state = await northflankFetch(servicePath, token)
    const activeImage = extractCurrentImage(state)
    const status = String(extractDeployStatus(state)).toUpperCase()
    console.log(`Northflank status=${status} image=${activeImage || "unknown"}`)

    if (
      (status === "COMPLETED" || status === "RUNNING") &&
      activeImage === imagePath
    ) {
      console.log(`Northflank deployment succeeded for ${serviceId}`)
      return
    }
    if (
      status === "FAILED" ||
      status === "CRASHED" ||
      status === "CANCELLED"
    ) {
      throw new Error(`Northflank deployment entered failure state: ${status}`)
    }
  }

  throw new Error(
    `Timed out after ${timeoutSeconds}s waiting for Northflank service ${serviceId}`
  )
}

main().catch((error) => {
  console.error(`deploy-northflank: ERROR: ${error.message}`)
  process.exit(1)
})
