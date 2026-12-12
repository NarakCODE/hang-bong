"use client"

import * as React from "react"
import { Button } from "@workspace/ui/components/ui/button"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { toast } from "@workspace/ui/components/ui/toast"
import { BotChatUiEditor } from "@/components/dashboard/bot-chat-ui-editor"
import { ConnectTelegramBotDialog } from "@/components/dashboard/connect-telegram-bot-dialog"
import { GrowthRulesPanel } from "@/components/dashboard/growth-rules-panel"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"

export default function TelegramChatShopBuilderPage() {
  const { activeStore } = useHangBong()
  return <TelegramChatShopBuilderInner key={activeStore.id} />
}

function TelegramChatShopBuilderInner() {
  const impersonation = useImpersonationSession()
  const { activeStore, role, locale } = useHangBong()
  const [connectBotOpen, setConnectBotOpen] = React.useState(false)
  const [copiedBotLink, setCopiedBotLink] = React.useState(false)
  const copyTimerRef = React.useRef<number | null>(null)

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const canEditBuilder = hasStorePermission(role, "builder:edit")
  const canManageBot =
    !impersonation && hasStorePermission(role, "settings:bot")
  const botHandle = activeStore.botUsername.replace(/^@/, "").trim()
  const botUrl = botHandle ? `t.me/${botHandle}` : ""

  const handleCopyBotLink = () => {
    if (!botUrl) return
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(`https://${botUrl}`)
    }
    setCopiedBotLink(true)
    toast.success({ heading: `Copied https://${botUrl}` })
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
    }
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null
      setCopiedBotLink(false)
    }, 1800)
  }

  if (!canEditBuilder) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          size="page"
          icon="lock"
          title={
            locale === "km"
              ? "ការកំណត់ឆាតបូតត្រូវបានដាក់កម្រិត"
              : "Chat bot settings are restricted"
          }
          description={
            locale === "km"
              ? "សុំឱ្យម្ចាស់ហាង ឬអ្នកគ្រប់គ្រងផ្តល់សិទ្ធិកែសម្រួលសារ ប៊ូតុង និងពាក្យបញ្ជាឆាតបូត Telegram។"
              : "Ask a store owner or manager for builder access to edit your Telegram chat bot messages, keyboard buttons, and commands."
          }
          action={
            <Button mode="primary" href="/dashboard/orders">
              Back to orders
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 p-4 md:p-6">
        <BotChatUiEditor
          title={locale === "km" ? "ឆាតបូត" : "Chat bot"}
          isKm={locale === "km"}
          onConnectBot={canManageBot ? () => setConnectBotOpen(true) : undefined}
          botLinkAction={
            botUrl
              ? {
                  copied: copiedBotLink,
                  onCopy: handleCopyBotLink,
                }
              : undefined
          }
        />
        <GrowthRulesPanel isKm={locale === "km"} />
      </div>

      <ConnectTelegramBotDialog
        open={connectBotOpen}
        onOpenChange={setConnectBotOpen}
        isKm={locale === "km"}
      />
    </>
  )
}
