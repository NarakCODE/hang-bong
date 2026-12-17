import { randomUUID } from "node:crypto"

const RESEND_API_URL = "https://api.resend.com/emails"

export type EmailMode = "console" | "resend"
export type RawEmailMode = "auto" | EmailMode

export interface SendEmailInput {
  to: string | string[]
  subject: string
  html: string
  text?: string
  replyTo?: string
}

export interface SendEmailResult {
  id: string
}

export interface EmailTransport {
  isEmailConfigured: () => boolean
  sendEmail: (input: SendEmailInput) => Promise<SendEmailResult>
}

export interface ResendEmailTransportConfig {
  nodeEnv: string
  emailMode: EmailMode
  resendApiKey?: string | null
  emailFrom?: string | null
  emailReplyTo?: string | null
  emailDevOverride?: string | null
  emailRedirectTo?: string | null
}

export function resolveEmailMode(nodeEnv: string, rawMode?: string): EmailMode {
  const normalized = rawMode?.trim().toLowerCase()

  if (nodeEnv === "production") {
    if (normalized === "console") {
      throw new Error("EMAIL_MODE=console is not allowed in production")
    }
    if (normalized && normalized !== "auto" && normalized !== "resend") {
      throw new Error(`Invalid EMAIL_MODE: ${rawMode}`)
    }
    return "resend"
  }

  if (normalized === "console" || normalized === "resend") {
    return normalized
  }

  if (normalized && normalized !== "auto") {
    throw new Error(`Invalid EMAIL_MODE: ${rawMode}`)
  }

  return nodeEnv === "development" ? "console" : "resend"
}

export function resolveEmailRecipients(
  to: string | string[],
  subject: string,
  options: {
    nodeEnv: string
    devOverride?: string | null
    redirectTo?: string | null
  }
): { to: string[]; subject: string } {
  const original = Array.isArray(to) ? to : [to]
  const devOverride = options.devOverride?.trim()
  if (options.nodeEnv !== "production" && devOverride) {
    return {
      to: [devOverride],
      subject: `[DEV -> ${original.join(", ")}] ${subject}`,
    }
  }
  const redirectTo = options.redirectTo?.trim()
  if (redirectTo) {
    const alreadyTarget =
      original.length === 1 &&
      original[0]?.trim().toLowerCase() === redirectTo.toLowerCase()
    return {
      to: [redirectTo],
      subject: alreadyTarget
        ? subject
        : `[REDIRECT -> ${original.join(", ")}] ${subject}`,
    }
  }
  return { to: original, subject }
}

export function isResendEmailConfigured(
  config: ResendEmailTransportConfig
): boolean {
  if (config.emailMode === "console" && config.nodeEnv !== "production") {
    return true
  }
  return Boolean(config.resendApiKey?.trim() && config.emailFrom?.trim())
}

export function createResendEmailTransport(
  config: ResendEmailTransportConfig
): EmailTransport {
  const isEmailConfigured = () => isResendEmailConfigured(config)

  const sendEmail = async (input: SendEmailInput): Promise<SendEmailResult> => {
    if (config.emailMode === "console" && config.nodeEnv !== "production") {
      console.info(
        JSON.stringify({
          scope: "dev-email",
          to: Array.isArray(input.to) ? input.to : [input.to],
          subject: input.subject,
          text: input.text ?? "",
        })
      )
      return { id: `console-${randomUUID()}` }
    }

    const apiKey = config.resendApiKey?.trim()
    if (!apiKey) {
      throw new Error("RESEND_API_KEY is not configured")
    }
    const from = config.emailFrom?.trim()
    if (!from) {
      throw new Error("EMAIL_FROM is not configured")
    }

    const { to, subject } = resolveEmailRecipients(input.to, input.subject, {
      nodeEnv: config.nodeEnv,
      devOverride: config.emailDevOverride,
      redirectTo: config.emailRedirectTo,
    })

    const replyTo = input.replyTo?.trim() || config.emailReplyTo?.trim() || undefined
    const response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from,
        to,
        subject,
        html: input.html,
        ...(input.text ? { text: input.text } : {}),
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    })

    const payload = (await response.json().catch(() => null)) as {
      id?: string
      message?: string
      name?: string
    } | null

    if (!response.ok || !payload?.id) {
      const detail = payload?.message ?? `HTTP ${response.status}`
      throw new Error(`Resend email delivery failed: ${detail}`)
    }

    return { id: payload.id }
  }

  return {
    isEmailConfigured,
    sendEmail,
  }
}
