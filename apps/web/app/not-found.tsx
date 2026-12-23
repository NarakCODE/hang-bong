import { StatusPage } from "@/components/feedback/status-page"
import { ButtonNextLink } from "@/components/ui/links"

export default function NotFound() {
  return (
    <StatusPage
      code="404"
      label="Page not found"
      title="Page not found"
      description="The page you requested does not exist or may have moved to another address."
      primaryAction={
        <ButtonNextLink size="small" href="/">
          Back to home
        </ButtonNextLink>
      }
      secondaryAction={
        <ButtonNextLink variant="secondary" size="small" href="/dashboard">
          Open dashboard
        </ButtonNextLink>
      }
    />
  )
}
