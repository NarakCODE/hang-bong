"use client"

import * as React from "react"
import { useRouter } from "next/navigation"

import { notifyNavigationStart } from "@/components/navigation-progress-bar"
import { registerBackGuard } from "@/lib/back-guard"
import {
  getInterceptableAnchorHref,
  registerNavigationGuard,
} from "@/lib/unsaved-navigation-guard"

/**
 * Asks before leaving a page with unsaved work: links, the back button, menu
 * navigation and closing the tab. Show a dialog while `isPrompting`.
 */
export function useLeaveGuard(enabled: boolean) {
  const router = useRouter()
  const [pending, setPending] = React.useState<(() => void) | null>(null)
  const bypassRef = React.useRef(false)

  /** Call after saving, right before moving to another page. */
  const bypass = React.useCallback(() => {
    bypassRef.current = true
    window.setTimeout(() => {
      bypassRef.current = false
    }, 500)
  }, [])

  React.useEffect(() => {
    if (!enabled) return
    const savedUrl = window.location.href
    const savedState: unknown = window.history.state
    const prompt = (proceed: () => void) => setPending(() => proceed)

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (bypassRef.current) return
      event.preventDefault()
      event.returnValue = ""
    }
    const onClick = (event: MouseEvent) => {
      if (bypassRef.current) return
      const href = getInterceptableAnchorHref(event, window.location.href)
      if (!href) return
      event.preventDefault()
      event.stopImmediatePropagation()
      prompt(() => {
        notifyNavigationStart(href)
        router.push(href)
      })
    }
    const unregisterBack = registerBackGuard(() => {
      if (bypassRef.current) return false
      window.history.pushState(savedState, "", savedUrl)
      prompt(() => window.history.back())
      return true
    })
    const unregister = registerNavigationGuard((_href, proceed) => {
      if (bypassRef.current) return false
      prompt(proceed)
      return true
    })

    window.addEventListener("beforeunload", onBeforeUnload)
    document.addEventListener("click", onClick, true)
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload)
      document.removeEventListener("click", onClick, true)
      unregisterBack()
      unregister()
    }
  }, [enabled, router])

  return {
    isPrompting: pending !== null,
    stay: () => setPending(null),
    leave: () => {
      setPending(null)
      bypass()
      pending?.()
    },
    bypass,
  }
}
