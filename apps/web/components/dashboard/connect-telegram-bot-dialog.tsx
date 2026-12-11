"use client"

import * as React from "react"
import { ExternalLinkIcon } from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import { Dialog } from "@workspace/ui/components/ui/dialog"
import { Input } from "@workspace/ui/components/ui/input"
import { Spinner } from "@workspace/ui/components/ui/spinner"
import { toast } from "@workspace/ui/components/ui/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"

export const BOTFATHER_DEEPLINK = "https://t.me/BotFather"

const BOT_TOKEN_RE = /^\d{5,15}:[A-Za-z0-9_-]{18,}$/

export function isValidBotToken(token: string): boolean {
  return BOT_TOKEN_RE.test(token.trim())
}

export function validateTelegramBotToken(
  rawToken: string,
  isKm = false
): string | null {
  const trimmed = rawToken.trim()
  if (!trimmed) {
    return isKm
      ? "សូមដាក់ Bot token ពី @BotFather។"
      : "Paste the bot token from @BotFather."
  }
  if (!isValidBotToken(trimmed)) {
    return isKm
      ? "សូមបញ្ចូល token @BotFather ត្រឹមត្រូវ (លេខ សញ្ញា : និងតួអក្សរយ៉ាងតិច 18 ខ្ទង់)។"
      : "Enter a valid @BotFather token (bot ID, a colon, and at least 18 characters)."
  }
  return null
}

export interface ConnectTelegramBotDialogViewProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  storeName?: string
  isKm?: boolean
  botToken: string
  onBotTokenChange: (nextToken: string) => void
  showToken: boolean
  onToggleShowToken: () => void
  errorMessage: string | null
  submitting: boolean
  statusAnnouncement: string
  disablePortal?: boolean
  tokenInputRef?: React.RefObject<HTMLInputElement | null>
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void
}

/** Accessible modal dialog form for linking a @BotFather token to a store. */
export function ConnectTelegramBotDialogView({
  open,
  onOpenChange,
  storeName,
  isKm = false,
  botToken,
  onBotTokenChange,
  showToken,
  onToggleShowToken,
  errorMessage,
  submitting,
  statusAnnouncement,
  disablePortal = false,
  tokenInputRef,
  onSubmit,
}: ConnectTelegramBotDialogViewProps) {
  const formId = React.useId()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content
        variant="structured"
        size="md"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
        disablePortal={disablePortal}
        onOpenAutoFocus={(event) => {
          if (tokenInputRef?.current) {
            event.preventDefault()
            tokenInputRef.current.focus()
          }
        }}
        onEscapeKeyDown={(event) => {
          if (submitting) event.preventDefault()
        }}
        onInteractOutside={(event) => {
          if (submitting) event.preventDefault()
        }}
      >
        <Dialog.Header divider className="flex-row items-start justify-between">
          <div className="flex flex-col gap-1">
            <Dialog.Title>
              <span className={isKm ? "leading-relaxed" : undefined}>
                {isKm ? "ភ្ជាប់បូត Telegram" : "Connect Telegram bot"}
              </span>
            </Dialog.Title>
            <Dialog.Description>
              <span className={isKm ? "leading-relaxed" : undefined}>
                {isKm
                  ? storeName
                    ? `ដាក់ HTTP API token ពី @BotFather ដើម្បីភ្ជាប់បូត និង webhook សម្រាប់ ${storeName}។`
                    : "ដាក់ HTTP API token ពី @BotFather ដើម្បីភ្ជាប់បូត និង webhook សម្រាប់ហាងនេះ។"
                  : storeName
                    ? `Paste the HTTP API token from @BotFather to register the bot and webhook for ${storeName}.`
                    : "Paste the HTTP API token from @BotFather to register the bot and webhook for this store."}
              </span>
            </Dialog.Description>
          </div>
          <Dialog.CloseButton
            aria-label={isKm ? "បិទប្រអប់ភ្ជាប់បូត" : "Close connect bot dialog"}
            aria-disabled={submitting || undefined}
          />
        </Dialog.Header>

        <form id={formId} noValidate onSubmit={onSubmit}>
          <Dialog.Body className="flex flex-col gap-3">
            <Input
              ref={tokenInputRef}
              name="botToken"
              label={isKm ? "ថូខឹន BotFather" : "BotFather token"}
              endLabel={
                <a
                  href={BOTFATHER_DEEPLINK}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-6 items-center gap-1 rounded-sm px-1 text-body-mini-regular text-text-secondary underline-offset-4 transition-colors duration-150 ease-out hover:text-text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
                >
                  <span>@BotFather</span>
                  <ExternalLinkIcon aria-hidden="true" className="size-3 shrink-0" />
                  <span className="sr-only">
                    {isKm ? " (បើកក្នុងផ្ទាំងថ្មី)" : " (opens in a new tab)"}
                  </span>
                </a>
              }
              type={showToken ? "text" : "password"}
              autoComplete="off"
              iconStart="key"
              iconEnd={showToken ? "eye-slash" : "eye"}
              endIconLabel={
                showToken
                  ? isKm
                    ? "លាក់ថូខឹនបូត"
                    : "Hide bot token"
                  : isKm
                    ? "បង្ហាញថូខឹនបូត"
                    : "Show bot token"
              }
              onEndIconClick={onToggleShowToken}
              placeholder="123456789:AAH..."
              hint={
                isKm
                  ? "បើក @BotFather ក្នុង Telegram ផ្ញើ /newbot ឬ /mybots រួចចម្លង HTTP API token មកដាក់ទីនេះ។"
                  : "Open @BotFather in Telegram, send /newbot or /mybots, and paste the HTTP API token."
              }
              reserveFeedbackSpace
              value={botToken}
              onChange={(event) => onBotTokenChange(event.target.value)}
              error={Boolean(errorMessage)}
              errorMessage={errorMessage ?? undefined}
            />
            <div role="status" className="sr-only">
              {statusAnnouncement}
            </div>
          </Dialog.Body>
        </form>

        <Dialog.Footer divider>
          <Button
            mode="ghost"
            type="button"
            aria-disabled={submitting || undefined}
            onClick={() => onOpenChange(false)}
          >
            {isKm ? "បោះបង់" : "Cancel"}
          </Button>
          <Button
            mode="primary"
            type="submit"
            form={formId}
            aria-disabled={submitting || undefined}
            aria-busy={submitting || undefined}
            iconStart={
              submitting ? (
                <Spinner speed="fast" className="size-3.5" />
              ) : (
                "check"
              )
            }
          >
            {submitting
              ? isKm
                ? "កំពុងភ្ជាប់..."
                : "Connecting…"
              : isKm
                ? "ភ្ជាប់បូត"
                : "Connect bot"}
          </Button>
        </Dialog.Footer>
      </Dialog.Content>
    </Dialog>
  )
}

