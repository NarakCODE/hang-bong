import { createHash, createHmac } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, resolve, sep } from "node:path"

import { findMonorepoRoot } from "@hangbong/db"

export function safeAnyMediaKey(key: string): string | null {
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
  return trimmed
}

export function safePrivateMediaKey(key: string): string | null {
  const safeKey = safeAnyMediaKey(key)
  if (!safeKey || !safeKey.startsWith("private/")) {
    return null
  }
  return safeKey
}

export function isStoreScopedPrivateInboxKey(
  storeId: string,
  key: string
): boolean {
  const safeKey = safePrivateMediaKey(key)
  if (!safeKey) return false
  return safeKey.startsWith(`private/inbox/${storeId}/`)
}

export type SniffedImage = {
  mimeType: "image/jpeg" | "image/png" | "image/webp" | "image/gif"
  ext: "jpg" | "png" | "webp" | "gif"
}

export function sniffImageMimeType(bytes: Buffer): SniffedImage | null {
  if (bytes.length < 12) return null
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mimeType: "image/jpeg", ext: "jpg" }
  }
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { mimeType: "image/png", ext: "png" }
  }
  if (
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mimeType: "image/webp", ext: "webp" }
  }
  const gifHeader = bytes.subarray(0, 6).toString("ascii")
  if (gifHeader === "GIF87a" || gifHeader === "GIF89a") {
    return { mimeType: "image/gif", ext: "gif" }
  }
  return null
}

export type SniffedAudio = {
  mimeType:
    | "audio/mp4"
    | "audio/mpeg"
    | "audio/ogg"
    | "audio/wav"
    | "audio/webm"
    | "audio/aac"
    | "audio/amr"
    | "audio/flac"
  ext: "m4a" | "mp3" | "ogg" | "wav" | "webm" | "aac" | "amr" | "flac"
}

