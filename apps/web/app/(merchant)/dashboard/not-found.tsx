import { StatusPage } from "@/components/feedback/status-page"
import { ButtonNextLink } from "@/components/ui/links"

export default function DashboardNotFound() {
  return (
    <StatusPage
      variant="embedded"
      code="404"
      label="Not found"
      title="Dashboard page not found"
      description="This workspace route does not exist or the requested record was removed."
      primaryAction={
        <ButtonNextLink size="small" href="/dashboard">
          Overview
        </ButtonNextLink>
      }
      secondaryAction={
        <ButtonNextLink
          variant="secondary"
          size="small"
          href="/dashboard/orders"
        >
          View orders
        </ButtonNextLink>
      }
    />
  )
}
