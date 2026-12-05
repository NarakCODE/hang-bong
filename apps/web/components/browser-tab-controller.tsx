"use client"

import * as React from "react"
import { usePathname } from "next/navigation"

import { useTheme } from "@/components/theme-provider"
import {
  formatBrowserTabTitle,
  isLocalRuntime,
  resolveBrowserTabIcons,
} from "@/lib/browser-tab"

function syncDocumentIcons(options: {
  isLocal: boolean
  theme: string
  resolvedTheme: "light" | "dark"
}) {
  if (typeof document === "undefined") return

  const icons = resolveBrowserTabIcons({ isLocal: options.isLocal })
  const links = Array.from(
    document.head.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')
  )

  if (links.length === 0) {
    const link = document.createElement("link")
    link.rel = "icon"
    link.type = "image/svg+xml"
    link.href =
      options.theme === "system"
        ? icons.fallback
        : options.resolvedTheme === "dark"
          ? icons.dark
          : icons.light
    document.head.appendChild(link)
    return
  }

  for (const link of links) {
    if (!link.dataset.hbMedia && link.media) {
      link.dataset.hbMedia = link.media
    }
    const baseMedia = link.dataset.hbMedia || ""

    if (options.theme === "system") {
      if (baseMedia) {
        link.media = baseMedia
      } else {
        link.removeAttribute("media")
      }
      if (baseMedia.includes("dark")) {
        link.href = icons.dark
      } else if (baseMedia.includes("light")) {
        link.href = icons.light
      } else {
        link.href = icons.fallback
      }
    } else {
      link.removeAttribute("media")
      link.href = options.resolvedTheme === "dark" ? icons.dark : icons.light
    }
  }
}

export function BrowserTabController() {
  const pathname = usePathname()
  const { theme, resolvedTheme } = useTheme()

  React.useEffect(() => {
    const isLocal = isLocalRuntime({ hostname: window.location.hostname })
    syncDocumentIcons({ isLocal, theme, resolvedTheme })
  }, [pathname, theme, resolvedTheme])

  React.useEffect(() => {
    const isLocal = isLocalRuntime({ hostname: window.location.hostname })
    if (!isLocal) return

    const ensureLocalPrefix = () => {
      const current = document.title
      if (!current) return
      const next = formatBrowserTabTitle(current, { isLocal: true })
      if (next !== current) {
        document.title = next
      }
    }

    ensureLocalPrefix()

    const observer = new MutationObserver(() => {
      ensureLocalPrefix()
    })
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    })

    return () => observer.disconnect()
  }, [pathname])

  return null
}
