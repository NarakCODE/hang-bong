import { randomUUID } from "node:crypto"
import { lookup } from "node:dns/promises"
import { isIP } from "node:net"
import { UnrecoverableError } from "bullmq"

import {
  sniffAudioMimeType,
  sniffImageMimeType,
  uploadPrivateMedia,
  type SniffedAudio,
  type SniffedImage,
} from "./media.js"

export const META_MEDIA_MAX_BYTES = 10_000_000
export const META_AUDIO_MAX_BYTES = 25_000_000
export const META_MEDIA_TIMEOUT_MS = 15_000
export const META_MEDIA_MAX_REDIRECTS = 3

const ALLOWED_META_EXACT_HOSTS = new Set([
  "lookaside.fbsbx.com",
  "graph.facebook.com",
])

const ALLOWED_META_SUFFIXES = [
  ".fbcdn.net",
  ".fbsbx.com",
  ".cdninstagram.com",
]

export function isAllowedMetaMediaUrl(rawUrl: string): URL | null {
  let url: URL
  try {
    url = new URL(rawUrl.trim())
  } catch {
    return null
  }
  if (url.protocol !== "https:") return null
  if (url.username || url.password) return null
  if (url.port && url.port !== "443") return null

  const host = url.hostname.toLowerCase().replace(/\.$/, "")
  if (!host || isIP(host) !== 0) return null

  if (ALLOWED_META_EXACT_HOSTS.has(host)) return url
  if (ALLOWED_META_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length)) {
    return url
  }
  return null
}

function parseIpv4Octets(ip: string): [number, number, number, number] | null {
  const parts = ip.split(".")
  if (parts.length !== 4) return null
  const octets = parts.map((p) => Number(p))
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null
  return octets as [number, number, number, number]
}

function isBlockedIpv4(ip: string): boolean {
  const octets = parseIpv4Octets(ip)
  if (!octets) return true
  const [a, b] = octets
  if (a === 0) return true // 0.0.0.0/8
  if (a === 10) return true // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true // 100.64.0.0/10 CGNAT
  if (a === 127) return true // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true // 169.254.0.0/16 link-local
  if (a === 172 && b >= 16 && b <= 31) return true // 172.16.0.0/12
  if (a === 192 && b === 168) return true // 192.168.0.0/16
  if (a === 192 && b === 0 && octets[2] === 0) return true // 192.0.0.0/24
  if (a === 198 && (b === 18 || b === 19)) return true // 198.18.0.0/15 benchmark
  if (a >= 224) return true // multicast / reserved
  return false
}

