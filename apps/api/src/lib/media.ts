import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, resolve, sep } from "node:path"

import { env } from "../env.js"
import {
  extractMediaKeyFromUrl,
  inferContentType,
  resolveMediaUrlWithConfig,
  safeMediaKey,
} from "./media-pure.js"
import {
  isTelegramBotFileUrl,
  redactTelegramSecrets,
} from "./telegram-redact.js"

export {
  inferContentType,
  isTelegramBotFileUrl,
  redactTelegramSecrets,
  safeMediaKey,
}

const localRoot = resolve(process.cwd(), "var/media")

let client: S3Client | undefined

export function r2Enabled(): boolean {
  return Boolean(
    env.S3_ENDPOINT &&
    env.S3_BUCKET &&
    env.S3_ACCESS_KEY_ID &&
    env.S3_SECRET_ACCESS_KEY
  )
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

export async function uploadMedia(
  key: string,
  body: Buffer,
  contentType: string
): Promise<string> {
  const safeKey = safeMediaKey(key)
  if (!safeKey) throw new Error("Invalid media key")
  if (!r2Enabled() || !env.S3_BUCKET) {
    return saveLocal(safeKey, body)
  }
  await s3().send(
    new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: safeKey,
      Body: body,
      ContentType: contentType,
    })
  )
  if (env.S3_PUBLIC_BASE_URL) return `${env.S3_PUBLIC_BASE_URL}/${safeKey}`
  return `${env.API_PUBLIC_URL}/media/${safeKey}`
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

export async function readMedia(
  key: string
): Promise<{ body: Buffer; contentType: string } | null> {
  const full = safePath(key)
  if (!full) return null

  if (r2Enabled() && env.S3_BUCKET) {
    try {
      const response = await s3().send(
        new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: key })
      )
      if (response.Body) {
        const bytes = await response.Body.transformToByteArray()
        return {
          body: Buffer.from(bytes),
          contentType: response.ContentType || inferContentType(key),
        }
      }
    } catch {
      // Fall through to local disk fallback for objects written before S3 was configured.
    }
  }

  const localBody = await readLocalMedia(key)
  if (!localBody) return null
  return {
    body: localBody,
    contentType: inferContentType(key),
  }
}

export async function resolveLocalMediaBuffer(
  url: string | null
): Promise<{ buffer: Buffer; filename: string } | null> {
  const key = extractMediaKeyFromUrl(url, env.API_PUBLIC_URL)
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

async function saveLocal(key: string, body: Buffer): Promise<string> {
  const full = safePath(key)
  if (!full) throw new Error("Invalid media key")
  await mkdir(dirname(full), { recursive: true })
  await writeFile(full, body)
  return `${env.API_PUBLIC_URL}/media/${key}`
}

function safePath(key: string): string | null {
  const safeKey = safeMediaKey(key)
  if (!safeKey) return null
  const full = resolve(localRoot, safeKey)
  if (full !== localRoot && !full.startsWith(`${localRoot}${sep}`)) return null
  return full
}
