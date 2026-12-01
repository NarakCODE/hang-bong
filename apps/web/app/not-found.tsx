import Link from "next/link"
import {
  STATUS_LINK_PRIMARY,
  STATUS_LINK_SECONDARY,
  StatusPage,
} from "@/components/feedback/status-page"

export default function NotFound() {
  return (
    <StatusPage
      code="404"
      label="Page not found"
      title="Page not found"
      description="The page you requested does not exist or may have moved to another address."
      primaryAction={
        <Link href="/" className={STATUS_LINK_PRIMARY}>
          Back to home
        </Link>
      }
      secondaryAction={
        <Link href="/dashboard" className={STATUS_LINK_SECONDARY}>
          Open dashboard
        </Link>
      }
    />
  )
}
