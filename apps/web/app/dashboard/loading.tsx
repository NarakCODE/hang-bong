import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"

export default function DashboardLoading() {
  return (
    <SkeletonGroup
      label="Loading store overview"
      className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:p-6"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <SkeletonText variant="text-title-mini-medium" width="200px" />
          <SkeletonText variant="text-body-small-regular" width="280px" />
        </div>
        <Skeleton width="120px" height="32px" className="rounded-md" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="flex flex-col gap-2 rounded-lg border border-border-gray bg-bg-primary p-4"
          >
            <SkeletonText variant="text-body-mini-medium" width="96px" />
            <SkeletonText variant="text-title-small-medium" width="120px" />
            <SkeletonText variant="text-body-mini-regular" width="140px" />
          </div>
        ))}
      </div>

      <div className="rounded-lg border border-border-gray bg-bg-primary">
        <div className="border-b border-border-gray px-4 py-3">
          <SkeletonText variant="text-body-regular-medium" width="160px" />
        </div>
        <div className="divide-y divide-border-gray">
          {[0, 1, 2, 3].map((row) => (
            <div
              key={row}
              className="flex items-center justify-between gap-4 px-4 py-3"
            >
              <SkeletonText variant="text-body-small-medium" width="180px" />
              <Skeleton width="88px" height="24px" />
            </div>
          ))}
        </div>
      </div>
    </SkeletonGroup>
  )
}
