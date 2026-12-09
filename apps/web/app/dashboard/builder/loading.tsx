import { PageSkeleton } from "@/components/ui/page-skeleton"

export default function BuilderLoading() {
  return (
    <PageSkeleton
      variant="split"
      splitRatio="7-5"
      label="Loading Telegram chat shop"
    />
  )
}
