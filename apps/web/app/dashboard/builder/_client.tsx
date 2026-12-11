"use client"

import * as React from "react"
import { Button } from "@workspace/ui/components/ui/button"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { toast } from "@workspace/ui/components/ui/toast"
import { BotChatUiEditor } from "@/components/dashboard/bot-chat-ui-editor"
import { GrowthRulesPanel } from "@/components/dashboard/growth-rules-panel"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { hasStorePermission } from "@/lib/hangbong-types"

export default function TelegramChatShopBuilderPage() {
  const { activeStore } = useHangBong()
  return <TelegramChatShopBuilderInner key={activeStore.id} />
}

function TelegramChatShopBuilderInner() {
  const { activeStore, role, locale } = useHangBong()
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
          title="Telegram chat shop settings are restricted"
          description="Only authorized store roles can configure Telegram chat messages, reply keyboard buttons, and commands."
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
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-4 md:p-6">
      <BotChatUiEditor
        title={locale === "km" ? "ហាងជជែក Telegram" : "Telegram chat shop"}
        isKm={locale === "km"}
        botLinkAction={
          botUrl
            ? {
                copied: copiedBotLink,
                onCopy: handleCopyBotLink,
              }
            : undefined
        }
      />
      <GrowthRulesPanel />
    </div>
  )
}
