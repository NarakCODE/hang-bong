import { Skeleton, SkeletonGroup } from "@workspace/ui/components/ui/skeleton"

export default function AdminKycLoading() {
  return (
    <SkeletonGroup
      label="Loading KYC verification queue"
      className="flex flex-1 flex-col gap-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton width="200px" height="24px" />
        <Skeleton width="280px" height="32px" className="rounded-md" />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-12">
        <div className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary p-2 lg:col-span-5">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="flex flex-col gap-1.5 px-3 py-3">
              <Skeleton width="150px" height="16px" />
              <Skeleton width="200px" height="12px" />
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-5 rounded-xl border border-border-gray bg-bg-primary p-6 lg:col-span-7">
          <div className="flex items-center gap-3">
            <Skeleton width="44px" height="44px" className="rounded-full" />
            <div className="flex flex-col gap-1.5">
              <Skeleton width="180px" height="18px" />
              <Skeleton width="220px" height="14px" />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Skeleton width="100%" height="36px" />
            <Skeleton width="100%" height="36px" />
            <Skeleton width="100%" height="36px" />
            <Skeleton width="100%" height="36px" />
          </div>
        </div>
      </div>
    </SkeletonGroup>
  )
}
