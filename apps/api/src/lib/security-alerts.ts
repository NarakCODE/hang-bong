import {
  formatSecurityAlertHtml,
  scrubSecurityText,
  type SecurityAlertEvent,
} from "./security-alerts-pure.js"

export interface SecurityAlertDeliveryResult {
  ok: boolean
  status?: number
  retryAfterSeconds?: number
}

export interface SecurityAlertTransport {
  send(alert: SecurityAlertEvent): Promise<SecurityAlertDeliveryResult>
}

export function createTelegramSecurityTransport(options: {
  botToken?: string
  chatId?: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
  logger?: { warn: (obj: Record<string, unknown>, msg: string) => void }
}): SecurityAlertTransport | null {
  const token = options.botToken?.trim()
  const chatId = options.chatId?.trim()
  if (!token || !chatId) return null

  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? 10_000

  return {
    async send(alert: SecurityAlertEvent): Promise<SecurityAlertDeliveryResult> {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      timer.unref?.()

      try {
        const response = await fetchImpl(
          `https://api.telegram.org/bot${token}/sendMessage`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              chat_id: chatId,
              text: formatSecurityAlertHtml(alert),
              parse_mode: "HTML",
              link_preview_options: { is_disabled: true },
              disable_notification: alert.silent,
            }),
            signal: controller.signal,
          }
        )
        if (!response.ok) {
          let retryAfterSeconds: number | undefined
          if (response.status === 429) {
            const payload = (await response.json().catch(() => null)) as {
              parameters?: { retry_after?: unknown }
            } | null
            const rawRetry = payload?.parameters?.retry_after
            if (typeof rawRetry === "number" && rawRetry > 0) {
              retryAfterSeconds = rawRetry
            }
          }
          options.logger?.warn(
            {
              scope: "security-alerts",
              event: "telegram_alert_http_error",
              status: response.status,
              kind: alert.kind,
              ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
            },
            "Security Telegram alert returned non-OK status"
          )
          return { ok: false, status: response.status, retryAfterSeconds }
        }
        return { ok: true, status: response.status }
      } catch (error) {
        const errName = error instanceof Error ? error.name : "Error"
        const errMsg =
          error instanceof Error ? scrubSecurityText(error.message) : "Error"
        options.logger?.warn(
          {
            scope: "security-alerts",
            event: "telegram_alert_failed",
            errorName: errName,
            message: errMsg,
            kind: alert.kind,
          },
          "Security Telegram alert delivery failed"
        )
        return { ok: false }
      } finally {
        clearTimeout(timer)
      }
    },
  }
}

export class SecurityAlertDispatcher {
  private readonly transport: SecurityAlertTransport | null
  private readonly maxQueueSize: number
  private readonly minIntervalMs: number
  private readonly queue: Array<{ alert: SecurityAlertEvent; attempts: number }> = []
  private timer: ReturnType<typeof setTimeout> | null = null
  private draining = false
  private closed = false
  private nextAllowedAtMs = 0
  private droppedCount = 0

  constructor(options: {
    transport: SecurityAlertTransport | null
    maxQueueSize?: number
    minIntervalMs?: number
  }) {
    this.transport = options.transport
    this.maxQueueSize = options.maxQueueSize ?? 20
    this.minIntervalMs = options.minIntervalMs ?? 1_500
  }

  get enabled(): boolean {
    return this.transport !== null
  }

  get pendingCount(): number {
    return this.queue.length
  }

  get dropped(): number {
    return this.droppedCount
  }

  enqueue(alert: SecurityAlertEvent): void {
    if (this.closed || !this.transport) return
    if (this.queue.length >= this.maxQueueSize) {
      // Preserve higher-severity alerts by dropping the oldest queued info/warning first.
      const dropIndex = this.queue.findIndex((item) => item.alert.severity !== "critical")
      this.queue.splice(dropIndex >= 0 ? dropIndex : 0, 1)
      this.droppedCount += 1
    }
    this.queue.push({ alert, attempts: 0 })
    this.scheduleDrain(0)
  }

  private scheduleDrain(delayMs: number): void {
    if (this.closed || this.draining || this.timer || this.queue.length === 0) {
      return
    }
    const waitMs = Math.max(delayMs, this.nextAllowedAtMs - Date.now(), 0)
    this.timer = setTimeout(() => {
      this.timer = null
      void this.drain()
    }, waitMs)
    this.timer.unref?.()
  }

  private async drain(): Promise<void> {
    if (this.closed || this.draining || !this.transport) return
    this.draining = true
    try {
      while (!this.closed && this.queue.length > 0) {
        const now = Date.now()
        if (now < this.nextAllowedAtMs) {
          return
        }
        const next = this.queue.shift()!
        const result = await this.transport.send(next.alert)
        if (!result.ok && result.retryAfterSeconds) {
          this.nextAllowedAtMs =
            Date.now() + result.retryAfterSeconds * 1_000
          if (next.attempts < 1 && this.queue.length < this.maxQueueSize) {
            this.queue.unshift({ alert: next.alert, attempts: next.attempts + 1 })
          }
          return
        }
        this.nextAllowedAtMs = Date.now() + this.minIntervalMs
      }
    } finally {
      this.draining = false
      if (!this.closed && this.queue.length > 0) {
        this.scheduleDrain(this.minIntervalMs)
      }
    }
  }

  async sendImmediate(
    alert: SecurityAlertEvent,
    timeoutMs = 3_000
  ): Promise<boolean> {
    if (!this.transport) return false
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const result = await Promise.race([
        this.transport.send(alert),
        new Promise<SecurityAlertDeliveryResult>((resolve) => {
          timer = setTimeout(() => resolve({ ok: false }), timeoutMs)
          timer.unref?.()
        }),
      ])
      return result.ok
    } finally {
      if (timer) clearTimeout(timer)
    }
  }

  close(): void {
    this.closed = true
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.queue.length = 0
  }
}
