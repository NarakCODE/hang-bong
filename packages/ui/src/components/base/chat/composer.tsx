"use client"

import type { ReactNode } from "react"
import { RiArrowUpLine } from "@remixicon/react"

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
  sendLabel: string
  sendDisabled?: boolean
  isSending?: boolean
  onSend: () => void
  /** Grays out the text and tools; the notice and attachments stay usable. */
  isDisabled?: boolean
  className?: string
}

/**
 * HangBong addition. The inbox's message box: BoardUI's composer look (one
 * raised card, a round send button) with room for a notice, attachments and a
 * row of tools, which the free BoardUI composer does not have.
 */
export function Composer({
  children,
  notice,
  attachments,
  footerStart,
  footerEnd,
  sendLabel,
  sendDisabled = false,
  isSending = false,
  onSend,
  isDisabled = false,
  className,
}: ComposerProps) {
  return (
    <div
      data-slot="composer"
      className={cx(
        "w-full min-w-0 rounded-[20px]",
        notice && "bg-background-tertiary-default",
        className
      )}
    >
      {notice}
      <div
        data-slot="composer-card"
        className={cx(
          "flex w-full min-w-0 flex-col rounded-[20px] border border-border-button-default bg-background-primary-default shadow-xs has-[textarea:focus-visible]:ring-2 has-[textarea:focus-visible]:ring-border-focus-ring",
          isDisabled && "bg-background-secondary-default"
        )}
      >
        {attachments ? (
          <div className="border-b border-separator-border p-2.5">
            {attachments}
          </div>
        ) : null}
        <div className={cx("px-3.5 pt-2.5 pb-1", isDisabled && "opacity-55")}>
          {children}
        </div>
        <div className="flex w-full flex-wrap items-center justify-between gap-2 px-2 pt-0.5 pb-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-0.5">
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
              className="bg-button-primary flex size-8 cursor-pointer items-center justify-center rounded-full text-white transition-opacity duration-150 outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40"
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
    </div>
  )
}
