import Link from "next/link"
import {
  STATUS_LINK_PRIMARY,
  STATUS_LINK_SECONDARY,
  StatusPage,
} from "@/components/feedback/status-page"

export default function AdminNotFound() {
  return (
    <StatusPage
      variant="embedded"
      code="404"
      label="Not found"
      title="Admin page not found"
      description="This admin console route does not exist or may have moved."
      primaryAction={
        <Link href="/admin" className={STATUS_LINK_PRIMARY}>
          Admin overview
        </Link>
      }
      secondaryAction={
        <Link href="/admin/stores" className={STATUS_LINK_SECONDARY}>
          View stores
        </Link>
      }
    />
  )
}
