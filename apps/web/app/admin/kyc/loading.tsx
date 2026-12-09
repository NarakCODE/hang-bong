import { PageSkeleton } from "@/components/ui/page-skeleton"

export default function AdminKycLoading() {
  return (
    <PageSkeleton
      variant="split"
      splitRatio="5-7"
      contained={false}
      rows={4}
      label="Loading KYC verification queue"
    />
  )
}
