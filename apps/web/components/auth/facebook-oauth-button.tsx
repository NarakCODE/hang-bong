"use client"

import * as React from "react"

import { Button } from "@workspace/ui/components/ui/button"
import { cn } from "@/lib/utils"

function FacebookMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={cn("size-4 shrink-0", className)}
    >
      <path
        className="fill-blue-base"
        d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"
      />
    </svg>
  )
}

export function FacebookOAuthButton({
  nextPath,
  label = "Continue with Facebook",
  className,
}: {
  nextPath?: string | null
  label?: string
  className?: string
}) {
  const [pending, setPending] = React.useState(false)
  const clickedRef = React.useRef(false)
  const href = nextPath
    ? `/api/auth/facebook?next=${encodeURIComponent(nextPath)}`
    : "/api/auth/facebook"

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
      iconStart={<FacebookMark />}
      onClick={handleClick}
      className={cn("w-full", className)}
    >
      {label}
    </Button>
  )
}
