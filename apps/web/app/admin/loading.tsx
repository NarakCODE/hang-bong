import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"

export default function AdminLoading() {
  return (
    <SkeletonGroup
      label="Loading platform admin console"
      className="flex min-h-screen flex-col bg-bg-base"
    >
      <header className="border-b border-border-gray bg-bg-secondary">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 md:px-6">
          <div className="flex items-center gap-3">
            <Skeleton width="120px" height="24px" />
            <div className="hidden items-center gap-2 md:flex">
              <Skeleton width="76px" height="28px" />
              <Skeleton width="76px" height="28px" />
              <Skeleton width="88px" height="28px" />
              <Skeleton width="88px" height="28px" />
            </div>
          </div>
          <Skeleton width="84px" height="28px" />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 md:px-6">
        <div className="flex flex-col gap-1.5">
          <SkeletonText variant="text-title-mini-medium" width="210px" />
          <SkeletonText variant="text-body-small-regular" width="320px" />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="flex flex-col gap-2 rounded-lg border border-border-gray bg-bg-primary p-4"
            >
              <SkeletonText variant="text-body-mini-medium" width="104px" />
              <SkeletonText variant="text-title-small-medium" width="96px" />
              <SkeletonText variant="text-body-mini-regular" width="144px" />
            </div>
          ))}
        </div>

        <div className="rounded-lg border border-border-gray bg-bg-primary">
          <div className="border-b border-border-gray px-4 py-3">
            <SkeletonText variant="text-body-regular-medium" width="180px" />
          </div>
          <div className="divide-y divide-border-gray">
            {[0, 1, 2, 3].map((row) => (
              <div
                key={row}
                className="flex items-center justify-between gap-4 px-4 py-3"
              >
                <SkeletonText variant="text-body-small-medium" width="200px" />
                <Skeleton width="96px" height="24px" />
              </div>
            ))}
          </div>
        </div>
      </main>
    </SkeletonGroup>
  )
}
