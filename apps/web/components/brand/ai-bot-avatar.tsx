import { RiSparkling2Fill } from "@remixicon/react"

import type { Locale } from "@/lib/hangbong-types"

export interface AiBotAvatarProps {
  locale?: Locale
  size?: number
}

/** Round avatar of the store's AI assistant. */
export function AiBotAvatar({ locale = "en", size = 28 }: AiBotAvatarProps) {
  return (
    <span
      role="img"
      aria-label={locale === "km" ? "ជំនួយការ AI" : "AI assistant"}
      style={{ width: size, height: size }}
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-button-ghost-background text-button-ghost-foreground"
    >
      <RiSparkling2Fill aria-hidden="true" className="size-1/2" />
    </span>
  )
}
