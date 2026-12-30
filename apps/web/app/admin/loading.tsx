import { PageSkeleton } from "@/components/ui/page-skeleton"

export default function AdminLoading() {
  return (
    <PageSkeleton
      variant="list"
      contained={false}
      label="Loading admin"
      className="gap-5"
    />
  )
}
