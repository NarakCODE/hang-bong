const TELEGRAM_BOT_FILE_URL_PATTERN =
  /(?:api\.telegram\.org\/file\/bot|\/file\/bot\d{5,}:|bot\d{5,}:[A-Za-z0-9_-]{15,})/i
const TELEGRAM_SECRET_SCRUB_PATTERN =
  /(?:https?:\/\/api\.telegram\.org\/file\/bot[^\s"'<>]+|\bbot\d{5,}:[A-Za-z0-9_-]{15,}\b|\b\d{6,16}:[A-Za-z0-9_-]{20,}\b)/gi

export function isTelegramBotFileUrl(value: string | null | undefined): boolean {
  if (!value) return false
  try {
    if (TELEGRAM_BOT_FILE_URL_PATTERN.test(decodeURIComponent(value))) {
      return true
    }
  } catch {
    // Ignore malformed URI encoding and fall back to raw check
  }
  return TELEGRAM_BOT_FILE_URL_PATTERN.test(value)
}

export function redactTelegramSecrets(value: string): string {
  return value.replace(
    TELEGRAM_SECRET_SCRUB_PATTERN,
    "[REDACTED_TELEGRAM_SECRET]"
  )
}
