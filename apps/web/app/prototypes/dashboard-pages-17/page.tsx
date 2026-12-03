import type { Metadata } from "next"

import CompanyPage from "@/components/panelo-ui/blocks/dashboard-pages/seventeen"

export const metadata: Metadata = {
  title: "CRM company",
  description: "Panelo CRM company page.",
}

export default function DashboardPages17Page() {
  return <CompanyPage />
}
