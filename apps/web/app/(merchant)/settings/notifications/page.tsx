"use client"

import * as React from "react"
import { RiLinkM } from "@remixicon/react"

import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Switch } from "@workspace/ui/components/base/switch/switch"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { useAccess } from "@/components/auth/access-provider"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import { StaffTelegramSection } from "@/components/dashboard/staff-telegram-section"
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
    <div id="settings-notifications" className="flex flex-col gap-6">
      <SettingsGroup>
        <SettingsRow
          title={isKm ? "ភ្ជាប់គណនី Telegram" : "Telegram alert bot"}
          description={
            isKm
              ? "ទទួលសារផ្ទាល់តាម Telegram ពេលមានការបញ្ជាទិញថ្មី។"
              : "Link your Telegram account to receive instant order alerts."
          }
          action={
            <LoadingButton
              variant="secondary"
              size="small"
              leadingIcon={RiLinkM}
              isLoading={linkingTelegram}
              type="button"
              disabled={linkingTelegram}
              onClick={() => void linkCurrentStaffTelegram()}
            >
              {isKm ? "ភ្ជាប់ Telegram" : "Link Telegram alerts"}
            </LoadingButton>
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
                isSelected={currentStaff.receiveOrderAlerts}
                onChange={() => void handleToggleOrderAlerts()}
                isDisabled={togglingAlerts}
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
              <Chip
                variant="caption"
                color={
                  notifications.connectionState === "connected"
                    ? "lime"
                    : "yellow"
                }
              >
                {notifications.connectionState === "connected"
                  ? "Connected"
                  : notifications.connectionState}
              </Chip>
              {notifications.unreadCount > 0 ? (
                <span className="text-body-2-regular text-text-secondary tabular-nums">
                  {notifications.unreadCount} unread
                </span>
              ) : null}
            </div>
          }
        />
      </SettingsGroup>

      <StaffTelegramSection />
    </div>
  )
}
