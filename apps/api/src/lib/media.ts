import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3"
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises"
import { dirname, resolve, sep } from "node:path"

import { env } from "../env.js"
import {
  extractMediaKeyFromUrl,
  getR2ConfigStatus,
  inferContentType,
  isPrivateMediaKey,
  isRejectedPublicMediaKey,
  isStoreOwnedMediaKey,
  resolveMediaUrlWithConfig,
  safeMediaKey,
  type R2ConfigStatus,
} from "./media-pure.js"
import {
  isTelegramBotFileUrl,
  redactTelegramSecrets,
} from "./telegram-redact.js"

export {
  inferContentType,
  isPrivateMediaKey,
  isRejectedPublicMediaKey,
  isStoreOwnedMediaKey,
  isTelegramBotFileUrl,
  redactTelegramSecrets,
  safeMediaKey,
}

const localRoot = resolve(process.cwd(), "var/media")

let client: S3Client | undefined

export function r2ConfigStatus(): R2ConfigStatus {
  return getR2ConfigStatus({
    endpoint: env.S3_ENDPOINT,
    bucket: env.S3_BUCKET,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  })
}

export function r2Enabled(): boolean {
  return r2ConfigStatus().status === "enabled"
}

function s3ErrorInfo(error: unknown): {
  name: string
  code: string | null
  statusCode: number | null
} {
  if (!error || typeof error !== "object") {
    return { name: "UnknownError", code: null, statusCode: null }
  }
  const record = error as {
    name?: unknown
    Code?: unknown
    $metadata?: { httpStatusCode?: unknown }
  }
  return {
    name: typeof record.name === "string" ? record.name : "Error",
    code: typeof record.Code === "string" ? record.Code : null,
    statusCode:
      typeof record.$metadata?.httpStatusCode === "number"
        ? record.$metadata.httpStatusCode
        : null,
  }
}

function s3(): S3Client {
  if (!client) {
    client = new S3Client({
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT,
      forcePathStyle: true,
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY_ID ?? "",
        secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? "",
      },
    })
  }
  return client
}

async function storeMediaBytes(
  safeKey: string,
  body: Buffer,
  contentType: string
): Promise<"s3" | "local"> {
  if (!r2Enabled() || !env.S3_BUCKET) {
    await saveLocalBytes(safeKey, body)
    return "local"
  }
  try {
    await s3().send(
      new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: safeKey,
        Body: body,
        ContentType: contentType,
      })
    )
    return "s3"
  } catch (error) {
    console.error(
      JSON.stringify({
        scope: "media",
        event: "upload_failed",
        bucket: env.S3_BUCKET,
        key: safeKey,
        ...s3ErrorInfo(error),
      })
    )
    throw error
  }
}

export async function uploadMedia(
  key: string,
  body: Buffer,
  contentType: string
): Promise<string> {
  const safeKey = safeMediaKey(key)
  if (!safeKey) throw new Error("Invalid media key")
  const location = await storeMediaBytes(safeKey, body, contentType)
  if (location === "s3" && env.S3_PUBLIC_BASE_URL) {
    return `${env.S3_PUBLIC_BASE_URL}/${safeKey}`
  }
  return `${env.API_PUBLIC_URL}/media/${safeKey}`
}

export async function uploadPrivateMedia(
  key: string,
  body: Buffer,
  contentType: string
): Promise<string> {
  const safeKey = safeMediaKey(key)
  if (!safeKey || !isPrivateMediaKey(safeKey)) {
    throw new Error("Invalid private media key")
  }
  await storeMediaBytes(safeKey, body, contentType)
  return safeKey
}

export function resolveMediaUrlSync(stored: string | null): string | null {
  return resolveMediaUrlWithConfig(stored, {
    apiPublicUrl: env.API_PUBLIC_URL,
    s3PublicBaseUrl: env.S3_PUBLIC_BASE_URL,
  })
}

