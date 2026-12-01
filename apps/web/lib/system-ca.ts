import tls from "node:tls"

export interface SystemCaTlsApi {
  getCACertificates?: (type: "default" | "system" | "bundled") => string[]
  setDefaultCACertificates?: (certs: readonly string[]) => void
}

let configured = false

/**
 * Merges the OS system certificate store with Node's default CA bundle (Node 22.15+/24+)
 * once per process while preserving strict TLS verification.
 */
export function ensureSystemCaCertificates(
  tlsApi: SystemCaTlsApi = tls as SystemCaTlsApi,
  options?: { force?: boolean }
): boolean {
  if (configured && !options?.force) return false
  if (
    typeof tlsApi.getCACertificates !== "function" ||
    typeof tlsApi.setDefaultCACertificates !== "function"
  ) {
    return false
  }

  try {
    const systemCerts = tlsApi.getCACertificates("system")
    if (systemCerts.length === 0) {
      configured = true
      return false
    }
    const defaultCerts = tlsApi.getCACertificates("default")
    const merged = Array.from(new Set([...defaultCerts, ...systemCerts]))
    tlsApi.setDefaultCACertificates(merged)
    configured = true
    return true
  } catch {
    return false
  }
}
