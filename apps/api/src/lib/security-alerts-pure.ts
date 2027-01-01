import { redactTelegramSecrets } from "./telegram-redact.js"

export type SecurityAlertSeverity = "info" | "warning" | "critical"

export type SecurityAlertKind =
  | "ddos_flood_surge"
  | "rate_limit_burst"
  | "not_found_scan_spike"
  | "distributed_scan_spike"
  | "suspicious_sensitive_access"
  | "auth_bruteforce_spike"
  | "webhook_unauthorized_spike"
  | "server_error_spike"
  | "runtime_health_alert"
  | "api_lifecycle"
  | "user_login"
  | "user_register"

export type AuthActivityEventType = "login" | "register"

export type AuthActivityMethod =
  | "email"
  | "email_otp"
  | "password"
  | "password+mfa"
  | "oauth+mfa"
  | "google"
  | "telegram"
  | "facebook"

export interface AuthActivityAlertInput {
  event: AuthActivityEventType
  userId: string
  displayName: string
  email: string | null
  username?: string | null
  method: AuthActivityMethod
  platformRole: string
  approvalStatus: string
  ip?: string | null
  countryCode?: string | null
  userAgent?: string | null
  requestId?: string
  nowMs?: number
}

export interface SecurityAlertEvent {
  kind: SecurityAlertKind
  severity: SecurityAlertSeverity
  title: string
  service: string
  env: string
  message: string
  details: string[]
  dedupeKey: string
  occurredAt: string
  silent: boolean
}

export interface HttpSecuritySample {
  method: string
  route: string
  statusCode: number
  ip: string
  errorCode?: string | null
  requestId?: string
  nowMs?: number
}

export interface SecurityMonitorOptions {
  serviceName?: string
  serviceEnv: string
  windowMs?: number
  cooldownMs?: number
  maxBuckets?: number
  globalTrafficSpikeThreshold?: number
  globalRateLimitSurgeThreshold?: number
  ipRateLimitBurstThreshold?: number
  notFoundSpikeThreshold?: number
  distributedScanIpThreshold?: number
  distributedScanRequestThreshold?: number
  authFailureIpThreshold?: number
  authFailureGlobalThreshold?: number
  webhookUnauthorizedThreshold?: number
  serverErrorThreshold?: number
}

interface WindowCounter {
  windowStartMs: number
  count: number
  routes: Map<string, number>
  ips: Map<string, number>
  uniqueIps: Set<string>
}

const DEFAULT_WINDOW_MS = 60_000
const DEFAULT_COOLDOWN_MS = 180_000
const DEFAULT_MAX_BUCKETS = 256
const MAX_TELEGRAM_HTML_CHARS = 3_800
const MAX_DETAIL_VALUE_CHARS = 180

const EXTRA_SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi, "Bearer [REDACTED]"],
  [/\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{12,}/g, "[REDACTED_KEY]"],
  [/\bsk-[A-Za-z0-9_-]{16,}/g, "[REDACTED_KEY]"],
  [/\bgh[pousr]_[A-Za-z0-9_]{16,}/g, "[REDACTED_TOKEN]"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "[REDACTED_AWS_KEY]"],
  [
    /\b(password|passwd|secret|token|api_?key|jwt)\s*[:=]\s*[^\s&"',;]+/gi,
    "$1=[REDACTED]",
  ],
]

export function escapeTelegramHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

export function scrubSecurityText(value: string): string {
  let cleaned = redactTelegramSecrets(value)
  for (const [pattern, replacement] of EXTRA_SECRET_PATTERNS) {
    cleaned = cleaned.replace(pattern, replacement)
  }
  return cleaned
}

export function sanitizeRoutePath(rawUrl: string): string {
  const withoutQuery = rawUrl.split("?")[0]?.split("#")[0] ?? "/"
  const trimmed = withoutQuery.trim() || "/"
  const scrubbed = scrubSecurityText(trimmed)
  return scrubbed.length > 120 ? `${scrubbed.slice(0, 117)}...` : scrubbed
}

