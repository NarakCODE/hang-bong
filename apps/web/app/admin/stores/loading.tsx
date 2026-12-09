import { PageSkeleton } from "@/components/ui/page-skeleton"

export default function AdminStoresLoading() {
  return (
    <PageSkeleton
      variant="list"
      contained={false}
      rowMedia="circle"
      label="Loading store directory"
    />
  )
}
