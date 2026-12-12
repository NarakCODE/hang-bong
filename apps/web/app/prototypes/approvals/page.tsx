import { notFound } from "next/navigation"

import ApprovalsPrototypeClient from "./_client"

export default function ApprovalsPrototypePage() {
  if (process.env.NODE_ENV === "production") {
    notFound()
  }
  return <ApprovalsPrototypeClient />
}
