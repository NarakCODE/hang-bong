import type { KeywordRule } from "@hangbong/contracts"

export function matchKeywordAutoReply(
  rules: readonly KeywordRule[],
  text: string
): KeywordRule | null {
  const trimmed = text.trim()
  if (!trimmed || rules.length === 0) return null
  const lower = trimmed.toLowerCase()

  for (const rule of rules) {
    if (!rule.enabled || rule.keywords.length === 0) continue
    for (const kw of rule.keywords) {
      const candidate = kw.trim()
      if (!candidate) continue
      if (rule.matchType === "exact") {
        if (lower === candidate.toLowerCase()) return rule
      } else if (rule.matchType === "contains") {
        if (lower.includes(candidate.toLowerCase())) return rule
      } else if (rule.matchType === "regex") {
        if (candidate.length > 64) continue
        try {
          const re = new RegExp(candidate, "i")
          if (re.test(trimmed)) return rule
        } catch {
          // Ignore malformed user regex patterns safely.
        }
      }
    }
  }
  return null
}
