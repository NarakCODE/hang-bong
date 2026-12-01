#!/usr/bin/env node
import { randomUUID } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"

const require = createRequire(new URL("../apps/api/package.json", import.meta.url))
const {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} = require("@aws-sdk/client-s3")

function parseArgs(argv) {
  let envPath = null
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === "--env" && argv[i + 1]) {
      envPath = argv[i + 1]
      i += 1
    } else if (arg?.startsWith("--env=")) {
      envPath = arg.slice("--env=".length)
    }
  }
  return { envPath }
}

function loadEnvFile(filePath) {
  const abs = resolve(process.cwd(), filePath)
  if (!existsSync(abs)) {
    throw new Error(`Env file not found: ${filePath}`)
  }
  const values = {}
  for (const line of readFileSync(abs, "utf8").split("\n")) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith("#")) continue
    const sep = trimmed.indexOf("=")
    if (sep <= 0) continue
    const key = trimmed.slice(0, sep).trim()
    let val = trimmed.slice(sep + 1).trim()
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1)
    }
    values[key] = val
  }
  return values
}

function errorSummary(err) {
  if (!err || typeof err !== "object") return String(err)
  const name = typeof err.name === "string" ? err.name : "Error"
  const code = typeof err.Code === "string" ? err.Code : ""
  const status = err.$metadata?.httpStatusCode
  const msg = typeof err.message === "string" ? err.message : ""
  return [name, status, code, msg].filter(Boolean).join(" ")
}

async function main() {
  const { envPath } = parseArgs(process.argv.slice(2))
  const source = envPath ? loadEnvFile(envPath) : process.env
  const get = (k) => source[k]?.trim() || ""

  const endpoint = get("S3_ENDPOINT").replace(/\/$/, "")
  const region = get("S3_REGION") || "auto"
  const bucket = get("S3_BUCKET")
  const accessKeyId = get("S3_ACCESS_KEY_ID")
  const secretAccessKey = get("S3_SECRET_ACCESS_KEY")
  const publicBaseUrl = get("S3_PUBLIC_BASE_URL").replace(/\/$/, "")

  const missing = [
    ["S3_ENDPOINT", endpoint],
    ["S3_BUCKET", bucket],
    ["S3_ACCESS_KEY_ID", accessKeyId],
    ["S3_SECRET_ACCESS_KEY", secretAccessKey],
  ]
    .filter(([, v]) => !v)
    .map(([k]) => k)

  if (missing.length > 0) {
    throw new Error(`Missing required S3/R2 env vars: ${missing.join(", ")}`)
  }

  console.log(`verify-r2: endpoint=${endpoint} region=${region} bucket=${bucket}`)

  const client = new S3Client({
    region,
    endpoint,
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: { accessKeyId, secretAccessKey },
  })

  await client.send(new HeadBucketCommand({ Bucket: bucket }))
  console.log("verify-r2: HeadBucket PASS")

  const probeKey = `stores/_r2-smoke-${randomUUID()}.txt`
  const probeBody = `hangbong-r2-smoke-${Date.now()}`
  let uploaded = false

  try {
    try {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: probeKey,
          Body: Buffer.from(probeBody, "utf8"),
          ContentType: "text/plain; charset=utf-8",
        })
      )
      uploaded = true
      console.log(`verify-r2: PutObject PASS (${probeKey})`)
    } catch (err) {
      const status = err?.$metadata?.httpStatusCode
      if (status === 403 || err?.name === "AccessDenied") {
        throw new Error(
          `PutObject failed (${errorSummary(err)}). Ensure the R2 API token has "Object Read & Write" permission on bucket "${bucket}", not "Object Read only".`
        )
      }
      throw new Error(`PutObject failed: ${errorSummary(err)}`)
    }

    const got = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: probeKey })
    )
    const bodyText = got.Body
      ? Buffer.from(await got.Body.transformToByteArray()).toString("utf8")
      : ""
    if (bodyText !== probeBody) {
      throw new Error("GetObject content mismatch")
    }
    console.log("verify-r2: GetObject PASS")

    if (publicBaseUrl) {
      const publicUrl = `${publicBaseUrl}/${probeKey}`
      const res = await fetch(publicUrl, { signal: AbortSignal.timeout(10_000) })
      if (!res.ok) {
        throw new Error(
          `Public URL check failed (${res.status}) for ${publicUrl}. Enable r2.dev or custom domain public access on "${bucket}", or leave S3_PUBLIC_BASE_URL blank to serve via API /media/*.`
        )
      }
      const fetched = await res.text()
      if (fetched !== probeBody) {
        throw new Error(`Public URL body mismatch for ${publicUrl}`)
      }
      console.log(`verify-r2: Public URL GET PASS (${publicBaseUrl})`)
    } else {
      console.log(
        "verify-r2: S3_PUBLIC_BASE_URL not set (API will serve objects via /media/* proxy)"
      )
    }
  } finally {
    if (uploaded) {
      await client
        .send(new DeleteObjectCommand({ Bucket: bucket, Key: probeKey }))
        .then(() => console.log("verify-r2: DeleteObject cleanup PASS"))
        .catch((err) =>
          console.warn(`verify-r2: cleanup warning: ${errorSummary(err)}`)
        )
    }
  }

  console.log("verify-r2: ALL CHECKS PASSED")
}

main().catch((err) => {
  console.error(`verify-r2: ERROR: ${err instanceof Error ? err.message : String(err)}`)
  process.exit(1)
})
