import { Avatar } from "@workspace/ui/components/ui/avatar"

import type { Locale } from "@/lib/hangbong-types"

export interface AiBotAvatarProps {
  locale?: Locale
  size?: number
}

/** Circular gradient orb avatar representing the store's AI assistant. */
export function AiBotAvatar({ locale = "en", size = 28 }: AiBotAvatarProps) {
  return (
    <Avatar
      fallback={
        <span
          aria-hidden="true"
          className="size-full rounded-full bg-bot-orb"
        />
      }
      fallbackText={locale === "km" ? "ជំនួយការ AI" : "AI assistant"}
      size={size}
      className="rounded-full"
    />
  )
}
