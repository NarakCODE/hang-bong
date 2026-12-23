"use client"

import * as React from "react"

import { Kbd } from "@workspace/ui/components/base/kbd/kbd"

function subscribeNoop(): () => void {
  return () => undefined
}

/** A shortcut with the reader's own modifier key: "⌘K" on Apple devices, "Ctrl K" elsewhere. */
export function useShortcutLabel(letter: string): string {
  const isApple = React.useSyncExternalStore(
    subscribeNoop,
    () => /Mac|iPhone|iPod|iPad/i.test(navigator.platform),
    () => false
  )
  return isApple ? `⌘${letter}` : `Ctrl ${letter}`
}

export function Shortcut({
  letter,
  className,
}: {
  letter: string
  className?: string
}) {
  return <Kbd className={className}>{useShortcutLabel(letter)}</Kbd>
}
