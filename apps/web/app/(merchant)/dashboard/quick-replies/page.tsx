import { redirect } from "next/navigation"

export default function LegacyQuickRepliesRedirect() {
  redirect("/dashboard/automation?tab=quick-replies")
}
