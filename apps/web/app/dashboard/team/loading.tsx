import { PageSkeleton } from "@/components/ui/page-skeleton"

export default function TeamLoading() {
  return (
    <PageSkeleton
      variant="list"
      showToolbar={false}
      rowMedia="circle"
      label="Loading team members"
    />
  )
}
