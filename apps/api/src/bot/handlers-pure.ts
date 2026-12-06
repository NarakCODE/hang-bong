export function extractTelegramEmojiReactions(
  reactions: ReadonlyArray<{ type?: string; emoji?: string }>
): string[] {
  const emojis: string[] = []
  const seen = new Set<string>()
  for (const item of reactions) {
    if (item.type !== "emoji" || typeof item.emoji !== "string") continue
    const trimmed = item.emoji.trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    emojis.push(trimmed)
  }
  return emojis
}
