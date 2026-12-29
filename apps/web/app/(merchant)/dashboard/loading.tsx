import { PageSkeleton } from "@/components/ui/page-skeleton"

export default function DashboardLoading() {
  return (
    <PageSkeleton
      variant="list"
      contained={false}
      label="Loading dashboard"
      className="gap-5 p-4 md:gap-6 md:p-6"
    />
  )
}
