"use client"

import type { ReactNode } from "react"
import { RiArrowUpLine } from "@remixicon/react"

import { ComposerLoader } from "@workspace/ui/components/base/chat/composer-loader"
import { SpinnerGlyph } from "@workspace/ui/components/base/spinner/spinner"
import { cx } from "@workspace/ui/utils/cx"

export interface ComposerProps {
  /** The text field. */
  children: ReactNode
  /** A notice joined to the top of the card, such as "Bot paused". */
  notice?: ReactNode
  /** Quoted message and files waiting to be sent, above the text. */
  attachments?: ReactNode
  /** Tools at the start of the footer. */
  footerStart?: ReactNode
  /** Tools beside the send button. */
  footerEnd?: ReactNode
  /** Honest status item at the start of the bar beneath the pill. */
  statusStart?: ReactNode
  /** Honest status item at the end of the bar beneath the pill. */
  statusEnd?: ReactNode
  /** Lights the orbiting ComposerLoader rim while drafting an AI reply. */
  isLoading?: boolean
  sendLabel: string
  sendDisabled?: boolean
  isSending?: boolean
  onSend: () => void
  /** Grays out the text and tools; the notice and attachments stay usable. */
  isDisabled?: boolean
  className?: string
}

/**
 * HangBong addition modeled after BoardUI Chat Starter's AgentComposer:
 * a raised pill card on the gray chat surface, 36px circular controls,
 * orbiting ComposerLoader while drafting, and a thin status row underneath.
 */
export function Composer({
  children,
  notice,
  attachments,
  footerStart,
  footerEnd,
  statusStart,
  statusEnd,
  isLoading = false,
  sendLabel,
  sendDisabled = false,
  isSending = false,
  onSend,
  isDisabled = false,
  className,
}: ComposerProps) {
  const hasNotice = Boolean(notice)
  const hasAttachments = Boolean(attachments)
  const hasStatus = Boolean(statusStart || statusEnd)
  const loaderRadius = hasNotice || hasAttachments ? 24 : 26

  return (
    <div
      data-slot="composer"
      className={cx("flex w-full min-w-0 flex-col gap-2", className)}
    >
      <div
        className={cx(
          "w-full min-w-0 rounded-3xl",
          hasNotice && "bg-background-tertiary-default"
        )}
      >
        {notice}
        <ComposerLoader active={isLoading} radius={loaderRadius}>
          <div
            data-slot="composer-card"
            className={cx(
              "flex w-full min-w-0 flex-col rounded-3xl transition-[box-shadow,background-color] duration-150 ease-[var(--ease-out)] has-[textarea:focus-visible]:ring-2 has-[textarea:focus-visible]:ring-border-focus-ring motion-reduce:transition-none",
              isLoading
                ? "bg-transparent shadow-none"
                : isDisabled
                  ? "bg-background-tertiary-default shadow-xs ring-1 ring-inset ring-border-button-default/40"
                  : "bg-background-primary-default shadow-card ring-1 ring-inset ring-border-button-default/50"
            )}
          >
            {attachments ? (
              <div className="border-b border-separator-border p-2.5">
                {attachments}
              </div>
            ) : null}
            <div
              className={cx("px-4 pt-3 pb-1", isDisabled && "opacity-55")}
            >
              {children}
            </div>
            <div className="flex w-full flex-wrap items-center justify-between gap-2 px-2 pt-0.5 pb-2">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
                {footerStart}
              </div>
              <div className="ms-auto flex shrink-0 items-center gap-1.5">
                {footerEnd}
                <button
                  type="button"
                  aria-label={sendLabel}
                  aria-busy={isSending || undefined}
                  disabled={sendDisabled || isDisabled || isSending}
                  onClick={onSend}
                  className="bg-button-primary flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-white transition-[transform,opacity,background-color] duration-150 ease-[var(--ease-out)] outline-none active:scale-95 focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-button-primary-hover motion-reduce:transition-none"
                >
                  {isSending ? (
                    <SpinnerGlyph size="sm" />
                  ) : (
                    <RiArrowUpLine aria-hidden="true" className="size-5" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </ComposerLoader>
      </div>

      {hasStatus ? (
        <div className="flex min-h-6 w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 px-2 text-body-2-medium text-text-secondary">
          <div className="flex min-w-0 items-center gap-1.5">{statusStart}</div>
          <div className="ms-auto flex shrink-0 items-center gap-1.5 tabular-nums">
            {statusEnd}
          </div>
        </div>
      ) : null}
    </div>
  )
}

