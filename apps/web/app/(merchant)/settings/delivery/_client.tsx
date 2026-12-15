"use client"

import { SettingsDeliverySection } from "@/components/dashboard/settings-delivery-section"
import { useSettingsWorkspace } from "@/components/dashboard/settings-workspace-provider"

export default function SettingsDeliveryPage() {
  const {
    activeStore,
    storeCurrency,
    impersonation,
    canManageDelivery,
    storeUnavailable,
  } = useSettingsWorkspace()

  if (storeUnavailable || !canManageDelivery) return null

  return (
    <div id="settings-delivery" className="flex flex-col gap-8">
      <SettingsDeliverySection
        storeId={activeStore.id}
        currency={storeCurrency}
        impersonationSessionId={impersonation?.id}
        readOnly={!canManageDelivery || Boolean(impersonation)}
      />
    </div>
  )
}
