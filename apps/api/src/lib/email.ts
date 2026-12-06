import { randomUUID } from "node:crypto"

import { env } from "../env.js"
import { resolveEmailRecipients } from "./email-pure.js"

const RESEND_API_URL = "https://api.resend.com/emails"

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

export function isEmailConfigured(): boolean {
  if (env.EMAIL_MODE === "console" && env.NODE_ENV !== "production") {
    return true
  }
  return Boolean(env.RESEND_API_KEY && env.EMAIL_FROM)
}

export async function sendEmail(
  input: SendEmailInput
): Promise<SendEmailResult> {
  if (env.EMAIL_MODE === "console" && env.NODE_ENV !== "production") {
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

  if (!env.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is not configured")
  }

  const { to, subject } = resolveEmailRecipients(input.to, input.subject, {
    nodeEnv: env.NODE_ENV,
    devOverride: env.EMAIL_DEV_OVERRIDE,
    redirectTo: env.EMAIL_REDIRECT_TO,
  })

  const replyTo = input.replyTo ?? env.EMAIL_REPLY_TO
  const response = await fetch(RESEND_API_URL, {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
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

export const defaultEmailTransport: EmailTransport = {
  isEmailConfigured,
  sendEmail,
}
