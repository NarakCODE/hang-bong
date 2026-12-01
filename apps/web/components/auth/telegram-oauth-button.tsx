"use client"

import * as React from "react"

import { Button } from "@workspace/ui/components/ui/button"
import { cn } from "@/lib/utils"

function TelegramMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={cn("size-4 shrink-0", className)}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        className="fill-blue-base"
        d="M21.8 3.6 2.6 10.9l4.9 2.3 2 6.4 3.1-3 5 3.7L21.8 3.6Zm-3.4 3.3-9.6 6.2 1.1 4 .7-2.7 7.8-7.5Z"
      />
    </svg>
  )
}

export function TelegramOAuthButton({
  nextPath,
  label = "Continue with Telegram",
  className,
}: {
  nextPath?: string | null
  label?: string
  className?: string
}) {
  const [pending, setPending] = React.useState(false)
  const clickedRef = React.useRef(false)
  const href = nextPath
    ? `/api/auth/telegram?next=${encodeURIComponent(nextPath)}`
    : "/api/auth/telegram"

  React.useEffect(() => {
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
    <Button
      type="button"
      mode="secondary"
      size="large"
      loading={{ isLoading: pending }}
      iconStart={pending ? undefined : <TelegramMark />}
      onClick={handleClick}
      className={cn("w-full", className)}
    >
      {pending ? "Redirecting" : label}
    </Button>
  )
}
