import * as React from "react"
import type { Metadata } from "next"

import { SettingsHeadersHarness } from "./harness"

export const metadata: Metadata = {
  title: "Settings headers stress test",
  description:
    "Dev-only /break-ui stress harness for title-only SettingsShell and SettingsGroup headers.",
}

export default function SettingsHeadersPrototypePage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-bg-base" />}>
      <SettingsHeadersHarness />
    </React.Suspense>
  )
}
