"use client"

import * as React from "react"
import Link from "next/link"

import { cx } from "@workspace/ui/utils/cx"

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
      className={cx(
        "relative grid grid-cols-2 rounded-2lg bg-segmented-control-background p-1",
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cx(
          "pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-md bg-segmented-control-selected-background transition-transform duration-200 ease-out motion-reduce:transition-none",
          mode === "signup" ? "translate-x-full" : "translate-x-0"
        )}
      />
      <Link
        href={loginHref}
        aria-current={mode === "signin" ? "page" : undefined}
        className={cx(
          "relative z-10 flex h-7 touch-manipulation items-center justify-center rounded-md no-underline transition-colors duration-150 ease-out select-none focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none motion-reduce:transition-none",
          mode === "signin"
            ? "text-body-medium text-text-primary"
            : "text-body-regular text-text-secondary hover:text-text-primary"
        )}
      >
        Sign in
      </Link>
      <Link
        href={signupHref}
        aria-current={mode === "signup" ? "page" : undefined}
        className={cx(
          "relative z-10 flex h-7 touch-manipulation items-center justify-center rounded-md no-underline transition-colors duration-150 ease-out select-none focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none motion-reduce:transition-none",
          mode === "signup"
            ? "text-body-medium text-text-primary"
            : "text-body-regular text-text-secondary hover:text-text-primary"
        )}
      >
        Create account
      </Link>
    </nav>
  )
}
