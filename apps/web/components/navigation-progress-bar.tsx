"use client"

import * as React from "react"
import { usePathname, useSearchParams } from "next/navigation"

import { cx } from "@workspace/ui/utils/cx"

const NAV_START_EVENT = "hangbong:nav-start"
const SHOW_DELAY_MS = 150
const FAILSAFE_TIMEOUT_MS = 8000
const COMPLETE_HOLD_MS = 150

export function shouldStartNavigationProgress(
  currentUrl: string,
  targetHref: string
): boolean {
  if (!targetHref) return false
  try {
    const current = new URL(currentUrl)
    const target = new URL(targetHref, current)
    if (target.protocol !== "http:" && target.protocol !== "https:") {
      return false
    }
    if (target.origin !== current.origin) {
      return false
    }
    return (
      target.pathname !== current.pathname || target.search !== current.search
    )
  } catch {
    return false
  }
}

export function notifyNavigationStart(targetHref: string): void {
  if (typeof window === "undefined") return
  if (!shouldStartNavigationProgress(window.location.href, targetHref)) return
  window.dispatchEvent(new CustomEvent(NAV_START_EVENT))
}

function NavigationProgressBarInner() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const routeKey = `${pathname}?${searchParams.toString()}`

  const [phase, setPhase] = React.useState<"idle" | "loading" | "completing">(
    "idle"
  )
  const [scale, setScale] = React.useState(0)
  const prevRouteRef = React.useRef(routeKey)
  const showDelayTimerRef = React.useRef<number | null>(null)
  const trickleTimerRef = React.useRef<number | null>(null)
  const completeTimerRef = React.useRef<number | null>(null)
  const failsafeTimerRef = React.useRef<number | null>(null)

  const clearTimers = React.useCallback(() => {
    if (showDelayTimerRef.current !== null) {
      window.clearTimeout(showDelayTimerRef.current)
      showDelayTimerRef.current = null
    }
    if (trickleTimerRef.current !== null) {
      window.clearInterval(trickleTimerRef.current)
      trickleTimerRef.current = null
    }
    if (completeTimerRef.current !== null) {
      window.clearTimeout(completeTimerRef.current)
      completeTimerRef.current = null
    }
    if (failsafeTimerRef.current !== null) {
      window.clearTimeout(failsafeTimerRef.current)
      failsafeTimerRef.current = null
    }
  }, [])

  const startProgress = React.useCallback(() => {
    clearTimers()
    // Defer showing the bar so cached or instant route swaps never flash it.
    showDelayTimerRef.current = window.setTimeout(() => {
      showDelayTimerRef.current = null
      setPhase("loading")
      setScale(0.25)

      trickleTimerRef.current = window.setInterval(() => {
        setScale((prev) => {
          if (prev >= 0.85) return prev
          const step = Math.max(0.02, (0.85 - prev) * 0.2)
          return Math.min(0.85, prev + step)
        })
      }, 180)
    }, SHOW_DELAY_MS)

    failsafeTimerRef.current = window.setTimeout(() => {
      clearTimers()
      setPhase("idle")
      setScale(0)
    }, FAILSAFE_TIMEOUT_MS)
  }, [clearTimers])

  React.useEffect(() => {
    const handleDocumentClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return
      }
      const target = event.target as Element | null
      const anchor = target?.closest("a[href]") as HTMLAnchorElement | null
      if (!anchor) return
      if (
        anchor.target === "_blank" ||
        anchor.hasAttribute("download") ||
        anchor.getAttribute("aria-disabled") === "true"
      ) {
        return
      }
      const href = anchor.getAttribute("href")
      if (!href) return
      if (shouldStartNavigationProgress(window.location.href, href)) {
        startProgress()
      }
    }

    const handleNavStart = () => {
      startProgress()
    }

    document.addEventListener("click", handleDocumentClick)
    window.addEventListener(NAV_START_EVENT, handleNavStart)
    return () => {
      document.removeEventListener("click", handleDocumentClick)
      window.removeEventListener(NAV_START_EVENT, handleNavStart)
      clearTimers()
    }
  }, [clearTimers, startProgress])

  React.useEffect(() => {
    if (prevRouteRef.current === routeKey) return
    prevRouteRef.current = routeKey

    clearTimers()
    setPhase((current) => {
      if (current === "idle") return "idle"
      setScale(1)
      completeTimerRef.current = window.setTimeout(() => {
        setPhase("idle")
        setScale(0)
      }, COMPLETE_HOLD_MS)
      return "completing"
    })
  }, [clearTimers, routeKey])

  const visible = phase !== "idle"

  return (
    <div
      aria-hidden="true"
      className={cx(
        "pointer-events-none fixed inset-x-0 top-0 z-80 h-0.5 transition-opacity duration-150 ease-out motion-reduce:transition-none",
        visible ? "opacity-100" : "opacity-0"
      )}
    >
      <div
        className="size-full origin-left bg-brand-cobalt transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
        style={{ transform: `scaleX(${scale})` }}
      />
    </div>
  )
}

export function NavigationProgressBar() {
  return (
    <React.Suspense fallback={null}>
      <NavigationProgressBarInner />
    </React.Suspense>
  )
}