export async function resolveMediaUrl(
  stored: string | null
): Promise<string | null> {
  return resolveMediaUrlSync(stored)
}

export function extractMediaKey(url: string | null): string | null {
  return extractMediaKeyFromUrl(url, env.API_PUBLIC_URL, env.S3_PUBLIC_BASE_URL)
}

export function resolveMediaObjectKeyUrl(objectKey: string): string {
  const safeKey = safeMediaKey(objectKey)
  if (!safeKey) throw new Error("Invalid media key")
  return (
    resolveMediaUrlSync(`r2:${safeKey}`) ??
    `${env.API_PUBLIC_URL.replace(/\/+$/, "")}/media/${safeKey}`
  )
}

export async function deleteMedia(key: string): Promise<void> {
  const safeKey = safeMediaKey(key)
  if (!safeKey || isRejectedPublicMediaKey(safeKey)) {
    throw new Error("Invalid or protected media key")
  }
  if (r2Enabled() && env.S3_BUCKET) {
    try {
      await s3().send(
        new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: safeKey })
      )
    } catch (error) {
      const info = s3ErrorInfo(error)
      if (
        info.name !== "NoSuchKey" &&
        info.code !== "NoSuchKey" &&
        info.statusCode !== 404
      ) {
        console.error(
          JSON.stringify({
            scope: "media",
            event: "delete_failed",
            bucket: env.S3_BUCKET,
            key: safeKey,
            ...info,
          })
        )
        throw error
      }
    }
  }
  const full = safePath(safeKey)
  if (full) {
    await unlink(full).catch((error: NodeJS.ErrnoException) => {
      if (error?.code !== "ENOENT") throw error
    })
  }
}

export async function readMedia(
  key: string
): Promise<{ body: Buffer; contentType: string } | null> {
  const safeKey = safeMediaKey(key)
  if (!safeKey) return null

  if (r2Enabled() && env.S3_BUCKET) {
    try {
      const response = await s3().send(
        new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: safeKey })
      )
      if (response.Body) {
        const bytes = await response.Body.transformToByteArray()
        return {
          body: Buffer.from(bytes),
          contentType: response.ContentType || inferContentType(safeKey),
        }
      }
    } catch (error) {
      const info = s3ErrorInfo(error)
      if (
        info.name !== "NoSuchKey" &&
        info.code !== "NoSuchKey" &&
        info.statusCode !== 404
      ) {
        console.error(
          JSON.stringify({
            scope: "media",
            event: "read_failed",
            bucket: env.S3_BUCKET,
            key: safeKey,
            ...info,
          })
        )
      }
      // Fall through to local disk fallback for objects written before S3 was configured.
    }
  }

  const localBody = await readLocalMedia(safeKey)
  if (!localBody) return null
  return {
    body: localBody,
    contentType: inferContentType(safeKey),
  }
}

export async function resolveLocalMediaBuffer(
  url: string | null
): Promise<{ buffer: Buffer; filename: string } | null> {
  const key = extractMediaKey(url)
  if (!key) return null
  const media = await readMedia(key)
  if (!media) return null
  const filename = key.split("/").pop() || "image.jpg"
  return { buffer: media.body, filename }
}

export async function readLocalMedia(key: string): Promise<Buffer | null> {
  const full = safePath(key)
  if (!full) return null
  try {
    return await readFile(full)
  } catch {
    return null
  }
}

async function saveLocalBytes(key: string, body: Buffer): Promise<void> {
  const full = safePath(key)
  if (!full) throw new Error("Invalid media key")
  await mkdir(dirname(full), { recursive: true })
  await writeFile(full, body)
}

function safePath(key: string): string | null {
  const safeKey = safeMediaKey(key)
  if (!safeKey) return null
  const full = resolve(localRoot, safeKey)
  if (full !== localRoot && !full.startsWith(`${localRoot}${sep}`)) return null
  return full
}
