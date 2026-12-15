"use client"

import * as React from "react"

import {
  SettingsAiAutoReplySection,
  type SettingsAiAutoReplyActions,
} from "@/components/dashboard/settings-ai-auto-reply-section"
import { SettingsChannelsSection } from "@/components/dashboard/settings-channels-section"
import { SETTINGS_CONTROL_CLASS } from "@/components/dashboard/settings-group"
import {
  TELEGRAM_CHANNEL_ID_RE,
  useSettingsWorkspace,
} from "@/components/dashboard/settings-workspace-provider"

function SettingsChannelsContent() {
  const aiActionsRef = React.useRef<SettingsAiAutoReplyActions | null>(null)
  const {
    activeStore,
    locale,
    impersonation,
    canManageBot,
    canManageChannels,
    storeUnavailable,
    botHealthy,
    telegramChannelId,
    setTelegramChannelId,
    telegramChannelError,
    setTelegramChannelError,
    scheduleStoreSave,
    flushStoreSave,
    handleFieldKeyDown,
    settingsBusy,
    pendingAction,
    botConnecting,
    openConnectBotModal,
    runSettingsAction,
    aiAutoReplyConfig,
    updateStoreAiAutoReplyConfig,
  } = useSettingsWorkspace()

  if (storeUnavailable || !canManageChannels) return null

  return (
    <div id="settings-channels">
      <SettingsChannelsSection
        storeId={activeStore.id}
        activeStore={activeStore}
        locale={locale}
        impersonationSessionId={impersonation?.id}
        readOnly={!canManageChannels || Boolean(impersonation)}
        botHealthy={botHealthy}
        telegramChannelId={telegramChannelId}
        telegramChannelError={telegramChannelError}
        onTelegramChannelIdChange={(nextChannel) => {
          if (
            telegramChannelError &&
            (nextChannel.trim() === "" ||
              TELEGRAM_CHANNEL_ID_RE.test(nextChannel.trim()))
          ) {
            setTelegramChannelError(null)
          }
          setTelegramChannelId(nextChannel)
          scheduleStoreSave({ telegramChannelId: nextChannel })
        }}
        onTelegramChannelBlur={() => flushStoreSave()}
        onTelegramChannelKeyDown={handleFieldKeyDown}
        settingsBusy={settingsBusy}
        pendingAction={pendingAction}
        botConnecting={botConnecting}
        onOpenBotConnect={openConnectBotModal}
        onReconnectBot={() =>
          void runSettingsAction("reconnect", {
            botConnected: true,
            webhookHealthy: true,
          })
        }
        onDisconnectBot={() =>
          void runSettingsAction("disconnect", {
            botConnected: false,
            webhookHealthy: false,
          })
        }
        fieldClass={SETTINGS_CONTROL_CLASS}
        aiAutoReplyConfig={aiAutoReplyConfig}
        canManageAutomation={canManageBot}
        onBeforeCloseAutomation={() => aiActionsRef.current?.save()}
        automationSection={
          <SettingsAiAutoReplySection
            key={activeStore.id}
            embedded
            actionsRef={aiActionsRef}
            config={aiAutoReplyConfig}
            locale={locale}
            readOnly={!canManageBot || Boolean(impersonation)}
            onSave={updateStoreAiAutoReplyConfig}
          />
        }
      />
    </div>
  )
}

export default function SettingsChannelsPage() {
  return (
    <React.Suspense fallback={null}>
      <SettingsChannelsContent />
    </React.Suspense>
  )
}
