import { cache } from "react"
import type { Metadata } from "next"

import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { TmaAdminClient } from "@/components/tma-admin/tma-admin-client"
import { loadTmaAdminMeta } from "@/lib/api/tma-admin"

const getCachedMeta = cache((slug: string) => loadTmaAdminMeta(slug))

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const loaded = await getCachedMeta(slug)
  if (!loaded.ok) return { title: "Staff Console" }
  return {
    title: `${loaded.data.name} — Staff Console`,
    description: `Merchant operations Mini App for ${loaded.data.name}`,
  }
}

export default async function TmaAdminPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const loaded = await getCachedMeta(slug)
  if (!loaded.ok) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center bg-bg-base p-4">
        <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
          <EmptyState
            size="section"
            icon="warning"
            title="Store console unavailable"
            description={loaded.message}
          />
        </div>
      </main>
    )
  }

  return <TmaAdminClient meta={loaded.data} />
}
