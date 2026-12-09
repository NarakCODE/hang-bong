import { PageSkeleton } from "@/components/ui/page-skeleton"

export default function DashboardLoading() {
  return (
    <PageSkeleton
      variant="overview"
      showSubtitle
      rows={4}
      label="Loading store overview"
    />
  )
}
