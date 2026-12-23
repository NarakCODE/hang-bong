"use client"

import * as React from "react"
import {
  RiCheckLine,
  RiExternalLinkLine,
  RiFileCopyLine,
} from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { cx } from "@workspace/ui/utils/cx"
import { PasswordField } from "@/components/auth/password-field"
import { ButtonNextLink } from "@/components/ui/links"
import { toast } from "@/lib/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { generateQrMatrix } from "@/lib/qr-svg"

export const BOTFATHER_DEEPLINK = "https://t.me/BotFather"

function buildQrSvgPath(size: number, modules: readonly boolean[]): string {
  let path = ""
  for (let idx = 0; idx < modules.length; idx += 1) {
    if (!modules[idx]) continue
    const x = idx % size
    const y = Math.floor(idx / size)
    path += `M${x} ${y}h1v1h-1z`
  }
  return path
}

const BOTFATHER_QR_MATRIX = generateQrMatrix(BOTFATHER_DEEPLINK)
const BOTFATHER_QR_PATH = buildQrSvgPath(
  BOTFATHER_QR_MATRIX.size,
  BOTFATHER_QR_MATRIX.modules
)

export interface BotFatherDeeplinkPanelProps {
  isKm?: boolean
  variant?: "surface" | "embedded"
  showCommandHint?: boolean
  className?: string
}

export function BotFatherDeeplinkPanel({
  isKm = false,
  variant = "surface",
  showCommandHint = true,
  className,
}: BotFatherDeeplinkPanelProps) {
  const [copied, setCopied] = React.useState(false)
  const copyTimerRef = React.useRef<number | null>(null)

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const handleCopyLink = () => {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      toast.error(isKm ? "មិនអាចចម្លងតំណបានទេ" : "Could not copy link")
      return
    }
    void navigator.clipboard.writeText(BOTFATHER_DEEPLINK).then(
      () => {
        setCopied(true)
        if (copyTimerRef.current !== null) {
          window.clearTimeout(copyTimerRef.current)
        }
        copyTimerRef.current = window.setTimeout(() => {
          setCopied(false)
          copyTimerRef.current = null
        }, 2000)
        toast.success(isKm ? "បានចម្លងតំណ @BotFather" : "BotFather link copied")
      },
      () => {
        toast.error(isKm ? "មិនអាចចម្លងតំណបានទេ" : "Could not copy link")
      }
    )
  }

  return (
    <div
      className={cx(
        "flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4",
        variant === "surface" &&
          "rounded-lg bg-background-secondary-default p-3.5",
        className
      )}
    >
      {/* Keep QR dark-on-light in both light and .dark themes for phone camera scanning */}
      <div className="flex size-28 shrink-0 items-center justify-center self-start rounded-lg bg-white p-2 text-black ring-1 ring-border-button-default ring-inset sm:self-center">
        <svg
          viewBox={`-2 -2 ${BOTFATHER_QR_MATRIX.size + 4} ${BOTFATHER_QR_MATRIX.size + 4}`}
          role="img"
          aria-label={
            isKm
              ? "កូដ QR សម្រាប់បើក @BotFather ក្នុង Telegram"
              : "QR code to open @BotFather in Telegram"
          }
          shapeRendering="crispEdges"
          className="size-full"
        >
          <path d={BOTFATHER_QR_PATH} fill="currentColor" />
        </svg>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <span
            className={cx(
              "text-body-medium text-text-primary",
              isKm && "leading-relaxed"
            )}
          >
            {isKm ? "ស្កេន ឬបើក @BotFather" : "Scan or open @BotFather"}
          </span>
          <p
            className={cx(
              "text-body-2-regular text-text-secondary",
              isKm && "leading-relaxed"
            )}
          >
            {showCommandHint
              ? isKm
                ? "ស្កេនដោយទូរស័ព្ទ ឬបើកតំណ Telegram រួចផ្ញើ /newbot ឬ /mybots។"
                : "Scan with your phone or open in Telegram, then send /newbot or /mybots."
              : isKm
                ? "ស្កេនដោយទូរស័ព្ទ ឬបើកតំណ Telegram ខាងក្រោម។"
                : "Scan with your phone or open the Telegram link below."}
          </p>
        </div>

        <a
          href={BOTFATHER_DEEPLINK}
          target="_blank"
          rel="noopener noreferrer"
          className="w-fit max-w-full font-mono text-body-2-medium break-all text-accent-600 underline-offset-4 transition-colors duration-150 ease-out hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus-ring motion-reduce:transition-none"
        >
          {BOTFATHER_DEEPLINK}
          <span className="sr-only">
            {isKm ? " (បើកក្នុងផ្ទាំងថ្មី)" : " (opens in a new tab)"}
          </span>
        </a>

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <ButtonNextLink
            variant="secondary"
            size="small"
            href={BOTFATHER_DEEPLINK}
            target="_blank"
            rel="noopener noreferrer"
          >
            {isKm ? "បើក Telegram" : "Open Telegram"}
            <span className="sr-only">
              {isKm ? " (បើកក្នុងផ្ទាំងថ្មី)" : " (opens in a new tab)"}
            </span>
          </ButtonNextLink>
          <Button
            variant="secondary"
            size="small"
            leadingIcon={copied ? RiCheckLine : RiFileCopyLine}
            type="button"
            onClick={handleCopyLink}
          >
            {copied
              ? isKm
                ? "បានចម្លង"
                : "Copied"
              : isKm
                ? "ចម្លងតំណ"
                : "Copy link"}
          </Button>
        </div>
      </div>
    </div>
  )
}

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
  onCancel: () => void
  storeName?: string
  isKm?: boolean
  botToken: string
  onBotTokenChange: (nextToken: string) => void
  errorMessage: string | null
  submitting: boolean
  statusAnnouncement: string
  tokenInputRef?: React.RefObject<HTMLInputElement | null>
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void
}

