"use client"

import * as React from "react"
import { Button } from "@workspace/ui/components/ui/button"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { toast } from "@workspace/ui/components/ui/toast"
import { BotChatUiEditor } from "@/components/dashboard/bot-chat-ui-editor"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { hasStorePermission } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon, Copy01Icon } from "@hugeicons/core-free-icons";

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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1
          className={cn(
            "text-title-mini-medium text-text-primary",
            locale === "km" && "leading-relaxed"
          )}
        >
          {locale === "km" ? "ហាងជជែក Telegram" : "Telegram chat shop"}
        </h1>
        {botUrl ? (
          <Button
            type="button"
            mode="secondary"
            size="small"
            iconStart={
              copiedBotLink ? (
                <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" />
              ) : (
                <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} aria-hidden="true" />
              )
            }
            onClick={handleCopyBotLink}
          >
            {copiedBotLink ? "Copied bot link" : `Copy ${botUrl}`}
          </Button>
        ) : null}
      </div>

      <BotChatUiEditor />
    </div>
  )
}
