import { createHash, createHmac } from "node:crypto"
import { readFile } from "node:fs/promises"
import { resolve, sep } from "node:path"

import { findMonorepoRoot } from "@hangbong/db"

export function safePrivateMediaKey(key: string): string | null {
  const trimmed = key.trim()
  if (
    !trimmed ||
    trimmed.startsWith("/") ||
    trimmed.includes("..") ||
    trimmed.includes("\\") ||
    trimmed.includes("\0")
  ) {
    return null
  }
  if (!trimmed.startsWith("private/")) {
    return null
  }
  return trimmed
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex")
}

function hmacSha256(key: Buffer | string, value: string): Buffer {
  return createHmac("sha256", key).update(value, "utf8").digest()
}

function encodeS3Path(path: string): string {
  return path
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/")
}

async function fetchS3Object(safeKey: string): Promise<Buffer | null> {
  const endpoint = process.env.S3_ENDPOINT?.trim().replace(/\/$/, "")
  const bucket = process.env.S3_BUCKET?.trim()
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim()
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim()
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    return null
  }

  const region = process.env.S3_REGION?.trim() || "auto"
  const baseUrl = new URL(endpoint)
  const basePath = baseUrl.pathname.replace(/\/$/, "")
  const canonicalUri = `${basePath}/${encodeURIComponent(bucket)}/${encodeS3Path(safeKey)}`
  const targetUrl = `${baseUrl.origin}${canonicalUri}`

  const now = new Date()
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "")
  const dateStamp = amzDate.slice(0, 8)
  const payloadHash = sha256Hex("")

  const canonicalHeaders =
    `host:${baseUrl.host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date"
  const canonicalRequest = [
    "GET",
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n")

  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n")

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp)
  const kRegion = hmacSha256(kDate, region)
  const kService = hmacSha256(kRegion, "s3")
  const kSigning = hmacSha256(kService, "aws4_request")
  const signature = createHmac("sha256", kSigning)
    .update(stringToSign, "utf8")
    .digest("hex")

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`

  try {
    const response = await fetch(targetUrl, {
      method: "GET",
      headers: {
        "x-amz-content-sha256": payloadHash,
        "x-amz-date": amzDate,
        Authorization: authorization,
      },
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) return null
    return Buffer.from(await response.arrayBuffer())
  } catch {
    return null
  }
}

async function readLocalPrivateMedia(safeKey: string): Promise<Buffer | null> {
  const roots = [resolve(process.cwd(), "var/media")]
  const monorepoRoot = findMonorepoRoot()
  if (monorepoRoot) {
    roots.push(resolve(monorepoRoot, "apps/api/var/media"))
  }
  for (const root of roots) {
    const full = resolve(root, safeKey)
    if (full !== root && !full.startsWith(`${root}${sep}`)) continue
    try {
      return await readFile(full)
    } catch {
      // Try next fallback location.
    }
  }
  return null
}

export async function readPrivateMedia(
  objectKey: string
): Promise<Buffer | null> {
  const safeKey = safePrivateMediaKey(objectKey)
  if (!safeKey) return null

  const fromS3 = await fetchS3Object(safeKey)
  if (fromS3) return fromS3

  return readLocalPrivateMedia(safeKey)
}
