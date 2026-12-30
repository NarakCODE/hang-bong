"use client"

import * as React from "react"
import dynamic from "next/dynamic"

import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { toast } from "@/lib/toast"
import { ConnectTelegramBotDialog } from "@/components/dashboard/connect-telegram-bot-dialog"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { CanvasStudioSkeleton } from "@/components/ui/page-skeleton"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { ButtonNextLink } from "@/components/ui/links"

const BotCanvasStudio = dynamic(
  () =>
    import("@/components/dashboard/bot-canvas-studio").then(
      (mod) => mod.BotCanvasStudio
    ),
  {
    ssr: false,
    loading: () => (
      <CanvasStudioSkeleton variant="builder" label="Loading bot builder" />
    ),
  }
)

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
    toast.success(`Copied https://${botUrl}`)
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
          figure="no-files"
          size="page"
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
          actions={
            <ButtonNextLink size="small" href="/dashboard/orders">
              Back to orders
            </ButtonNextLink>
          }
        />
      </div>
    )
  }

  return (
    <>
      <h1 className="sr-only">
        {locale === "km"
          ? "កម្មវិធីរចនាឆាតបូត Telegram"
          : "Telegram chat bot builder"}
      </h1>
      <div className="flex h-[calc(100dvh-3.25rem-4rem)] min-h-80 shrink-0 flex-col overflow-hidden md:h-[calc(100dvh-3.25rem)]">
        <BotCanvasStudio
          isKm={locale === "km"}
          onConnectBot={
            canManageBot ? () => setConnectBotOpen(true) : undefined
          }
          botLinkAction={
            botUrl
              ? {
                  copied: copiedBotLink,
                  onCopy: handleCopyBotLink,
                }
              : undefined
          }
        />
      </div>

      <ConnectTelegramBotDialog
        open={connectBotOpen}
        onOpenChange={setConnectBotOpen}
        isKm={locale === "km"}
      />
    </>
  )
}
