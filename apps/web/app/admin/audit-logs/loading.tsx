import { PageSkeleton } from "@/components/ui/page-skeleton"

export default function AdminAuditLogsLoading() {
  return (
    <PageSkeleton
      variant="list"
      contained={false}
      rowMedia="none"
      label="Loading audit logs"
    />
  )
}
