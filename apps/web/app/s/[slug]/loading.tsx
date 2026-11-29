import { Skeleton, SkeletonGroup } from "@workspace/ui/components/ui/skeleton"

export default function StorefrontLoading() {
  return (
    <div className="min-h-screen bg-bg-base text-text-primary">
      <SkeletonGroup
        label="Loading storefront"
        className="mx-auto flex min-h-screen w-full max-w-lg flex-col pb-24"
      >
        <div className="flex flex-col gap-3 border-b border-border-gray bg-bg-primary px-4 py-4">
          <div className="flex items-center gap-3">
            <Skeleton width="44px" height="44px" className="shrink-0 rounded-full" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton width="160px" height="20px" />
              <Skeleton width="210px" height="14px" />
            </div>
          </div>
          <Skeleton width="100%" height="36px" className="rounded-md" />
          <div className="flex gap-1.5">
            <Skeleton width="56px" height="26px" className="rounded-full" />
            <Skeleton width="76px" height="26px" className="rounded-full" />
            <Skeleton width="84px" height="26px" className="rounded-full" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 p-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="flex flex-col gap-2.5 rounded-xl border border-border-gray bg-bg-primary p-3"
            >
              <Skeleton width="100%" height="144px" className="rounded-lg" />
              <Skeleton width="80%" height="16px" />
              <div className="flex items-center justify-between pt-1">
                <Skeleton width="56px" height="16px" />
                <Skeleton width="60px" height="28px" className="rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      </SkeletonGroup>
    </div>
  )
}