/** Header, form and actions of the dialog that links a @BotFather token to a store. */
export function ConnectTelegramBotDialogView({
  onCancel,
  storeName,
  isKm = false,
  botToken,
  onBotTokenChange,
  errorMessage,
  submitting,
  statusAnnouncement,
  tokenInputRef,
  onSubmit,
}: ConnectTelegramBotDialogViewProps) {
  const formId = React.useId()

  return (
    <>
      <ModalHeader
        title={
          <span className={isKm ? "leading-relaxed" : undefined}>
            {isKm ? "ភ្ជាប់បូត Telegram" : "Connect Telegram bot"}
          </span>
        }
        description={
          <span className={isKm ? "leading-relaxed" : undefined}>
            {isKm
              ? storeName
                ? `ដាក់ HTTP API token ពី @BotFather ដើម្បីភ្ជាប់បូត និង webhook សម្រាប់ ${storeName}។`
                : "ដាក់ HTTP API token ពី @BotFather ដើម្បីភ្ជាប់បូត និង webhook សម្រាប់ហាងនេះ។"
              : storeName
                ? `Paste the HTTP API token from @BotFather to register the bot and webhook for ${storeName}.`
                : "Paste the HTTP API token from @BotFather to register the bot and webhook for this store."}
          </span>
        }
        closeLabel={isKm ? "បិទប្រអប់ភ្ជាប់បូត" : "Close connect bot dialog"}
      />
      <form
        id={formId}
        noValidate
        onSubmit={onSubmit}
        className="flex min-h-0 flex-1 flex-col gap-2"
      >
        <ModalBody className="flex flex-col gap-4">
          <BotFatherDeeplinkPanel isKm={isKm} />
          <PasswordField
            ref={tokenInputRef}
            name="botToken"
            label={isKm ? "ថូខឹន BotFather" : "BotFather token"}
            showLabel={isKm ? "បង្ហាញថូខឹនបូត" : "Show bot token"}
            hideLabel={isKm ? "លាក់ថូខឹនបូត" : "Hide bot token"}
            autoComplete="off"
            placeholder="123456789:AAH..."
            hint={
              isKm
                ? "ដាក់ HTTP API token ដែលទទួលបានពី @BotFather។"
                : "Paste the HTTP API token returned by @BotFather."
            }
            value={botToken}
            errorMessage={errorMessage ?? undefined}
            onChange={(value) => onBotTokenChange(value)}
            isInvalid={Boolean(errorMessage)}
            autoFocus
          />
          <div role="status" className="sr-only">
            {statusAnnouncement}
          </div>
        </ModalBody>
      </form>
      <ModalFooter>
        <Button
          variant="secondary"
          size="small"
          type="button"
          aria-disabled={submitting || undefined}
          onClick={onCancel}
        >
          {isKm ? "បោះបង់" : "Cancel"}
        </Button>
        <LoadingButton
          size="small"
          type="submit"
          form={formId}
          isLoading={submitting}
        >
          {isKm ? "ភ្ជាប់បូត" : "Connect bot"}
        </LoadingButton>
      </ModalFooter>
    </>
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
    <ConnectTelegramBotDialogInner
      key={activeStore.id || "no-store"}
      {...props}
    />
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
        toast.error(
          resolvedIsKm
            ? "មិនអាចភ្ជាប់បូត Telegram បានទេ"
            : "Could not connect Telegram bot",
          {
            description: result.message,
          }
        )
        focusTokenInput()
        return
      }

      setBotToken("")
      setBotError(null)
      setStatusAnnouncement("")
      onOpenChange(false)

      const handle = result.botUsername
        ? `@${result.botUsername.replace(/^@/, "")}`
        : null
      toast.success(
        handle
          ? resolvedIsKm
            ? `បានភ្ជាប់ ${handle}`
            : `Connected ${handle}`
          : resolvedIsKm
            ? "បានភ្ជាប់បូត Telegram"
            : "Telegram bot connected",
        {
          description: resolvedIsKm
            ? "Webhook និងប៊ូតុងម៉ឺនុយ Mini App ត្រូវបានកំណត់រួចរាល់។"
            : "Webhook registered and Mini App menu button configured.",
        }
      )
      onConnected?.(result.botUsername)
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  return (
    <Modal isOpen={open} onOpenChange={handleOpenChange}>
      <ConnectTelegramBotDialogView
        onCancel={() => handleOpenChange(false)}
        storeName={activeStore.name || undefined}
        isKm={resolvedIsKm}
        botToken={botToken}
        onBotTokenChange={(nextToken) => {
          setBotToken(nextToken)
          if (botError) setBotError(null)
        }}
        errorMessage={botError}
        submitting={busy}
        statusAnnouncement={statusAnnouncement}
        tokenInputRef={tokenInputRef}
        onSubmit={(event) => void handleSubmit(event)}
      />
    </Modal>
  )
}
