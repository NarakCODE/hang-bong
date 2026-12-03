import { cache } from "react"
import type { Metadata } from "next"

import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { PaymentStatusView } from "@/components/pay/payment-status-view"
import { fetchPublicPaymentRequest } from "@/lib/api/pay-public"
import { resolveServerDirectSseOrigin } from "@/lib/realtime/direct-stream"

const getCachedPaymentRequest = cache((token: string) =>
  fetchPublicPaymentRequest(token)
)

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>
}): Promise<Metadata> {
  const { token } = await params
  const loaded = await getCachedPaymentRequest(token)
  if (!loaded.ok) {
    return { title: "Payment status" }
  }
  return {
    title: `${loaded.data.title} — ${loaded.data.store.name}`,
    description: `Pay ${loaded.data.store.name} via KHQR`,
  }
}

export default async function PublicPayStatusPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const loaded = await getCachedPaymentRequest(token)

  if (!loaded.ok) {
    return (
      <main className="flex min-h-dvh w-full flex-col items-center justify-start bg-bg-base px-4 pt-10 pb-10">
        <div className="w-full max-w-md rounded-xl border border-border-gray bg-bg-primary p-6 shadow-none">
          <EmptyState
            size="section"
            icon="warning"
            title="Payment link unavailable"
            description={loaded.message}
          />
        </div>
      </main>
    )
  }

  return (
    <PaymentStatusView
      initialPayment={loaded.data}
      directSseOrigin={resolveServerDirectSseOrigin()}
    />
  )
}
