import { Skeleton, SkeletonGroup } from "@workspace/ui/components/ui/skeleton"

export default function AdminAuditLogsLoading() {
  return (
    <SkeletonGroup
      label="Loading audit logs"
      className="flex flex-1 flex-col gap-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton width="190px" height="24px" />
        <Skeleton width="340px" height="32px" className="rounded-md" />
      </div>
      <Skeleton width="320px" height="36px" className="max-w-full rounded-md" />
      <div className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="flex items-center justify-between gap-3 px-4 py-3"
          >
            <div className="flex flex-col gap-1.5">
              <Skeleton width="220px" height="16px" />
              <Skeleton width="260px" height="12px" />
            </div>
            <Skeleton width="16px" height="16px" />
          </div>
        ))}
      </div>
    </SkeletonGroup>
  )
}
