"use client"

import * as React from "react"
import Link from "next/link"

import { cn } from "@/lib/utils"

export interface AuthModeSwitcherProps {
  mode: "signin" | "signup"
  nextPath?: string | null
  className?: string
}

export function AuthModeSwitcher({
  mode,
  nextPath,
  className,
}: AuthModeSwitcherProps) {
  const loginHref = nextPath
    ? `/login?next=${encodeURIComponent(nextPath)}`
    : "/login"
  const signupHref = nextPath
    ? `/signup?next=${encodeURIComponent(nextPath)}`
    : "/signup"

  return (
    <nav
      aria-label="Authentication mode"
      className={cn(
        "relative grid grid-cols-2 rounded-lg bg-bg-secondary p-1",
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-md border border-border-subtle bg-bg-primary transition-transform duration-200 ease-out motion-reduce:transition-none",
          mode === "signup" ? "translate-x-full" : "translate-x-0"
        )}
      />
      <Link
        href={loginHref}
        aria-current={mode === "signin" ? "page" : undefined}
        className={cn(
          "relative z-10 flex h-9 touch-manipulation select-none items-center justify-center rounded-md text-body-small-medium no-underline transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
          mode === "signin"
            ? "text-text-primary"
            : "text-text-secondary hover:text-text-primary"
        )}
      >
        Sign in
      </Link>
      <Link
        href={signupHref}
        aria-current={mode === "signup" ? "page" : undefined}
        className={cn(
          "relative z-10 flex h-9 touch-manipulation select-none items-center justify-center rounded-md text-body-small-medium no-underline transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
          mode === "signup"
            ? "text-text-primary"
            : "text-text-secondary hover:text-text-primary"
        )}
      >
        Create account
      </Link>
    </nav>
  )
}
