"use client"

import * as React from "react"

import { useTelegramWebApp } from "@/components/storefront/telegram-webapp"

function syncThemeColor(): void {
  const surface =
    document.querySelector(".hangbong-tma-sticky-bar") ??
    document.querySelector(".hangbong-tma")
  const background = surface
    ? getComputedStyle(surface).backgroundColor
    : ""
  if (!background) return

  let meta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"][data-hangbong-tma="true"]'
  )
  if (!meta) {
    meta = document.createElement("meta")
    meta.name = "theme-color"
    meta.setAttribute("data-hangbong-tma", "true")
    document.head.appendChild(meta)
  }
  meta.content = background
}

export function StorefrontChrome() {
  const tg = useTelegramWebApp()

  React.useEffect(() => {
    document.documentElement.classList.add("hangbong-tma-root")
    document.body.classList.add("hangbong-tma-root")
    return () => {
      document.documentElement.classList.remove("hangbong-tma-root")
      document.body.classList.remove("hangbong-tma-root")
      document
        .querySelector('meta[name="theme-color"][data-hangbong-tma="true"]')
        ?.remove()
    }
  }, [])

  React.useEffect(() => {
    syncThemeColor()
  }, [tg.colorScheme, tg.nativeTheme])

  return null
}
