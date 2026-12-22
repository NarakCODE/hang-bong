import type { InvitationRecord } from "@/lib/api/schemas"

export type InviteContext = { email: string; storeName: string }

/** Invitations nobody has accepted yet, one per address, newest first. */
export function openInvitations(
  rows: readonly InvitationRecord[]
): InvitationRecord[] {
  const newest = new Map<string, InvitationRecord>()
  for (const row of rows) {
    if (row.acceptedAt) continue
    const key = row.email.toLowerCase()
    const current = newest.get(key)
    if (!current || row.createdAt > current.createdAt) newest.set(key, row)
  }
  return [...newest.values()].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  )
}

export function invitationExpiryLabel(
  expiresAt: string,
  now: number = Date.now()
): string {
  const expires = new Date(expiresAt)
  if (expires.getTime() <= now) return "Expired"
  return `Expires ${new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Phnom_Penh",
  }).format(expires)}`
}
