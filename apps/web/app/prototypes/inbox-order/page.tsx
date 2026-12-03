import * as React from "react"
import type { Metadata } from "next"

import { PrototypeHarness } from "./prototype-harness"

export const metadata: Metadata = {
  title: "Inbox order prototype",
  description:
    "Telegram, Messenger, and Instagram explorations for creating an order inside a Roast & Co. inbox DM.",
}

export default function InboxOrderPrototypePage() {
  return (
    <React.Suspense fallback={<div className="h-dvh bg-bg-base" />}>
      <PrototypeHarness />
    </React.Suspense>
  )
}
