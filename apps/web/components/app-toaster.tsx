"use client"

import { usePathname } from "next/navigation"

import { Toaster } from "@workspace/ui/components/base/toast/toast"
import { isTelegramAppRoute } from "@/lib/appearance"

export function AppToaster() {
  // The shop keeps its cart button and tabs at the bottom of the screen.
  return isTelegramAppRoute(usePathname()) ? (
    <Toaster
      className="boardui top-[max(0.75rem,var(--tma-safe-top,0px))]"
      position="top-center"
    />
  ) : (
    <Toaster className="boardui" />
  )
}
