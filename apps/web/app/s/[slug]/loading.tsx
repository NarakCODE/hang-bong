import { Skeleton, SkeletonGroup } from "@workspace/ui/components/ui/skeleton"

export default function StorefrontLoading() {
  return (
    <div className="min-h-dvh bg-bg-secondary text-text-primary">
      <SkeletonGroup
        label="Loading storefront"
        className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-3 p-4 pb-28"
      >
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3 rounded-xl border border-border-gray bg-bg-primary px-4 py-3">
            <Skeleton width="44px" height="44px" className="shrink-0 rounded-full" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton width="152px" height="18px" />
              <Skeleton width="204px" height="14px" />
            </div>
          </div>
          <Skeleton width="100%" height="44px" className="rounded-xl" />
          <div className="flex gap-2 pb-0.5">
            <Skeleton width="56px" height="34px" className="rounded-xl" />
            <Skeleton width="84px" height="34px" className="rounded-xl" />
            <Skeleton width="92px" height="34px" className="rounded-xl" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="flex flex-col gap-2.5 rounded-xl border border-border-gray bg-bg-primary p-3"
            >
              <Skeleton width="100%" height="144px" className="aspect-square rounded-lg" />
              <Skeleton width="78%" height="16px" />
              <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
                <Skeleton width="52px" height="16px" />
                <Skeleton width="64px" height="32px" className="rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      </SkeletonGroup>
    </div>
  )
}
