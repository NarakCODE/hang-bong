import { hydrateAdminOverview } from "@/lib/query/server-prefetch"

import AdminOverviewPageClient from "./_client"

export default function AdminOverviewPage() {
  return hydrateAdminOverview(<AdminOverviewPageClient />)
}
