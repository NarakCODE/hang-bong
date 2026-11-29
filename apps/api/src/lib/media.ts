import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, resolve, sep } from "node:path"

import { env } from "../env.js"
import {
  isTelegramBotFileUrl,
  redactTelegramSecrets,
} from "./telegram-redact.js"

export { isTelegramBotFileUrl, redactTelegramSecrets }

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
  if (!r2Enabled() || !env.S3_BUCKET) {
    return saveLocal(key, body)
  }
  await s3().send(
    new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType,
    })
  )
  if (env.S3_PUBLIC_BASE_URL) return `${env.S3_PUBLIC_BASE_URL}/${key}`
  return `r2:${key}`
}

export async function resolveMediaUrl(
  stored: string | null
): Promise<string | null> {
  if (!stored) return null
  if (isTelegramBotFileUrl(stored)) return null
  if (!stored.startsWith("r2:")) return stored
  if (!env.S3_BUCKET) return null
  return getSignedUrl(
    s3(),
    new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: stored.slice(3) }),
    { expiresIn: 900 }
  )
}

export async function resolveLocalMediaBuffer(
  url: string | null
): Promise<{ buffer: Buffer; filename: string } | null> {
  if (!url) return null
  const trimmed = url.trim()
  if (!trimmed || isTelegramBotFileUrl(trimmed)) return null
  const mediaMatch = trimmed.match(/\/media\/([^?#]+)$/)
  if (
    !mediaMatch?.[1] ||
    !(
      trimmed.startsWith("/media/") ||
      trimmed.startsWith(`${env.API_PUBLIC_URL}/media/`) ||
      trimmed.startsWith("http://localhost:") ||
      trimmed.startsWith("http://127.0.0.1:") ||
      /^https:\/\/[^/]+\.ngrok(?:-free)?\.app\/media\//i.test(trimmed)
    )
  ) {
    return null
  }
  let key: string
  try {
    key = decodeURIComponent(mediaMatch[1])
  } catch {
    key = mediaMatch[1]
  }
  const buffer = await readLocalMedia(key)
  if (!buffer) return null
  const filename = key.split("/").pop() || "image.jpg"
  return { buffer, filename }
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
  if (!key || key.includes("..") || key.startsWith("/")) return null
  const full = resolve(localRoot, key)
  if (full !== localRoot && !full.startsWith(`${localRoot}${sep}`)) return null
  return full
}
