import { PageSkeleton } from "@/components/ui/page-skeleton"

export default function AdminLoading() {
  return (
    <PageSkeleton
      variant="overview"
      withAdminHeader
      showSubtitle
      showHeaderAction={false}
      rows={4}
      label="Loading platform admin console"
    />
  )
}
