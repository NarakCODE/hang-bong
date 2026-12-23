"use client"

import * as React from "react"

import { Divider } from "@workspace/ui/components/base/divider/divider"
import { SocialButton } from "@workspace/ui/components/base/social-button/social-button"

type Provider = "google" | "telegram" | "facebook"

function OAuthButton({
  provider,
  nextPath,
}: {
  provider: Provider
  nextPath?: string | null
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
      aria-busy={pending || undefined}
      aria-disabled={pending || undefined}
      onClick={handleClick}
    />
  )
}

/** "or continue with" divider plus one button per enabled provider. */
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
  if (!google && !telegram && !facebook) return null
  return (
    <div className="mt-5 flex flex-col gap-5">
      <Divider contentClassName="text-body-regular">or continue with</Divider>
      <div className="flex flex-col gap-2.5">
        {google ? <OAuthButton provider="google" nextPath={nextPath} /> : null}
        {telegram ? (
          <OAuthButton provider="telegram" nextPath={nextPath} />
        ) : null}
        {facebook ? (
          <OAuthButton provider="facebook" nextPath={nextPath} />
        ) : null}
      </div>
    </div>
  )
}
