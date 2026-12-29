import { lookup } from "node:dns/promises"
import { isIP } from "node:net"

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
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 192 && b === 0 && octets[2] === 0) return true
  if (a === 198 && (b === 18 || b === 19)) return true
  return false
}

function isBlockedPrivateIp(ip: string): boolean {
  const trimmed = ip.trim().toLowerCase()
  const zoneIdx = trimmed.indexOf("%")
  const clean = zoneIdx >= 0 ? trimmed.slice(0, zoneIdx) : trimmed
  const kind = isIP(clean)
  if (kind === 4) return isBlockedIpv4(clean)
  if (kind !== 6) return true
  if (clean === "::" || clean === "::1") return true
  if (clean.startsWith("::ffff:")) {
    const rest = clean.slice("::ffff:".length)
    if (isIP(rest) === 4) return isBlockedIpv4(rest)
    const hexParts = rest.split(":")
    if (hexParts.length === 2) {
      const hi = Number.parseInt(hexParts[0]!, 16)
      const lo = Number.parseInt(hexParts[1]!, 16)
      if (Number.isFinite(hi) && Number.isFinite(lo)) {
        return isBlockedIpv4(
          `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`
        )
      }
    }
    return true
  }
  if (clean.startsWith("fc") || clean.startsWith("fd")) return true
  if (/^fe[89ab][0-9a-f](:|$)/i.test(clean)) return true
  if (clean.startsWith("ff")) return true
  return false
}

function stripHostBrackets(hostname: string): string {
  const lower = hostname.toLowerCase().replace(/\.$/, "")
  return lower.startsWith("[") && lower.endsWith("]")
    ? lower.slice(1, -1)
    : lower
}

function isMetadataIpAddress(ip: string): boolean {
  const clean = ip.trim().toLowerCase().split("%")[0] ?? ""
  if (clean.startsWith("169.254.")) return true
  if (clean.startsWith("::ffff:169.254.")) return true
  if (clean.startsWith("::ffff:a9fe:")) return true
  return false
}

export async function validateWebhookTargetUrl(
  urlStr: string,
  deps?: {
    appEnv?: string
    lookupAll?: (hostname: string) => Promise<Array<{ address: string }>>
  }
): Promise<string | null> {
  let parsed: URL
  try {
    parsed = new URL(urlStr)
  } catch {
    return "Malformed webhook URL"
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return "Webhook protocol must be http or https"
  }
  if (parsed.username || parsed.password) {
    return "Webhook URL must not include credentials"
  }
  const host = stripHostBrackets(parsed.hostname)
  if (!host) {
    return "Malformed webhook URL"
  }
  if (
    host === "169.254.169.254" ||
    host.startsWith("169.254.") ||
    host === "metadata.google.internal" ||
    host === "metadata.goog" ||
    isMetadataIpAddress(host)
  ) {
    return "Cloud metadata targets are blocked"
  }

  const isProd = (deps?.appEnv ?? "production") === "production"
  if (isProd) {
    if (parsed.protocol !== "https:") {
      return "HTTPS is required for production webhooks"
    }
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    ) {
      return "Private network webhook hosts are blocked in production"
    }
  }

  if (isIP(host) !== 0) {
    if (isProd && isBlockedPrivateIp(host)) {
      return "Private network webhook hosts are blocked in production"
    }
    return null
  }

  const lookupAll =
    deps?.lookupAll ?? ((hostname) => lookup(hostname, { all: true }))
  let resolved: Array<{ address: string }>
  try {
    resolved = await lookupAll(host)
  } catch {
    return "Webhook host could not be resolved"
  }
  if (resolved.length === 0) {
    return "Webhook host could not be resolved"
  }
  if (resolved.some((r) => isMetadataIpAddress(r.address))) {
    return "Cloud metadata targets are blocked"
  }
  if (isProd && resolved.some((r) => isBlockedPrivateIp(r.address))) {
    return "Private network webhook hosts are blocked in production"
  }
  return null
}
