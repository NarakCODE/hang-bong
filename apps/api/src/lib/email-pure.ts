export type EmailMode = "console" | "resend"
export type RawEmailMode = "auto" | EmailMode

/**
 * Resolves the active email delivery mode for the given NODE_ENV and raw EMAIL_MODE.
 * Rejects console mode in production and rejects unknown mode values.
 */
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

/**
 * Resolves final recipients and subject, routing non-production mail to devOverride when configured.
 */
export function resolveEmailRecipients(
  to: string | string[],
  subject: string,
  options: { nodeEnv: string; devOverride?: string; redirectTo?: string }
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

/**
 * Validates that a URL string uses http:// or https:// and strips trailing slashes.
 */
export function assertHttpUrl(name: string, raw: string): string {
  const trimmed = raw.trim()
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error(`${name} must be a valid http:// or https:// URL`)
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${name} must be a valid http:// or https:// URL`)
  }
  return trimmed.replace(/\/+$/, "")
}
