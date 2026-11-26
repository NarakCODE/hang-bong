export function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.toISOString()}|${id}`, "utf8").toString(
    "base64url"
  )
}

export function decodeCursor(
  cursor: string
): { createdAt: Date; id: string } | null {
  try {
    const raw = Buffer.from(cursor, "base64url").toString("utf8")
    const separator = raw.lastIndexOf("|")
    if (separator <= 0) return null
    const createdAt = new Date(raw.slice(0, separator))
    const id = raw.slice(separator + 1)
    if (Number.isNaN(createdAt.getTime())) return null
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id
      )
    ) {
      return null
    }
    return { createdAt, id }
  } catch {
    return null
  }
}

export function likeContains(value: string): string {
  const escaped = value
    .replaceAll("\\", "\\\\")
    .replaceAll("%", "\\%")
    .replaceAll("_", "\\_")
  return `%${escaped}%`
}
