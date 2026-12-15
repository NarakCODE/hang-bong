"use client"

import { SettingsProfileSection } from "@/components/dashboard/settings-profile-section"
import { useSettingsWorkspace } from "@/components/dashboard/settings-workspace-provider"

export default function SettingsProfilePage() {
  const { impersonation } = useSettingsWorkspace()

  return (
    <div id="settings-profile">
      <SettingsProfileSection readOnly={Boolean(impersonation)} />
    </div>
  )
}
