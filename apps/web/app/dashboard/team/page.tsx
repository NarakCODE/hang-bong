import { TeamWorkspaceWithSuspense } from "@/components/dashboard/team-workspace"
import {
  hydrateMerchantRoute,
  prefetchTeamPage,
} from "@/lib/query/server-prefetch"

export default function TeamPage() {
  return hydrateMerchantRoute(<TeamWorkspaceWithSuspense />, prefetchTeamPage)
}
