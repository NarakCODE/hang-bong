import { notFound } from "next/navigation"

import PendingApprovalPrototypeClient from "./_client"

export default function PendingApprovalPrototypePage() {
  if (process.env.NODE_ENV === "production") {
    notFound()
  }
  return <PendingApprovalPrototypeClient />
}
