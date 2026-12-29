import { redirect } from "next/navigation"

export default async function LegacyPostsRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const resolved = await searchParams
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(resolved)) {
    if (Array.isArray(value)) {
      for (const item of value) query.append(key, item)
    } else if (typeof value === "string") {
      query.append(key, value)
    }
  }
  const qs = query.toString()
  redirect(qs ? `/dashboard/marketing?${qs}` : "/dashboard/marketing")
}
