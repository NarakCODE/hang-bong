import { createHash } from "node:crypto"
import { lookup } from "node:dns/promises"
import { isIP } from "node:net"
import sharp from "sharp"

import { resolveLocalMediaBuffer } from "../lib/media.js"

const COLLAGE_WIDTH = 960
const COLLAGE_HEIGHT = 640
const COLLAGE_GAP = 8
const HALF_W = Math.floor((COLLAGE_WIDTH - COLLAGE_GAP) / 2)
const HALF_H = Math.floor((COLLAGE_HEIGHT - COLLAGE_GAP) / 2)
const MAX_TILES = 4
const FETCH_TIMEOUT_MS = 3_000
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const MAX_REDIRECTS = 2

export type CartHandoffPhoto =
  | { kind: "file_id"; photoFileId: string }
  | { kind: "url"; photoUrl: string; photoCacheUrl: string }
  | { kind: "base64"; photoBase64: string; photoCacheUrl?: string }

export function buildCartCollageCacheKey(
  selectedUrls: readonly string[],
  extraCount: number
): string {
  const hash = createHash("sha256")
    .update(
      JSON.stringify({ urls: selectedUrls, extraCount: Math.max(0, extraCount) })
    )
    .digest("hex")
  return `collage:v1:${hash}`
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split(".")
  if (parts.length !== 4) return true
  const octets = parts.map((p) => Number(p))
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true
  const [a, b, c] = octets as [number, number, number, number]
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 192 && b === 0 && c === 0) return true
  if (a === 198 && (b === 18 || b === 19)) return true
  return false
}

function isBlockedIpAddress(ip: string): boolean {
  const trimmed = ip.trim().toLowerCase()
  const zoneIdx = trimmed.indexOf("%")
  const clean = zoneIdx >= 0 ? trimmed.slice(0, zoneIdx) : trimmed
  const kind = isIP(clean)
  if (kind === 4) return isBlockedIpv4(clean)
  if (kind !== 6) return true
  if (clean === "::" || clean === "::1") return true
  if (clean.startsWith("::ffff:")) {
    const rest = clean.slice("::ffff:".length)
    return isIP(rest) === 4 ? isBlockedIpv4(rest) : true
  }
  const firstHex = Number.parseInt(clean.split(":")[0] || "0", 16)
  if ((firstHex & 0xfe00) === 0xfc00) return true
  if ((firstHex & 0xffc0) === 0xfe80) return true
  if ((firstHex & 0xff00) === 0xff00) return true
  return false
}

function parseSafeHttpsUrl(rawUrl: string): URL | null {
  let parsed: URL
  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    return null
  }
  if (parsed.protocol !== "https:") return null
  if (parsed.username || parsed.password) return null
  if (parsed.port && parsed.port !== "443") return null
  const host = parsed.hostname.toLowerCase().replace(/\.$/, "")
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    isIP(host) !== 0
  ) {
    return null
  }
  return parsed
}

async function fetchSafePublicImageBuffer(rawUrl: string): Promise<Buffer | null> {
  let currentUrl = rawUrl
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const parsed = parseSafeHttpsUrl(currentUrl)
    if (!parsed) return null

    const resolved = await lookup(parsed.hostname, { all: true }).catch(() => [])
    if (
      resolved.length === 0 ||
      resolved.some((entry) => isBlockedIpAddress(entry.address))
    ) {
      return null
    }

    const res = await fetch(parsed.toString(), {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    }).catch(() => null)
    if (!res) return null

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location")
      if (!location || hop === MAX_REDIRECTS) return null
      currentUrl = new URL(location, parsed).toString()
      continue
    }
    if (!res.ok) return null

    const contentType = res.headers.get("content-type")?.toLowerCase() ?? ""
    if (contentType && !contentType.startsWith("image/")) return null

    const contentLength = res.headers.get("content-length")
    if (contentLength) {
      const declared = Number(contentLength)
      if (Number.isFinite(declared) && declared > MAX_IMAGE_BYTES) return null
    }

    if (!res.body) {
      const buf = Buffer.from(await res.arrayBuffer())
      return buf.length > 0 && buf.length <= MAX_IMAGE_BYTES ? buf : null
    }

    const chunks: Buffer[] = []
    let total = 0
    for await (const chunk of res.body) {
      const part = Buffer.from(chunk)
      total += part.length
      if (total > MAX_IMAGE_BYTES) return null
      chunks.push(part)
    }
    return total > 0 ? Buffer.concat(chunks, total) : null
  }
  return null
}

async function loadImageBuffer(url: string): Promise<Buffer | null> {
  const local = await resolveLocalMediaBuffer(url).catch(() => null)
  if (local && local.buffer.length > 0 && local.buffer.length <= MAX_IMAGE_BYTES) {
    return local.buffer
  }
  return fetchSafePublicImageBuffer(url)
}

type TileSlot = { left: number; top: number; width: number; height: number }

