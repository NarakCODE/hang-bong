import * as React from "react"
import type { Metadata } from "next"

import { PrototypeHarness } from "./prototype-harness"

export const metadata: Metadata = {
  title: "Social chat prototype",
  description:
    "Interactive design exploration for Facebook Messenger and Instagram DM /command automation.",
}

export default function SocialChatPrototypePage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-bg-base" />}>
      <PrototypeHarness />
    </React.Suspense>
  )
}
