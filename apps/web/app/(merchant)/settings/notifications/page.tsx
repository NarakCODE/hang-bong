"use client"

import * as React from "react"
import { Link01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Switch } from "@workspace/ui/components/ui/switch"
import { useAccess } from "@/components/auth/access-provider"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { SettingsGroup, SettingsRow } from "@/components/dashboard/settings-group"
import { useNotifications } from "@/components/notifications/notifications-provider"

export default function SettingsNotificationsPage() {
  const access = useAccess()
  const {
    locale,
    staff,
    linkCurrentStaffTelegram,
    toggleStaffAlerts,
    isActionPending,
  } = useHangBong()
  const notifications = useNotifications()
  const isKm = locale === "km"
  const linkingTelegram = isActionPending("staff:telegram-link")
  const [togglingAlerts, setTogglingAlerts] = React.useState(false)

  const currentStaff = React.useMemo(() => {
    const email = access?.user.email?.trim().toLowerCase()
    const userId = access?.user.id
    return (
      staff.find(
        (member) =>
          (userId && member.id === userId) ||
          (email && member.email.trim().toLowerCase() === email)
      ) ?? null
    )
  }, [access?.user.email, access?.user.id, staff])

  const handleToggleOrderAlerts = async () => {
    if (!currentStaff || togglingAlerts) return
    setTogglingAlerts(true)
    try {
      await toggleStaffAlerts(currentStaff.id)
    } finally {
      setTogglingAlerts(false)
    }
  }

  return (
    <div id="settings-notifications" className="flex flex-col gap-8">
      <SettingsGroup>
        <SettingsRow
          title={isKm ? "ភ្ជាប់គណនី Telegram" : "Telegram alert bot"}
          description={
            isKm
              ? "ទទួលសារផ្ទាល់តាម Telegram ពេលមានការបញ្ជាទិញថ្មី។"
              : "Link your Telegram account to receive instant order alerts."
          }
          action={
            <Button
              type="button"
              mode="secondary"
              size="small"
              iconStart={
                <HugeiconsIcon
                  icon={Link01Icon}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              }
              loading={{ isLoading: linkingTelegram }}
              disabled={linkingTelegram}
              onClick={() => void linkCurrentStaffTelegram()}
            >
              {isKm ? "ភ្ជាប់ Telegram" : "Link Telegram alerts"}
            </Button>
          }
        />

        {currentStaff ? (
          <SettingsRow
            title={isKm ? "បើកការជូនដំណឹងការបញ្ជាទិញ" : "Receive order alerts"}
            htmlFor="settings-receive-order-alerts"
            action={
              <Switch
                id="settings-receive-order-alerts"
                aria-label="Receive order alerts"
                checked={currentStaff.receiveOrderAlerts}
                disabled={togglingAlerts}
                onCheckedChange={() => void handleToggleOrderAlerts()}
              />
            }
          />
        ) : null}

        <SettingsRow
          title={isKm ? "ស្ថានភាពតភ្ជាប់ផ្ទាល់" : "Live notification stream"}
          description={
            isKm
              ? "ការជូនដំណឹងក្នុងកម្មវិធីធ្វើបច្ចុប្បន្នភាពដោយស្វ័យប្រវត្តិ។"
              : "In-app notification bell updates automatically in real time."
          }
          action={
            <div className="flex items-center gap-2">
              <Badge
                title={
                  notifications.connectionState === "connected"
                    ? "Connected"
                    : notifications.connectionState
                }
                type={
                  notifications.connectionState === "connected"
                    ? "green"
                    : "amber"
                }
                size="small"
              />
              {notifications.unreadCount > 0 ? (
                <span className="text-body-mini-regular text-text-secondary tabular-nums">
                  {notifications.unreadCount} unread
                </span>
              ) : null}
            </div>
          }
        />
      </SettingsGroup>
    </div>
  )
}
