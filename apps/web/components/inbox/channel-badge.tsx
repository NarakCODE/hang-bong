"use client"

import type { ChannelProvider } from "@hangbong/contracts"

import { cx } from "@workspace/ui/utils/cx"
import type { Locale } from "@/lib/hangbong-types"
import { formatChannelProviderLabel } from "@/lib/inbox-state"

const CHANNEL_BRAND_LOGO_SRC: Partial<Record<ChannelProvider, string>> = {
  telegram: "/brand/telegram.svg",
  messenger: "/brand/messenger.svg",
  instagram: "/brand/instagram.svg",
  whatsapp: "/brand/whatsapp.svg",
}

// Fallback Iconify simple-icons path for providers without a local SVG in public/brand/.
const WHATSAPP_FALLBACK_PATH =
  "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967c-.273-.099-.471-.148-.67.15c-.197.297-.767.966-.94 1.164c-.173.199-.347.223-.644.075c-.297-.15-1.255-.463-2.39-1.475c-.883-.788-1.48-1.761-1.653-2.059c-.173-.297-.018-.458.13-.606c.134-.133.298-.347.446-.52s.198-.298.298-.497c.099-.198.05-.371-.025-.52s-.669-1.612-.916-2.207c-.242-.579-.487-.5-.669-.51a13 13 0 0 0-.57-.01c-.198 0-.52.074-.792.372c-.272.297-1.04 1.016-1.04 2.479c0 1.462 1.065 2.875 1.213 3.074s2.096 3.2 5.077 4.487c.709.306 1.262.489 1.694.625c.712.227 1.36.195 1.871.118c.571-.085 1.758-.719 2.006-1.413s.248-1.289.173-1.413c-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214l-3.741.982l.998-3.648l-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884c2.64 0 5.122 1.03 6.988 2.898a9.82 9.82 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.82 11.82 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.9 11.9 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.82 11.82 0 0 0-3.48-8.413"

export function ChannelProviderIcon({
  provider,
  className,
}: {
  provider: ChannelProvider
  className?: string
}) {
  const brandSrc = CHANNEL_BRAND_LOGO_SRC[provider]
  if (brandSrc) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={brandSrc}
        alt=""
        aria-hidden="true"
        decoding="async"
        className={cx("block size-4 shrink-0 object-contain", className)}
      />
    )
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={cx("size-4 shrink-0 text-text-secondary", className)}
    >
      <path d={WHATSAPP_FALLBACK_PATH} />
    </svg>
  )
}

export function ChannelBadge({
  channel,
  locale = "en",
  iconOnly = false,
  className,
}: {
  channel: ChannelProvider
  locale?: Locale
  iconOnly?: boolean
  className?: string
}) {
  const label = formatChannelProviderLabel(channel, locale)

  if (iconOnly) {
    return (
      <span
        role="img"
        aria-label={label}
        data-channel={channel}
        className={cx(
          "inline-flex size-4 shrink-0 items-center justify-center",
          className
        )}
      >
        <ChannelProviderIcon provider={channel} className="size-full" />
      </span>
    )
  }

  return (
    <span
      data-channel={channel}
      className={cx(
        "inline-flex shrink-0 items-center gap-1.5 text-body-2-medium text-text-secondary",
        className
      )}
    >
      <ChannelProviderIcon provider={channel} className="size-3.5" />
      <span>{label}</span>
    </span>
  )
}
