"use client"

import * as React from "react"

import "./telegram-app.css"
import { cx } from "@workspace/ui/utils/cx"
import {
  setTelegramChromeColor,
  useTelegramWebApp,
} from "@/components/storefront/telegram-webapp"
import { BoardUIScope } from "@/components/ui/boardui-scope"
import { applyThemeToDocument } from "@/lib/appearance"
import type { AccentPreset } from "@/lib/hangbong-types"

/** The page color as #rrggbb, which is the only form Telegram accepts. */
function readPageColor(): string | null {
  const context = document
    .createElement("canvas")
    .getContext("2d", { willReadFrequently: true })
  if (!context) return null
  context.fillStyle = getComputedStyle(document.documentElement).backgroundColor
  context.fillRect(0, 0, 1, 1)
  const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data
  return `#${[r, g, b].map((part) => part.toString(16).padStart(2, "0")).join("")}`
}

/**
 * Frame for the pages that open inside Telegram. It follows Telegram's light
 * or dark mode and matches Telegram's own header and bottom bar to the page.
 */
export function TelegramAppShell({
  accent,
  className,
  children,
}: {
  accent?: AccentPreset
  className?: string
  children: React.ReactNode
}) {
  const { colorScheme, inTelegram } = useTelegramWebApp()

  React.useLayoutEffect(() => {
    applyThemeToDocument(colorScheme)
    const color = readPageColor()
    if (color) setTelegramChromeColor(color)
  }, [colorScheme, inTelegram])

  return (
    <BoardUIScope>
      <div
        data-telegram-app=""
        data-shop-accent={accent}
        className={cx(
          "mx-auto flex min-h-(--tma-height) w-full max-w-lg flex-col bg-background-full pt-(--tma-safe-top)",
          className
        )}
      >
        {children}
      </div>
    </BoardUIScope>
  )
}
