"use client"

import * as React from "react"

const noSubscription = () => () => {}

/** False on the server and while the page starts, then true. */
export function useIsInBrowser(): boolean {
  return React.useSyncExternalStore(
    noSubscription,
    () => true,
    () => false
  )
}
