"use client"

import { Toaster } from "@workspace/ui/components/ui/toast"
import { useTheme } from "@/components/theme-provider"

export function AppToaster() {
  const { resolvedTheme } = useTheme()
  return <Toaster theme={resolvedTheme} />
}