export interface ConnectTelegramBotDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConnected?: (botUsername: string | null) => void
  isKm?: boolean
}

/** Shared modal workflow allowing store owners to connect a Telegram bot from any view. */
export function ConnectTelegramBotDialog(props: ConnectTelegramBotDialogProps) {
  const { activeStore } = useHangBong()
  return (
    <ConnectTelegramBotDialogInner key={activeStore.id || "no-store"} {...props} />
  )
}

function ConnectTelegramBotDialogInner({
  open,
  onOpenChange,
  onConnected,
  isKm,
}: ConnectTelegramBotDialogProps) {
  const { activeStore, locale, connectStoreBotToken, isActionPending } =
    useHangBong()
  const resolvedIsKm = isKm ?? locale === "km"

  const [botToken, setBotToken] = React.useState("")
  const [showToken, setShowToken] = React.useState(false)
  const [botError, setBotError] = React.useState<string | null>(null)
  const [submitting, setSubmitting] = React.useState(false)
  const [statusAnnouncement, setStatusAnnouncement] = React.useState("")
  const submittingRef = React.useRef(false)
  const tokenInputRef = React.useRef<HTMLInputElement | null>(null)

  const busy = submitting || isActionPending("store:bot-connect")

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen && (submittingRef.current || busy)) return
      onOpenChange(nextOpen)
      if (!nextOpen) {
        setBotError(null)
        setShowToken(false)
        setStatusAnnouncement("")
      }
    },
    [busy, onOpenChange]
  )

  const focusTokenInput = () => {
    window.requestAnimationFrame(() => {
      tokenInputRef.current?.focus()
    })
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submittingRef.current || busy) return

    if (!activeStore.id) {
      setBotError(
        resolvedIsKm
          ? "សូមជ្រើសរើសហាងជាមុនសិន មុនពេលភ្ជាប់បូត។"
          : "Select an active store before connecting a bot."
      )
      focusTokenInput()
      return
    }

    const trimmed = botToken.trim()
    const validationError = validateTelegramBotToken(trimmed, resolvedIsKm)
    if (validationError) {
      setBotError(validationError)
      setStatusAnnouncement("")
      focusTokenInput()
      return
    }

    setBotError(null)
    setStatusAnnouncement(
      resolvedIsKm ? "កំពុងភ្ជាប់បូត Telegram..." : "Connecting Telegram bot…"
    )
    submittingRef.current = true
    setSubmitting(true)
    try {
      const result = await connectStoreBotToken(trimmed)
      if (!result.ok) {
        setBotError(result.message)
        setStatusAnnouncement("")
        toast.error({
          heading: resolvedIsKm
            ? "មិនអាចភ្ជាប់បូត Telegram បានទេ"
            : "Could not connect Telegram bot",
          description: result.message,
        })
        focusTokenInput()
        return
      }

      setBotToken("")
      setShowToken(false)
      setBotError(null)
      setStatusAnnouncement("")
      onOpenChange(false)

      const handle = result.botUsername
        ? `@${result.botUsername.replace(/^@/, "")}`
        : null
      toast.success({
        heading: handle
          ? resolvedIsKm
            ? `បានភ្ជាប់ ${handle}`
            : `Connected ${handle}`
          : resolvedIsKm
            ? "បានភ្ជាប់បូត Telegram"
            : "Telegram bot connected",
        description: resolvedIsKm
          ? "Webhook និងប៊ូតុងម៉ឺនុយ Mini App ត្រូវបានកំណត់រួចរាល់។"
          : "Webhook registered and Mini App menu button configured.",
      })
      onConnected?.(result.botUsername)
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  return (
    <ConnectTelegramBotDialogView
      open={open}
      onOpenChange={handleOpenChange}
      storeName={activeStore.name || undefined}
      isKm={resolvedIsKm}
      botToken={botToken}
      onBotTokenChange={(nextToken) => {
        setBotToken(nextToken)
        if (botError) setBotError(null)
      }}
      showToken={showToken}
      onToggleShowToken={() => setShowToken((prev) => !prev)}
      errorMessage={botError}
      submitting={busy}
      statusAnnouncement={statusAnnouncement}
      tokenInputRef={tokenInputRef}
      onSubmit={(event) => void handleSubmit(event)}
    />
  )
}
