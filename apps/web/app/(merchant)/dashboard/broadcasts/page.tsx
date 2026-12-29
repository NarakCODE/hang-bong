import { redirect } from "next/navigation"

export default async function LegacyBroadcastsRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const resolved = await searchParams
  if (resolved.create === "1") {
    redirect("/dashboard/broadcasts/new")
  }
  const query = new URLSearchParams({ tab: "broadcasts" })
  for (const [key, value] of Object.entries(resolved)) {
    if (key === "tab") continue
    if (Array.isArray(value)) {
      for (const item of value) query.append(key, item)
    } else if (typeof value === "string") {
      query.append(key, value)
    }
  }
  redirect(`/dashboard/marketing?${query.toString()}`)
}
