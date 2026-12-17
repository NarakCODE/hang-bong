import { notFound } from "next/navigation"

import SuspendedStoreWorkbenchClient from "./_client"

export default function SuspendedStoreWorkbenchPage() {
  if (process.env.NODE_ENV === "production") {
    notFound()
  }
  return <SuspendedStoreWorkbenchClient />
}
