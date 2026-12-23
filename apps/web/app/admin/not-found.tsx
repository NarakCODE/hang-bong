import { StatusPage } from "@/components/feedback/status-page"
import { ButtonNextLink } from "@/components/ui/links"

export default function AdminNotFound() {
  return (
    <StatusPage
      variant="embedded"
      code="404"
      label="Not found"
      title="Admin page not found"
      description="This admin console route does not exist or may have moved."
      primaryAction={
        <ButtonNextLink size="small" href="/admin">
          Admin overview
        </ButtonNextLink>
      }
      secondaryAction={
        <ButtonNextLink variant="secondary" size="small" href="/admin/stores">
          View stores
        </ButtonNextLink>
      }
    />
  )
}
