import Link from "next/link"
import {
  STATUS_LINK_PRIMARY,
  STATUS_LINK_SECONDARY,
  StatusPage,
} from "@/components/feedback/status-page"

export default function DashboardNotFound() {
  return (
    <StatusPage
      variant="embedded"
      code="404"
      label="Not found"
      title="Dashboard page not found"
      description="This workspace route does not exist or the requested record was removed."
      primaryAction={
        <Link href="/dashboard" className={STATUS_LINK_PRIMARY}>
          Overview
        </Link>
      }
      secondaryAction={
        <Link href="/dashboard/orders" className={STATUS_LINK_SECONDARY}>
          View orders
        </Link>
      }
    />
  )
}
