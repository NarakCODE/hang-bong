"use client"

import * as React from "react"

import { Divider } from "@workspace/ui/components/base/divider/divider"
import { SocialButton } from "@workspace/ui/components/base/social-button/social-button"
import { cx } from "@workspace/ui/utils/cx"

type Provider = "google" | "telegram" | "facebook"

const PROVIDER_NAMES: Record<Provider, string> = {
  telegram: "Telegram",
  google: "Google",
  facebook: "Facebook",
}

function OAuthButton({
  provider,
  nextPath,
  short,
}: {
  provider: Provider
  nextPath?: string | null
  short: boolean
}) {
  const [pending, setPending] = React.useState(false)
  const clickedRef = React.useRef(false)
  const href = nextPath
    ? `/api/auth/${provider}?next=${encodeURIComponent(nextPath)}`
    : `/api/auth/${provider}`

  React.useEffect(() => {
    // Coming back with the browser's Back button restores the page as it was.
    const reset = () => {
      clickedRef.current = false
      setPending(false)
    }
    window.addEventListener("pageshow", reset)
    return () => window.removeEventListener("pageshow", reset)
  }, [])

  const handleClick = () => {
    if (clickedRef.current) return
    clickedRef.current = true
    setPending(true)
    window.location.assign(href)
  }

  return (
    <SocialButton
      brand={provider}
      appearance="white"
      fullWidth
      aria-label={`Continue with ${PROVIDER_NAMES[provider]}`}
      aria-busy={pending || undefined}
      aria-disabled={pending || undefined}
      onClick={handleClick}
    >
      {short ? PROVIDER_NAMES[provider] : undefined}
    </SocialButton>
  )
}

/** One button per enabled provider. Two sit side by side, a third goes below. */
export function OAuthButtons({
  nextPath,
  google = false,
  telegram = false,
  facebook = false,
}: {
  nextPath?: string | null
  google?: boolean
  telegram?: boolean
  facebook?: boolean
}) {
  const providers = (
    [
      telegram && "telegram",
      google && "google",
      facebook && "facebook",
    ] as const
  ).filter((provider) => provider !== false)
  if (providers.length === 0) return null

  return (
    <div className="mt-5 flex flex-col gap-3">
      <Divider
        className="my-1"
        contentClassName="text-caption-1-regular text-text-tertiary"
      >
        or continue with
      </Divider>
      <div
        className={cx(
          "grid gap-2.5",
          providers.length > 1 && "grid-cols-2 [&>:nth-child(3)]:col-span-2"
        )}
      >
        {providers.map((provider) => (
          <OAuthButton
            key={provider}
            provider={provider}
            nextPath={nextPath}
            short={providers.length > 1}
          />
        ))}
      </div>
    </div>
  )
}
