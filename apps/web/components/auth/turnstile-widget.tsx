"use client"

import * as React from "react"

import { useTheme } from "@/components/theme-provider"
import {
  TURNSTILE_ERROR_MESSAGE,
  TURNSTILE_EXPIRED_MESSAGE,
  TURNSTILE_SCRIPT_SRC,
  resolveTurnstileSiteKey,
} from "@/lib/auth/turnstile"
import { cx } from "@workspace/ui/utils/cx"

type TurnstileTheme = "light" | "dark" | "auto"

type TurnstileRenderOptions = {
  sitekey: string
  theme?: TurnstileTheme
  size?: "normal" | "compact" | "flexible"
  action?: string
  callback?: (token: string) => void
  "expired-callback"?: () => void
  "error-callback"?: () => void
  "timeout-callback"?: () => void
}

type TurnstileApi = {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string
  reset: (widgetId?: string) => void
  remove: (widgetId?: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

let scriptPromise: Promise<TurnstileApi> | null = null

function loadTurnstileScript(): Promise<TurnstileApi> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Turnstile requires a browser window"))
  }
  if (window.turnstile) {
    return Promise.resolve(window.turnstile)
  }
  if (scriptPromise) {
    return scriptPromise
  }

  scriptPromise = new Promise<TurnstileApi>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-turnstile-script="true"]'
    )
    const onLoad = () => {
      if (window.turnstile) {
        resolve(window.turnstile)
      } else {
        scriptPromise = null
        reject(new Error("Turnstile script loaded without global API"))
      }
    }
    const onError = () => {
      scriptPromise = null
      reject(new Error("Failed to load Cloudflare Turnstile script"))
    }

    if (existing) {
      existing.addEventListener("load", onLoad, { once: true })
      existing.addEventListener("error", onError, { once: true })
      return
    }

    const script = document.createElement("script")
    script.src = TURNSTILE_SCRIPT_SRC
    script.async = true
    script.defer = true
    script.dataset.turnstileScript = "true"
    script.addEventListener("load", onLoad, { once: true })
    script.addEventListener("error", onError, { once: true })
    document.head.appendChild(script)
  })

  return scriptPromise
}

export interface TurnstileWidgetProps {
  onTokenChange: (token: string) => void
  resetSignal?: number
  action?: string
  inputName?: string
  errorMessage?: string | null
  className?: string
}

/**
 * Explicit-mode Cloudflare Turnstile widget synchronized with light/dark theme.
 * Automatically renders nothing when NEXT_PUBLIC_TURNSTILE_SITE_KEY is unset.
 */
export function TurnstileWidget({
  onTokenChange,
  resetSignal = 0,
  action,
  inputName = "turnstileToken",
  errorMessage = null,
  className,
}: TurnstileWidgetProps) {
  const siteKey = resolveTurnstileSiteKey()
  const { resolvedTheme } = useTheme()
  const widgetTheme: TurnstileTheme =
    resolvedTheme === "dark" ? "dark" : "light"

  const containerRef = React.useRef<HTMLDivElement | null>(null)
  const widgetIdRef = React.useRef<string | null>(null)
  const onTokenChangeRef = React.useRef(onTokenChange)

  React.useEffect(() => {
    onTokenChangeRef.current = onTokenChange
  }, [onTokenChange])

  const [token, setToken] = React.useState("")
  const [widgetError, setWidgetError] = React.useState<string | null>(null)
  const [prevResetSignal, setPrevResetSignal] = React.useState(resetSignal)
  if (resetSignal !== prevResetSignal) {
    setPrevResetSignal(resetSignal)
    setToken("")
    setWidgetError(null)
  }

  React.useEffect(() => {
    if (!siteKey) return
    const container = containerRef.current
    if (!container) return

    let cancelled = false
    setToken("")
    setWidgetError(null)
    onTokenChangeRef.current("")

    void loadTurnstileScript()
      .then((api) => {
        if (cancelled || !containerRef.current) return
        if (widgetIdRef.current) {
          try {
            api.remove(widgetIdRef.current)
          } catch {
            // Ignore stale widget IDs on unmount/theme swaps.
          }
          widgetIdRef.current = null
        }

        widgetIdRef.current = api.render(containerRef.current, {
          sitekey: siteKey,
          theme: widgetTheme,
          size: "flexible",
          ...(action ? { action } : {}),
          callback: (nextToken) => {
            if (cancelled) return
            setToken(nextToken)
            setWidgetError(null)
            onTokenChangeRef.current(nextToken)
          },
          "expired-callback": () => {
            if (cancelled) return
            setToken("")
            setWidgetError(TURNSTILE_EXPIRED_MESSAGE)
            onTokenChangeRef.current("")
            if (widgetIdRef.current) {
              try {
                window.turnstile?.reset(widgetIdRef.current)
              } catch {
                // Ignore reset failures during teardown.
              }
            }
          },
          "timeout-callback": () => {
            if (cancelled) return
            setToken("")
            onTokenChangeRef.current("")
            if (widgetIdRef.current) {
              try {
                window.turnstile?.reset(widgetIdRef.current)
              } catch {
                // Ignore reset failures during teardown.
              }
            }
          },
          "error-callback": () => {
            if (cancelled) return
            setToken("")
            setWidgetError(TURNSTILE_ERROR_MESSAGE)
            onTokenChangeRef.current("")
          },
        })
      })
      .catch(() => {
        if (cancelled) return
        setToken("")
        setWidgetError(TURNSTILE_ERROR_MESSAGE)
        onTokenChangeRef.current("")
      })

    return () => {
      cancelled = true
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current)
        } catch {
          // Ignore already-removed widgets.
        }
        widgetIdRef.current = null
      }
    }
  }, [siteKey, widgetTheme, action])

  React.useEffect(() => {
    if (resetSignal === 0) return
    onTokenChangeRef.current("")
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current)
      } catch {
        // Ignore reset failures when widget has unmounted.
      }
    }
  }, [resetSignal])

  if (!siteKey) {
    return null
  }

  const displayError = errorMessage || widgetError

  return (
    <div className={cx("w-full", className)}>
      <input type="hidden" name={inputName} value={token} />
      <div
        ref={containerRef}
        data-turnstile-widget="true"
        data-turnstile-theme={widgetTheme}
        data-turnstile-action={action}
        className="block min-h-16 w-full leading-none [&>div]:block [&>div]:w-full"
      />
      {displayError ? (
        <p
          role="alert"
          className="mt-1.5 text-caption-1-medium text-text-error-primary"
        >
          {displayError}
        </p>
      ) : null}
    </div>
  )
}