function tileLayout(count: number): TileSlot[] {
  if (count <= 2) {
    return [
      { left: 0, top: 0, width: HALF_W, height: COLLAGE_HEIGHT },
      { left: HALF_W + COLLAGE_GAP, top: 0, width: HALF_W, height: COLLAGE_HEIGHT },
    ]
  }
  if (count === 3) {
    return [
      { left: 0, top: 0, width: HALF_W, height: COLLAGE_HEIGHT },
      { left: HALF_W + COLLAGE_GAP, top: 0, width: HALF_W, height: HALF_H },
      { left: HALF_W + COLLAGE_GAP, top: HALF_H + COLLAGE_GAP, width: HALF_W, height: HALF_H },
    ]
  }
  return [
    { left: 0, top: 0, width: HALF_W, height: HALF_H },
    { left: HALF_W + COLLAGE_GAP, top: 0, width: HALF_W, height: HALF_H },
    { left: 0, top: HALF_H + COLLAGE_GAP, width: HALF_W, height: HALF_H },
    { left: HALF_W + COLLAGE_GAP, top: HALF_H + COLLAGE_GAP, width: HALF_W, height: HALF_H },
  ]
}

function moreBadgeSvg(width: number, height: number, extraCount: number): Buffer {
  const label = `+${Math.min(99, extraCount)}`
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <rect width="${width}" height="${height}" fill="rgba(17, 24, 39, 0.52)"/>
  <text x="${Math.round(width / 2)}" y="${Math.round(height / 2 + 26)}" fill="#ffffff" font-family="Arial, sans-serif" font-size="76" font-weight="700" text-anchor="middle">${label}</text>
</svg>`
  return Buffer.from(svg)
}

export async function renderCartCollage(
  imageBuffers: readonly Buffer[],
  extraCount = 0
): Promise<Buffer> {
  const slice = imageBuffers.slice(0, MAX_TILES)
  if (slice.length < 2) {
    throw new Error("renderCartCollage requires at least 2 images")
  }
  const slots = tileLayout(slice.length)
  const tiles = await Promise.all(
    slice.map((buf, idx) => {
      const slot = slots[idx]!
      return sharp(buf, { limitInputPixels: 40_000_000 })
        .rotate()
        .resize(slot.width, slot.height, { fit: "cover", position: "attention" })
        .png()
        .toBuffer()
        .then((input) => ({ input, left: slot.left, top: slot.top }))
    })
  )

  const overlays: Array<{ input: Buffer; left: number; top: number }> = [...tiles]
  if (extraCount > 0 && slice.length >= MAX_TILES) {
    const lastSlot = slots[MAX_TILES - 1]!
    overlays.push({
      input: moreBadgeSvg(lastSlot.width, lastSlot.height, extraCount),
      left: lastSlot.left,
      top: lastSlot.top,
    })
  }

  return sharp({
    create: {
      width: COLLAGE_WIDTH,
      height: COLLAGE_HEIGHT,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    },
  })
    .composite(overlays)
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer()
}

export async function resolveCartHandoffPhoto(
  imageUrls: readonly (string | null | undefined)[],
  options?: {
    getCachedPhotoId?: (cacheKey: string) => Promise<string | null>
  }
): Promise<CartHandoffPhoto | null> {
  const uniqueUrls: string[] = []
  const seen = new Set<string>()
  for (const raw of imageUrls) {
    const trimmed = raw?.trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    uniqueUrls.push(trimmed)
  }
  if (uniqueUrls.length === 0) return null

  const getCached = options?.getCachedPhotoId

  if (uniqueUrls.length === 1) {
    const only = uniqueUrls[0]!
    if (getCached) {
      const cached = await getCached(only).catch(() => null)
      if (cached) return { kind: "file_id", photoFileId: cached }
    }
    if (only.startsWith("https://")) {
      return { kind: "url", photoUrl: only, photoCacheUrl: only }
    }
    const local = await resolveLocalMediaBuffer(only).catch(() => null)
    if (local) {
      return {
        kind: "base64",
        photoBase64: local.buffer.toString("base64"),
        photoCacheUrl: only,
      }
    }
    return null
  }

  const selected = uniqueUrls.slice(0, MAX_TILES)
  const extraCount = Math.max(0, uniqueUrls.length - selected.length)
  const collageCacheKey = buildCartCollageCacheKey(selected, extraCount)

  if (getCached) {
    const cached = await getCached(collageCacheKey).catch(() => null)
    if (cached) return { kind: "file_id", photoFileId: cached }
  }

  const loadedEntries = (
    await Promise.all(
      selected.map(async (url) => ({ url, buffer: await loadImageBuffer(url) }))
    )
  ).filter((entry): entry is { url: string; buffer: Buffer } => entry.buffer !== null)

  if (loadedEntries.length >= 2) {
    try {
      const collage = await renderCartCollage(
        loadedEntries.map((entry) => entry.buffer),
        extraCount
      )
      return {
        kind: "base64",
        photoBase64: collage.toString("base64"),
        photoCacheUrl: collageCacheKey,
      }
    } catch {
      // Fall through to single-photo fallback.
    }
  }

  if (loadedEntries.length === 1) {
    const single = loadedEntries[0]!
    if (getCached) {
      const cached = await getCached(single.url).catch(() => null)
      if (cached) return { kind: "file_id", photoFileId: cached }
    }
    if (single.url.startsWith("https://")) {
      return { kind: "url", photoUrl: single.url, photoCacheUrl: single.url }
    }
    return {
      kind: "base64",
      photoBase64: single.buffer.toString("base64"),
      photoCacheUrl: single.url,
    }
  }

  const firstHttps = uniqueUrls.find((u) => u.startsWith("https://"))
  if (firstHttps && getCached) {
    const cached = await getCached(firstHttps).catch(() => null)
    if (cached) return { kind: "file_id", photoFileId: cached }
  }
  return firstHttps
    ? { kind: "url", photoUrl: firstHttps, photoCacheUrl: firstHttps }
    : null
}