function truncateText(value: string, maxLen = MAX_DETAIL_VALUE_CHARS): string {
  const cleaned = scrubSecurityText(value)
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 3)}...` : cleaned
}

function severityBadge(severity: SecurityAlertSeverity): string {
  switch (severity) {
    case "critical":
      return "🚨 CRITICAL"
    case "warning":
      return "⚠️ WARNING"
    default:
      return "ℹ️ INFO"
  }
}

export function formatSecurityAlertHtml(alert: SecurityAlertEvent): string {
  const headerLines = [
    `<b>${escapeTelegramHtml(severityBadge(alert.severity))}</b> · <b>${escapeTelegramHtml(truncateText(alert.title, 120))}</b>`,
    `<b>Service:</b> <code>${escapeTelegramHtml(truncateText(alert.service, 48))}</code> (<code>${escapeTelegramHtml(truncateText(alert.env, 32))}</code>)`,
    `<b>Signal:</b> ${escapeTelegramHtml(truncateText(alert.message, 320))}`,
  ]
  const footerLine = `<b>Time:</b> <code>${escapeTelegramHtml(alert.occurredAt)}</code>`
  const detailLines = alert.details
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `• <code>${escapeTelegramHtml(truncateText(line, 240))}</code>`)

  const selectedDetails: string[] = []
  let currentLength = [...headerLines, footerLine].join("\n").length
  for (const line of detailLines) {
    if (currentLength + line.length + 18 > MAX_TELEGRAM_HTML_CHARS) {
      selectedDetails.push("• <i>...(truncated)</i>")
      break
    }
    selectedDetails.push(line)
    currentLength += line.length + 1
  }

  return [...headerLines, ...selectedDetails, footerLine].join("\n")
}

function incrementMapCapped(
  map: Map<string, number>,
  key: string,
  maxSize: number
): void {
  const prev = map.get(key)
  if (prev !== undefined) {
    map.set(key, prev + 1)
    return
  }
  if (map.size >= maxSize) {
    const oldest = map.keys().next().value
    if (oldest !== undefined) map.delete(oldest)
  }
  map.set(key, 1)
}

function formatTopEntries(map: Map<string, number>, limit = 3): string {
  const sorted = [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit)
  if (sorted.length === 0) return "none"
  return sorted.map(([k, count]) => `${k} (${count})`).join(", ")
}

const SENSITIVE_PROBE_PATH_RE =
  /(?:^|\/)(?:\.env(?:[._-][^/]*)?$|\.(?:git|svn|hg|bzr|htaccess|htpasswd|ds_store|aws|ssh|vscode|idea|npmrc|yarnrc|dockerignore|gitignore)(?:\/|$)|(?:wp-login\.php|wp-admin|wp-content|wp-includes|wp-config\.php|xmlrpc\.php|phpmyadmin|pma|adminer|phpinfo\.php|cgi-bin)(?:\/|$))|\.(?:php|phtml|phar|asp|aspx|jsp|cgi|sql|bak|swp|swo|pem|key)$/i

export function isSensitiveProbePath(rawPath: string): boolean {
  const pathOnly = (rawPath.split("?")[0]?.split("#")[0] ?? "").trim()
  if (!pathOnly) return false
  let normalized = pathOnly
  try {
    normalized = decodeURIComponent(pathOnly)
  } catch {
    // Keep raw path if percent-encoding is malformed
  }
  return SENSITIVE_PROBE_PATH_RE.test(normalized)
}

function isAuthOrAdminRoute(route: string): boolean {
  return (
    route.startsWith("/api/v1/auth/") ||
    route === "/api/v1/auth" ||
    route.startsWith("/api/v1/admin/") ||
    route === "/api/v1/admin"
  )
}

function isWebhookRoute(route: string): boolean {
  return (
    route.startsWith("/webhooks/") || route.startsWith("/api/v1/webhooks/")
  )
}

export class SecurityMonitor {
  private readonly serviceName: string
  private readonly serviceEnv: string
  private readonly windowMs: number
  private readonly cooldownMs: number
  private readonly maxBuckets: number
  private readonly globalTrafficSpikeThreshold: number
  private readonly globalRateLimitSurgeThreshold: number
  private readonly ipRateLimitBurstThreshold: number
  private readonly notFoundSpikeThreshold: number
  private readonly distributedScanIpThreshold: number
  private readonly distributedScanRequestThreshold: number
  private readonly authFailureIpThreshold: number
  private readonly authFailureGlobalThreshold: number
  private readonly webhookUnauthorizedThreshold: number
  private readonly serverErrorThreshold: number

  private readonly windows = new Map<string, WindowCounter>()
  private readonly lastAlertAt = new Map<string, number>()

  constructor(options: SecurityMonitorOptions) {
    this.serviceName = options.serviceName ?? "hangbong-api"
    this.serviceEnv = options.serviceEnv
    this.windowMs = options.windowMs ?? DEFAULT_WINDOW_MS
    this.cooldownMs = options.cooldownMs ?? DEFAULT_COOLDOWN_MS
    this.maxBuckets = options.maxBuckets ?? DEFAULT_MAX_BUCKETS
    this.globalTrafficSpikeThreshold =
      options.globalTrafficSpikeThreshold ?? 1_500
    this.globalRateLimitSurgeThreshold =
      options.globalRateLimitSurgeThreshold ?? 50
    this.ipRateLimitBurstThreshold = options.ipRateLimitBurstThreshold ?? 5
    this.notFoundSpikeThreshold = options.notFoundSpikeThreshold ?? 100
    this.distributedScanIpThreshold = options.distributedScanIpThreshold ?? 5
    this.distributedScanRequestThreshold =
      options.distributedScanRequestThreshold ?? 25
    this.authFailureIpThreshold = options.authFailureIpThreshold ?? 10
    this.authFailureGlobalThreshold =
      options.authFailureGlobalThreshold ?? 25
    this.webhookUnauthorizedThreshold =
      options.webhookUnauthorizedThreshold ?? 5
    this.serverErrorThreshold = options.serverErrorThreshold ?? 5
  }

  private bumpWindow(
    bucketKey: string,
    nowMs: number,
    route: string,
    ip: string
  ): WindowCounter {
    let entry = this.windows.get(bucketKey)
    if (!entry || nowMs - entry.windowStartMs >= this.windowMs) {
      if (!entry && this.windows.size >= this.maxBuckets) {
        const oldest = this.windows.keys().next().value
        if (oldest !== undefined) this.windows.delete(oldest)
      }
      entry = {
        windowStartMs: nowMs,
        count: 0,
        routes: new Map(),
        ips: new Map(),
        uniqueIps: new Set(),
      }
      this.windows.set(bucketKey, entry)
    }
    entry.count += 1
    incrementMapCapped(entry.routes, route, 12)
    incrementMapCapped(entry.ips, ip, 12)
    if (entry.uniqueIps.size < 256) {
      entry.uniqueIps.add(ip)
    }
    return entry
  }

  private canEmit(dedupeKey: string, nowMs: number): boolean {
    const prev = this.lastAlertAt.get(dedupeKey)
    if (prev !== undefined && nowMs - prev < this.cooldownMs) {
      return false
    }
    if (prev === undefined && this.lastAlertAt.size >= this.maxBuckets) {
      const oldest = this.lastAlertAt.keys().next().value
      if (oldest !== undefined) this.lastAlertAt.delete(oldest)
    }
    this.lastAlertAt.set(dedupeKey, nowMs)
    return true
  }

  private buildAlert(input: {
    kind: SecurityAlertKind
    severity: SecurityAlertSeverity
    title: string
    message: string
    details: string[]
    dedupeKey: string
    nowMs: number
    silent?: boolean
  }): SecurityAlertEvent {
    return {
      kind: input.kind,
      severity: input.severity,
      title: input.title,
      service: this.serviceName,
      env: this.serviceEnv,
      message: input.message,
      details: input.details,
      dedupeKey: input.dedupeKey,
      occurredAt: new Date(input.nowMs).toISOString(),
      silent: input.silent ?? input.severity === "info",
    }
  }

  recordHttpSample(sample: HttpSecuritySample): {
    auditLog: Record<string, unknown> | null
    alerts: SecurityAlertEvent[]
  } {
    const nowMs = sample.nowMs ?? Date.now()
    const route = sanitizeRoutePath(sample.route)
    const ip = truncateText(sample.ip || "unknown", 64)
    const method = truncateText(sample.method.toUpperCase(), 12)
    const status = sample.statusCode
    const alerts: SecurityAlertEvent[] = []
    let auditLog: Record<string, unknown> | null = null

    const globalTraffic = this.bumpWindow("global:traffic", nowMs, route, ip)
    if (
      globalTraffic.count >= this.globalTrafficSpikeThreshold &&
      this.canEmit("global:traffic_surge", nowMs)
    ) {
      alerts.push(
        this.buildAlert({
          kind: "ddos_flood_surge",
          severity: "critical",
          title: "API Traffic Surge Detected",
          message: `${globalTraffic.count} requests in ${Math.round(this.windowMs / 1000)}s`,
          details: [
            `top_routes=${formatTopEntries(globalTraffic.routes)}`,
            `top_ips=${formatTopEntries(globalTraffic.ips)}`,
            `sample=${method} ${route} -> ${status}`,
          ],
          dedupeKey: "global:traffic_surge",
          nowMs,
        })
      )
    }

    if (status === 429 || sample.errorCode === "RATE_LIMITED") {
      auditLog = {
        scope: "security-audit",
        event: "rate_limit_exceeded",
        method,
        route,
        statusCode: status,
        ip,
        requestId: sample.requestId,
      }
      const global429 = this.bumpWindow("global:429", nowMs, route, ip)
      const ip429 = this.bumpWindow(`ip429:${ip}`, nowMs, route, ip)

      if (
        global429.count >= this.globalRateLimitSurgeThreshold &&
        this.canEmit("global:429_surge", nowMs)
      ) {
        alerts.push(
          this.buildAlert({
            kind: "ddos_flood_surge",
            severity: "critical",
            title: "DDoS / Rate-Limit Flood Surge",
            message: `${global429.count} rate-limit blocks (429) in ${Math.round(this.windowMs / 1000)}s`,
            details: [
              `top_routes=${formatTopEntries(global429.routes)}`,
              `top_ips=${formatTopEntries(global429.ips)}`,
            ],
            dedupeKey: "global:429_surge",
            nowMs,
          })
        )
      } else if (
        ip429.count >= this.ipRateLimitBurstThreshold &&
        this.canEmit(`ip429:${ip}`, nowMs)
      ) {
        alerts.push(
          this.buildAlert({
            kind: "rate_limit_burst",
            severity: "warning",
            title: "IP Rate-Limit Burst",
            message: `${ip} hit 429 ${ip429.count} times in ${Math.round(this.windowMs / 1000)}s`,
            details: [
              `ip=${ip}`,
              `top_routes=${formatTopEntries(ip429.routes)}`,
              ...(sample.requestId ? [`req=${sample.requestId}`] : []),
            ],
            dedupeKey: `ip429:${ip}`,
            nowMs,
          })
        )
      }
    }

    if (status >= 200 && status < 300 && isSensitiveProbePath(route)) {
      auditLog = {
        scope: "security-audit",
        event: "suspicious_sensitive_access",
        method,
        route,
        statusCode: status,
        ip,
        requestId: sample.requestId,
      }
      if (this.canEmit(`sensitive_2xx:${route}`, nowMs)) {
        alerts.push(
          this.buildAlert({
            kind: "suspicious_sensitive_access",
            severity: "critical",
            title: "Suspicious 2xx Response on Sensitive Path",
            message: `${method} ${route} returned HTTP ${status} to ${ip}`,
            details: [
              `ip=${ip}`,
              `route=${route}`,
              `status=${status}`,
              ...(sample.requestId ? [`req=${sample.requestId}`] : []),
            ],
            dedupeKey: `sensitive_2xx:${route}`,
            nowMs,
          })
        )
      }
    }

    const isSensitiveBlockedProbe =
      status === 403 && isSensitiveProbePath(route)

    if (status === 404 || isSensitiveBlockedProbe) {
      if (isSensitiveBlockedProbe) {
        auditLog = {
          scope: "security-audit",
          event: "sensitive_probe_blocked",
          method,
          route,
          statusCode: status,
          ip,
          requestId: sample.requestId,
        }
      }
      const global404 = this.bumpWindow("global:404", nowMs, route, ip)
      if (
        global404.uniqueIps.size >= this.distributedScanIpThreshold &&
        global404.count >= this.distributedScanRequestThreshold &&
        this.canEmit("global:distributed_scan", nowMs)
      ) {
        auditLog = {
          scope: "security-audit",
          event: "distributed_scan_spike",
          count: global404.count,
          uniqueIps: global404.uniqueIps.size,
          method,
          route,
          ip,
          requestId: sample.requestId,
        }
        alerts.push(
          this.buildAlert({
            kind: "distributed_scan_spike",
            severity: "warning",
            title: "Distributed Route Scan Detected",
            message: `${global404.count} unmatched/probe requests from ${global404.uniqueIps.size} IPs in ${Math.round(this.windowMs / 1000)}s`,
            details: [
              `unique_ips=${global404.uniqueIps.size}`,
              `top_routes=${formatTopEntries(global404.routes)}`,
              `top_ips=${formatTopEntries(global404.ips)}`,
            ],
            dedupeKey: "global:distributed_scan",
            nowMs,
          })
        )
      } else if (
        global404.count >= this.notFoundSpikeThreshold &&
        this.canEmit("global:404_spike", nowMs)
      ) {
        auditLog = {
          scope: "security-audit",
          event: "not_found_scan_spike",
          count: global404.count,
          uniqueIps: global404.uniqueIps.size,
          method,
          route,
          ip,
          requestId: sample.requestId,
        }
        alerts.push(
          this.buildAlert({
            kind: "not_found_scan_spike",
            severity: "warning",
            title: "404 Route Scan / Flood Spike",
            message: `${global404.count} unmatched 404 requests in ${Math.round(this.windowMs / 1000)}s`,
            details: [
              `unique_ips=${global404.uniqueIps.size}`,
              `top_routes=${formatTopEntries(global404.routes)}`,
              `top_ips=${formatTopEntries(global404.ips)}`,
            ],
            dedupeKey: "global:404_spike",
            nowMs,
          })
        )
      }
    }

    if ((status === 401 || status === 403) && isWebhookRoute(route)) {
      auditLog = {
        scope: "security-audit",
        event: "webhook_unauthorized",
        method,
        route,
        statusCode: status,
        ip,
        errorCode: sample.errorCode ?? null,
        requestId: sample.requestId,
      }
      const webhookWin = this.bumpWindow("global:webhook_unauth", nowMs, route, ip)
      if (
        webhookWin.count >= this.webhookUnauthorizedThreshold &&
        this.canEmit("global:webhook_unauth", nowMs)
      ) {
        alerts.push(
          this.buildAlert({
            kind: "webhook_unauthorized_spike",
            severity: "warning",
            title: "Unauthorized Webhook Probes",
            message: `${webhookWin.count} invalid webhook requests in ${Math.round(this.windowMs / 1000)}s`,
            details: [
              `top_routes=${formatTopEntries(webhookWin.routes)}`,
              `top_ips=${formatTopEntries(webhookWin.ips)}`,
            ],
            dedupeKey: "global:webhook_unauth",
            nowMs,
          })
        )
      }
    } else if (
      (status === 401 || status === 403) &&
      !isSensitiveBlockedProbe &&
      isAuthOrAdminRoute(route)
    ) {
      auditLog = {
        scope: "security-audit",
        event: "auth_access_denied",
        method,
        route,
        statusCode: status,
        ip,
        errorCode: sample.errorCode ?? null,
        requestId: sample.requestId,
      }
      const globalAuth = this.bumpWindow("global:auth_fail", nowMs, route, ip)
      const ipAuth = this.bumpWindow(`ip_auth:${ip}`, nowMs, route, ip)

      if (
        globalAuth.count >= this.authFailureGlobalThreshold &&
        this.canEmit("global:auth_fail", nowMs)
      ) {
        alerts.push(
          this.buildAlert({
            kind: "auth_bruteforce_spike",
            severity: "critical",
            title: "Auth / Admin Brute-Force Surge",
            message: `${globalAuth.count} auth/admin failures (401/403) in ${Math.round(this.windowMs / 1000)}s`,
            details: [
              `unique_ips=${globalAuth.uniqueIps.size}`,
              `top_routes=${formatTopEntries(globalAuth.routes)}`,
              `top_ips=${formatTopEntries(globalAuth.ips)}`,
            ],
            dedupeKey: "global:auth_fail",
            nowMs,
          })
        )
      } else if (
        ipAuth.count >= this.authFailureIpThreshold &&
        this.canEmit(`ip_auth:${ip}`, nowMs)
      ) {
        alerts.push(
          this.buildAlert({
            kind: "auth_bruteforce_spike",
            severity: "warning",
            title: "Repeated Auth / Admin Failures",
            message: `${ip} triggered ${ipAuth.count} auth/admin denials in ${Math.round(this.windowMs / 1000)}s`,
            details: [
              `ip=${ip}`,
              `top_routes=${formatTopEntries(ipAuth.routes)}`,
              ...(sample.errorCode ? [`code=${sample.errorCode}`] : []),
            ],
            dedupeKey: `ip_auth:${ip}`,
            nowMs,
          })
        )
      }
    }

    if (status >= 500) {
      auditLog = {
        scope: "security-audit",
        event: "server_error",
        method,
        route,
        statusCode: status,
        ip,
        errorCode: sample.errorCode ?? null,
        requestId: sample.requestId,
      }
      const errWin = this.bumpWindow("global:5xx", nowMs, route, ip)
      if (
        errWin.count >= this.serverErrorThreshold &&
        this.canEmit("global:5xx_spike", nowMs)
      ) {
        alerts.push(
          this.buildAlert({
            kind: "server_error_spike",
            severity: "critical",
            title: "API 5xx Error Spike",
            message: `${errWin.count} server errors (5xx) in ${Math.round(this.windowMs / 1000)}s`,
            details: [
              `top_routes=${formatTopEntries(errWin.routes)}`,
              `top_ips=${formatTopEntries(errWin.ips)}`,
              ...(sample.requestId ? [`sample_req=${sample.requestId}`] : []),
            ],
            dedupeKey: "global:5xx_spike",
            nowMs,
          })
        )
      }
    }

    return { auditLog, alerts }
  }

  recordRuntimeAlert(input: {
    alert: string
    severity: "warning" | "critical"
    message: string
    value: number
    stats?: {
      connectedClients: number
      activeChannels: number
      subscriberStatus: string
    }
    nowMs?: number
  }): SecurityAlertEvent | null {
    const nowMs = input.nowMs ?? Date.now()
    const dedupeKey = `runtime:${input.alert}`
    if (!this.canEmit(dedupeKey, nowMs)) return null

    const details = [
      `alert=${input.alert}`,
      `value=${input.value}`,
      ...(input.stats
        ? [
            `sse_clients=${input.stats.connectedClients} channels=${input.stats.activeChannels} sub=${input.stats.subscriberStatus}`,
          ]
        : []),
    ]
    return this.buildAlert({
      kind: "runtime_health_alert",
      severity: input.severity,
      title: "API Runtime Health Alert",
      message: input.message,
      details,
      dedupeKey,
      nowMs,
    })
  }

  createLifecycleAlert(input: {
    event: "started" | "stopping"
    message: string
    details?: string[]
    nowMs?: number
  }): SecurityAlertEvent {
    const nowMs = input.nowMs ?? Date.now()
    return this.buildAlert({
      kind: "api_lifecycle",
      severity: "info",
      title:
        input.event === "started"
          ? "API Security Monitor Online"
          : "API Security Monitor Stopping",
      message: input.message,
      details: input.details ?? [],
      dedupeKey: `lifecycle:${input.event}`,
      nowMs,
    })
  }

  createAuthActivityAlert(input: AuthActivityAlertInput): SecurityAlertEvent {
    const nowMs = input.nowMs ?? Date.now()
    const isRegister = input.event === "register"
    const name = truncateText(input.displayName.trim() || "Unknown", 80)
    const email = input.email?.trim() ? truncateText(input.email.trim(), 120) : null
    const cleanUsername = input.username?.trim().replace(/^@/, "") || null
    const telegramHandle = cleanUsername ? `@${truncateText(cleanUsername, 64)}` : null
    const identifier = email ?? telegramHandle
    const who = identifier ? `${name} (${identifier})` : name
    const details = [
      `user_id=${truncateText(input.userId, 64)}`,
      `name=${name}`,
      ...(email ? [`email=${email}`] : []),
      ...(telegramHandle ? [`telegram=${telegramHandle}`] : []),
      `method=${input.method}`,
      `role=${truncateText(input.platformRole, 32)}`,
      `status=${truncateText(input.approvalStatus, 32)}`,
      ...(input.ip?.trim() ? [`ip=${truncateText(input.ip.trim(), 64)}`] : []),
      ...(input.countryCode?.trim()
        ? [`country=${truncateText(input.countryCode.trim(), 16)}`]
        : []),
      ...(input.userAgent?.trim()
        ? [`ua=${truncateText(input.userAgent.trim(), 120)}`]
        : []),
      ...(input.requestId?.trim()
        ? [`req=${truncateText(input.requestId.trim(), 64)}`]
        : []),
    ]
    return this.buildAlert({
      kind: isRegister ? "user_register" : "user_login",
      severity: "info",
      title: isRegister ? "New User Registered" : "User Signed In",
      message: isRegister
        ? `${who} registered via ${input.method}`
        : `${who} signed in via ${input.method}`,
      details,
      dedupeKey: `auth:${input.event}:${input.userId}:${nowMs}`,
      nowMs,
      silent: false,
    })
  }
}
