import { redirect } from "next/navigation"

export default async function LegacyDashboardSettingsRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ slug?: string[] }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { slug } = await params
  const resolvedSearch = await searchParams
  const query = new URLSearchParams()

  for (const [key, value] of Object.entries(resolvedSearch)) {
    if (Array.isArray(value)) {
      for (const item of value) query.append(key, item)
    } else if (typeof value === "string") {
      query.append(key, value)
    }
  }

  const suffix = slug && slug.length > 0 ? `/${slug.join("/")}` : ""
  const qs = query.toString()
  redirect(qs ? `/settings${suffix}?${qs}` : `/settings${suffix}`)
}
