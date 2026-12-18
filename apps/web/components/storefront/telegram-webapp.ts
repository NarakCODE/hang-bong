"use client"

import * as React from "react"

import {
  resolveTelegramPlatform,
  type TelegramColorScheme,
  type TelegramPlatform,
} from "@/lib/storefront-helpers"

export interface TelegramWebAppInstance {
  initData?: string
  colorScheme?: TelegramColorScheme
  platform?: string
  ready?: () => void
  expand?: () => void
  close?: () => void
  setHeaderColor?: (color: string) => void
  setBackgroundColor?: (color: string) => void
  setBottomBarColor?: (color: string) => void
  onEvent?: (eventType: string, callback: () => void) => void
  offEvent?: (eventType: string, callback: () => void) => void
  BackButton?: {
    show?: () => void
    hide?: () => void
    onClick?: (callback: () => void) => void
    offClick?: (callback: () => void) => void
  }
  HapticFeedback?: {
    impactOccurred?: (
      style: "light" | "medium" | "heavy" | "rigid" | "soft"
    ) => void
    notificationOccurred?: (type: "error" | "success" | "warning") => void
    selectionChanged?: () => void
  }
}

export type TelegramWebAppWindow = Window & {
  Telegram?: {
    WebApp?: TelegramWebAppInstance
  }
}

export interface TelegramWebAppSnapshot {
  initData: string
  colorScheme: TelegramColorScheme
  platform: TelegramPlatform
  inTelegram: boolean
  nativeTheme: boolean
}

const SERVER_TELEGRAM_SNAPSHOT: TelegramWebAppSnapshot = {
  initData: "",
  colorScheme: "light",
  platform: "base",
  inTelegram: false,
  nativeTheme: false,
}

let cachedSnapshot: TelegramWebAppSnapshot = SERVER_TELEGRAM_SNAPSHOT

function readTelegramWebApp(): TelegramWebAppInstance | undefined {
  if (typeof window === "undefined") return undefined
  return (window as TelegramWebAppWindow).Telegram?.WebApp
}

export function closeTelegramWebApp(): boolean {
  const tg = readTelegramWebApp()
  if (typeof tg?.close === "function") {
    tg.close()
    return true
  }
  return false
}

function readTelegramSnapshot(): TelegramWebAppSnapshot {
  if (typeof window === "undefined") return SERVER_TELEGRAM_SNAPSHOT
  const tg = readTelegramWebApp()
  const initData = tg?.initData ?? ""
  const inTelegram = Boolean(tg && (initData.length > 0 || Boolean(tg.platform && tg.platform !== "unknown")))
  const prefersDark =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  const colorScheme: TelegramColorScheme = tg?.colorScheme
    ? tg.colorScheme === "dark"
      ? "dark"
      : "light"
    : prefersDark
      ? "dark"
      : "light"
  const platform = resolveTelegramPlatform(tg?.platform)
  const nativeTheme =
    inTelegram &&
    getComputedStyle(document.documentElement)
      .getPropertyValue("--tg-theme-bg-color")
      .trim().length > 0

  if (
    cachedSnapshot.initData === initData &&
    cachedSnapshot.colorScheme === colorScheme &&
    cachedSnapshot.platform === platform &&
    cachedSnapshot.inTelegram === inTelegram &&
    cachedSnapshot.nativeTheme === nativeTheme
  ) {
    return cachedSnapshot
  }

  cachedSnapshot = {
    initData,
    colorScheme,
    platform,
    inTelegram,
    nativeTheme,
  }
  return cachedSnapshot
}

function subscribeTelegramWebApp(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {}

  let currentTg = readTelegramWebApp()
  const attachTgListeners = (tg: TelegramWebAppInstance | undefined) => {
    tg?.onEvent?.("themeChanged", callback)
  }
  const detachTgListeners = (tg: TelegramWebAppInstance | undefined) => {
    tg?.offEvent?.("themeChanged", callback)
  }

  attachTgListeners(currentTg)

  const handleReady = () => {
    const nextTg = readTelegramWebApp()
    if (nextTg !== currentTg) {
      detachTgListeners(currentTg)
      currentTg = nextTg
      attachTgListeners(currentTg)
    }
    callback()
  }

  window.addEventListener("telegram-webapp-ready", handleReady)
  window.addEventListener("load", handleReady, { once: true })

  const mediaQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null
  mediaQuery?.addEventListener("change", callback)

  return () => {
    detachTgListeners(currentTg)
    window.removeEventListener("telegram-webapp-ready", handleReady)
    window.removeEventListener("load", handleReady)
    mediaQuery?.removeEventListener("change", callback)
  }
}

function getServerTelegramSnapshot(): TelegramWebAppSnapshot {
  return SERVER_TELEGRAM_SNAPSHOT
}

export function useTelegramWebApp(): TelegramWebAppSnapshot {
  const snapshot = React.useSyncExternalStore(
    subscribeTelegramWebApp,
    readTelegramSnapshot,
    getServerTelegramSnapshot
  )

  React.useEffect(() => {
    const tg = readTelegramWebApp()
    if (!tg) return
    tg.ready?.()
    tg.expand?.()
    try {
      tg.setHeaderColor?.("secondary_bg_color")
      tg.setBackgroundColor?.("secondary_bg_color")
      tg.setBottomBarColor?.("bottom_bar_bg_color")
    } catch {
      // Older Telegram WebApp clients reject theme key names.
    }
  }, [snapshot.inTelegram, snapshot.colorScheme])

  return snapshot
}

export function useTelegramBackButton(
  visible: boolean,
  onBack: () => void,
  enabled: boolean
): void {
  const callbackRef = React.useRef(onBack)
  React.useEffect(() => {
    callbackRef.current = onBack
  }, [onBack])

  React.useEffect(() => {
    if (!enabled) return
    const backButton = readTelegramWebApp()?.BackButton
    if (!backButton) return

    const handler = () => callbackRef.current()
    if (visible) {
      backButton.show?.()
      backButton.onClick?.(handler)
    } else {
      backButton.hide?.()
    }

    return () => {
      backButton.offClick?.(handler)
      backButton.hide?.()
    }
  }, [visible, enabled])
}

export type HapticKind =
  | "selection"
  | "light"
  | "medium"
  | "success"
  | "warning"
  | "error"

export function triggerHaptic(kind: HapticKind): void {
  const haptic = readTelegramWebApp()?.HapticFeedback
  if (!haptic) return
  try {
    if (kind === "selection") {
      haptic.selectionChanged?.()
    } else if (kind === "light" || kind === "medium") {
      haptic.impactOccurred?.(kind)
    } else {
      haptic.notificationOccurred?.(kind)
    }
  } catch {
    // HapticFeedback is optional across Desktop/Web clients.
  }
}
