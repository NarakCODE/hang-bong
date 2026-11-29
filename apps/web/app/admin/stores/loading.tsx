import { Skeleton, SkeletonGroup } from "@workspace/ui/components/ui/skeleton"

export default function AdminStoresLoading() {
  return (
    <SkeletonGroup
      label="Loading store directory"
      className="flex flex-1 flex-col gap-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton width="160px" height="24px" />
        <Skeleton width="260px" height="32px" className="rounded-md" />
      </div>
      <Skeleton width="320px" height="36px" className="max-w-full rounded-md" />
      <div className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="flex items-center justify-between gap-4 px-4 py-3"
          >
            <div className="flex items-center gap-3">
              <Skeleton width="36px" height="36px" className="rounded-full" />
              <div className="flex flex-col gap-1.5">
                <Skeleton width="140px" height="16px" />
                <Skeleton width="96px" height="12px" />
              </div>
            </div>
            <Skeleton width="72px" height="20px" className="rounded-full" />
          </div>
        ))}
      </div>
    </SkeletonGroup>
  )
}