export function isBlockedIpAddress(ip: string): boolean {
  const trimmed = ip.trim().toLowerCase()
  const zoneIdx = trimmed.indexOf("%")
  const clean = zoneIdx >= 0 ? trimmed.slice(0, zoneIdx) : trimmed
  const kind = isIP(clean)
  if (kind === 4) return isBlockedIpv4(clean)
  if (kind !== 6) return true

  if (clean === "::" || clean === "::1") return true
  // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (clean.startsWith("::ffff:")) {
    const rest = clean.slice("::ffff:".length)
    if (isIP(rest) === 4) return isBlockedIpv4(rest)
    const hexParts = rest.split(":")
    if (hexParts.length === 2) {
      const hi = Number.parseInt(hexParts[0]!, 16)
      const lo = Number.parseInt(hexParts[1]!, 16)
      if (Number.isFinite(hi) && Number.isFinite(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`
        return isBlockedIpv4(ipv4)
      }
    }
    return true
  }
  // ULA fc00::/7 (fc.. or fd..) & link-local fe80::/10 (fe8., fe9., fea., feb.)
  if (clean.startsWith("fc") || clean.startsWith("fd")) return true
  if (/^fe[89ab][0-9a-f]:/i.test(clean) || /^fe[89ab][0-9a-f]$/i.test(clean)) {
    return true
  }
  if (clean.startsWith("ff")) return true // multicast
  return false
}

export type SafeMetaFetchDeps = {
  lookupAll?: (hostname: string) => Promise<Array<{ address: string }>>
  fetchImpl?: (url: string, init: RequestInit) => Promise<Response>
  maxBytes?: number
  timeoutMs?: number
  maxRedirects?: number
}

async function readResponseWithLimit(
  response: Response,
  maxBytes: number
): Promise<Buffer> {
  const contentLength = response.headers.get("content-length")
  if (contentLength) {
    const declared = Number(contentLength)
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new UnrecoverableError("Meta attachment exceeds max byte limit")
    }
  }
  if (!response.body) {
    const buf = Buffer.from(await response.arrayBuffer())
    if (buf.length === 0 || buf.length > maxBytes) {
      throw new UnrecoverableError("Meta attachment size out of bounds")
    }
    return buf
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (!value) continue
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel().catch(() => {})
      throw new UnrecoverableError("Meta attachment exceeds max byte limit")
    }
    chunks.push(value)
  }
  if (total === 0) {
    throw new UnrecoverableError("Meta attachment is empty")
  }
  return Buffer.concat(chunks, total)
}

async function fetchSafeMetaBinary(
  rawUrl: string,
  defaultMaxBytes: number,
  deps?: SafeMetaFetchDeps
): Promise<{ bytes: Buffer; contentType: string | null }> {
  const lookupAll =
    deps?.lookupAll ?? ((host) => lookup(host, { all: true }))
  const fetchImpl = deps?.fetchImpl ?? fetch
  const maxBytes = deps?.maxBytes ?? defaultMaxBytes
  const timeoutMs = deps?.timeoutMs ?? META_MEDIA_TIMEOUT_MS
  const maxRedirects = deps?.maxRedirects ?? META_MEDIA_MAX_REDIRECTS

  let currentUrl = rawUrl
  let response: Response | null = null

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const parsed = isAllowedMetaMediaUrl(currentUrl)
    if (!parsed) {
      throw new UnrecoverableError("Blocked non-allowlisted Meta media URL")
    }
    const resolved = await lookupAll(parsed.hostname)
    if (resolved.length === 0 || resolved.some((r) => isBlockedIpAddress(r.address))) {
      throw new UnrecoverableError("Blocked private or invalid Meta media IP")
    }

    const res = await fetchImpl(parsed.toString(), {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    })

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location")
      if (!location || hop === maxRedirects) {
        throw new UnrecoverableError("Blocked Meta media redirect")
      }
      currentUrl = new URL(location, parsed).toString()
      continue
    }

    if (!res.ok) {
      if (res.status === 400 || res.status === 403 || res.status === 404 || res.status === 410) {
        throw new UnrecoverableError(`Meta media unavailable (${res.status})`)
      }
      throw new Error(`Meta media fetch failed (${res.status})`)
    }

    response = res
    break
  }

  if (!response) {
    throw new UnrecoverableError("Meta media fetch did not complete")
  }

  const bytes = await readResponseWithLimit(response, maxBytes)
  return { bytes, contentType: response.headers.get("content-type") }
}

export async function fetchSafeMetaImage(
  rawUrl: string,
  deps?: SafeMetaFetchDeps
): Promise<{ bytes: Buffer } & SniffedImage> {
  const { bytes } = await fetchSafeMetaBinary(rawUrl, META_MEDIA_MAX_BYTES, deps)
  const sniffed = sniffImageMimeType(bytes)
  if (!sniffed) {
    throw new UnrecoverableError("Meta attachment is not a supported image")
  }

  return { bytes, mimeType: sniffed.mimeType, ext: sniffed.ext }
}

export async function fetchSafeMetaAudio(
  rawUrl: string,
  deps?: SafeMetaFetchDeps
): Promise<{ bytes: Buffer } & SniffedAudio> {
  const { bytes } = await fetchSafeMetaBinary(rawUrl, META_AUDIO_MAX_BYTES, deps)
  const sniffed = sniffAudioMimeType(bytes)
  if (!sniffed) {
    throw new UnrecoverableError("Meta attachment is not a supported audio format")
  }

  return { bytes, mimeType: sniffed.mimeType, ext: sniffed.ext }
}

export async function downloadAndStoreMetaImage(
  input: { storeId: string; url: string },
  deps?: SafeMetaFetchDeps
): Promise<{ objectKey: string; mimeType: string; byteSize: number }> {
  const { bytes, mimeType, ext } = await fetchSafeMetaImage(input.url, deps)
  const objectKey = await uploadPrivateMedia(
    `private/inbox/${input.storeId}/${randomUUID()}.${ext}`,
    bytes,
    mimeType
  )
  return { objectKey, mimeType, byteSize: bytes.length }
}

export async function downloadAndStoreMetaAudio(
  input: { storeId: string; url: string },
  deps?: SafeMetaFetchDeps
): Promise<{ objectKey: string; mimeType: string; byteSize: number }> {
  const { bytes, mimeType, ext } = await fetchSafeMetaAudio(input.url, deps)
  const objectKey = await uploadPrivateMedia(
    `private/inbox/${input.storeId}/${randomUUID()}.${ext}`,
    bytes,
    mimeType
  )
  return { objectKey, mimeType, byteSize: bytes.length }
}