export function sniffAudioMimeType(bytes: Buffer): SniffedAudio | null {
  if (bytes.length < 4) return null
  if (bytes.subarray(0, 4).toString("ascii") === "OggS") {
    return { mimeType: "audio/ogg", ext: "ogg" }
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WAVE"
  ) {
    return { mimeType: "audio/wav", ext: "wav" }
  }
  if (bytes.subarray(0, 4).toString("ascii") === "fLaC") {
    return { mimeType: "audio/flac", ext: "flac" }
  }
  if (bytes.length >= 5 && bytes.subarray(0, 5).toString("ascii") === "#!AMR") {
    return { mimeType: "audio/amr", ext: "amr" }
  }
  if (
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return { mimeType: "audio/webm", ext: "webm" }
  }
  // ISO Base Media container (MP4 / M4A / 3GP — Facebook Messenger voice note format).
  if (bytes.length >= 12 && bytes.subarray(4, 8).toString("ascii") === "ftyp") {
    return { mimeType: "audio/mp4", ext: "m4a" }
  }
  if (bytes.subarray(0, 3).toString("ascii") === "ID3") {
    return { mimeType: "audio/mpeg", ext: "mp3" }
  }
  // ADTS AAC frame sync (12 sync bits 0xFFF, layer bits 00).
  if (bytes[0] === 0xff && (bytes[1]! & 0xf6) === 0xf0) {
    return { mimeType: "audio/aac", ext: "aac" }
  }
  // MPEG Layer I/II/III frame sync (11 sync bits, non-zero layer bits).
  if (
    bytes[0] === 0xff &&
    (bytes[1]! & 0xe0) === 0xe0 &&
    (bytes[1]! & 0x06) !== 0x00
  ) {
    return { mimeType: "audio/mpeg", ext: "mp3" }
  }
  return null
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

async function signAndFetchS3(input: {
  method: "GET" | "PUT"
  safeKey: string
  body?: Buffer
  contentType?: string
}): Promise<Response | null> {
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
  const canonicalUri = `${basePath}/${encodeURIComponent(bucket)}/${encodeS3Path(input.safeKey)}`
  const targetUrl = `${baseUrl.origin}${canonicalUri}`

  const now = new Date()
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "")
  const dateStamp = amzDate.slice(0, 8)
  const payloadHash = input.body
    ? createHash("sha256").update(input.body).digest("hex")
    : sha256Hex("")

  const headerLines = [
    ...(input.contentType ? [`content-type:${input.contentType}`] : []),
    `host:${baseUrl.host}`,
    `x-amz-content-sha256:${payloadHash}`,
    `x-amz-date:${amzDate}`,
  ]
  const signedHeadersList = [
    ...(input.contentType ? ["content-type"] : []),
    "host",
    "x-amz-content-sha256",
    "x-amz-date",
  ]
  const canonicalHeaders = `${headerLines.join("\n")}\n`
  const signedHeaders = signedHeadersList.join(";")
  const canonicalRequest = [
    input.method,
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

  return fetch(targetUrl, {
    method: input.method,
    headers: {
      ...(input.contentType ? { "content-type": input.contentType } : {}),
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      Authorization: authorization,
    },
    ...(input.body ? { body: new Uint8Array(input.body) } : {}),
    signal: AbortSignal.timeout(15_000),
  })
}

async function fetchS3Object(safeKey: string): Promise<Buffer | null> {
  try {
    const response = await signAndFetchS3({ method: "GET", safeKey })
    if (!response || !response.ok) return null
    return Buffer.from(await response.arrayBuffer())
  } catch {
    return null
  }
}

async function putS3Object(
  safeKey: string,
  body: Buffer,
  contentType: string
): Promise<boolean> {
  const endpoint = process.env.S3_ENDPOINT?.trim()
  const bucket = process.env.S3_BUCKET?.trim()
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim()
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim()
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    return false
  }
  const response = await signAndFetchS3({
    method: "PUT",
    safeKey,
    body,
    contentType,
  })
  if (!response || !response.ok) {
    throw new Error(`S3 upload failed (${response?.status ?? "no_response"})`)
  }
  return true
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

async function writeLocalMedia(
  safeKey: string,
  body: Buffer,
  localRootOverride?: string
): Promise<void> {
  const monorepoRoot = findMonorepoRoot()
  const root =
    localRootOverride ??
    (monorepoRoot
      ? resolve(monorepoRoot, "apps/api/var/media")
      : resolve(process.cwd(), "var/media"))
  const full = resolve(root, safeKey)
  if (full !== root && !full.startsWith(`${root}${sep}`)) {
    throw new Error("Invalid media key")
  }
  await mkdir(dirname(full), { recursive: true })
  await writeFile(full, body)
}

export async function uploadPrivateMedia(
  key: string,
  body: Buffer,
  contentType: string,
  options?: { localRoot?: string }
): Promise<string> {
  const safeKey = safePrivateMediaKey(key)
  if (!safeKey) {
    throw new Error("Invalid private media key")
  }
  const storedS3 = await putS3Object(safeKey, body, contentType)
  if (!storedS3) {
    await writeLocalMedia(safeKey, body, options?.localRoot)
  }
  return safeKey
}

export async function uploadPublicMedia(
  key: string,
  body: Buffer,
  contentType: string,
  options?: { localRoot?: string }
): Promise<string> {
  const safeKey = safeAnyMediaKey(key)
  if (!safeKey || safeKey.startsWith("private/")) {
    throw new Error("Invalid public media key")
  }
  const storedS3 = await putS3Object(safeKey, body, contentType)
  if (!storedS3) {
    await writeLocalMedia(safeKey, body, options?.localRoot)
  }
  return `/media/${safeKey}`
}

export async function readMediaObject(
  objectKey: string
): Promise<Buffer | null> {
  const safeKey = safeAnyMediaKey(objectKey)
  if (!safeKey) return null

  const fromS3 = await fetchS3Object(safeKey)
  if (fromS3) return fromS3

  return readLocalPrivateMedia(safeKey)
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
