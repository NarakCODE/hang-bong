import { cache } from "react"
import type { Metadata } from "next"

import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { TelegramAppShell } from "@/components/storefront/telegram-app-shell"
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
      <TelegramAppShell className="justify-center px-4">
        <main>
          <EmptyState
            size="page"
            figure="no-results"
            title={
              <span role="heading" aria-level={1}>
                Store console unavailable
              </span>
            }
            description={loaded.message}
          />
        </main>
      </TelegramAppShell>
    )
  }

  return <TmaAdminClient meta={loaded.data} />
}
