"use client"

import { useState } from "react"
import { ArrowUpRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import {
  Bubble,
  BubbleContent,
  BubbleGroup,
} from "@workspace/ui/components/ui/bubble"
import { Button } from "@workspace/ui/components/ui/button"
import { Card, CardContent } from "@workspace/ui/components/ui/card"
import { cn } from "@workspace/ui/lib/utils"

export interface QuickReplyBubbleOption {
  id: string
  label: string
  href?: string
}

/**
 * ReUI `c-bubble-6` interactive quick-reply bubble group.
 * Renders tinted outbound bubbles as real buttons or external anchor links.
 */
export function QuickReplyBubbleGroup({
  options,
  onSelect,
  className,
}: {
  options: readonly QuickReplyBubbleOption[]
  onSelect?: (option: QuickReplyBubbleOption) => void
  className?: string
}) {
  if (options.length === 0) return null

  return (
    <BubbleGroup className={cn("items-end", className)}>
      {options.map((option) =>
        option.href ? (
          <Bubble key={option.id} variant="tinted" align="end">
            <BubbleContent asChild>
              <a href={option.href} target="_blank" rel="noreferrer">
                <span>{option.label}</span>
                <HugeiconsIcon
                  icon={ArrowUpRight01Icon}
                  strokeWidth={2}
                  aria-hidden="true"
                  className="ms-1 inline size-3.5 align-text-bottom rtl:-scale-x-100"
                />
              </a>
            </BubbleContent>
          </Bubble>
        ) : (
          <Bubble key={option.id} variant="tinted" align="end">
            <BubbleContent asChild>
              <button
                type="button"
                onClick={() => onSelect?.(option)}
              >
                {option.label}
              </button>
            </BubbleContent>
          </Bubble>
        )
      )}
    </BubbleGroup>
  )
}

const DEMO_OPTIONS: {
  id: string
  label: string
  reply?: string
  href?: string
}[] = [
  {
    id: "retry",
    label: "Retry both invoices now",
    reply: "Queued again. INV-4417 and INV-4419 go out on the next run.",
  },
  {
    id: "hold",
    label: "Hold them until I check the addresses",
    reply: "Held. Neither invoice sends until you confirm the addresses.",
  },
  { id: "log", label: "Open the failed invoice log", href: "#" },
]

/** ReUI `c-bubble-6` reference pattern fitted to NarakUI tokens. */
export function Pattern() {
  const [picked, setPicked] = useState<string | null>(null)
  const chosen = DEMO_OPTIONS.find((option) => option.id === picked)

  return (
    <Card className="w-full max-w-sm border border-border-gray shadow-none">
      <CardContent className="flex flex-col gap-4">
        <Bubble variant="muted">
          <BubbleContent>
            Two invoices failed to send last night. What do you want to do?
          </BubbleContent>
        </Bubble>
        {chosen ? (
          <>
            <Bubble align="end">
              <BubbleContent>{chosen.label}</BubbleContent>
            </Bubble>
            <Bubble variant="outline" className="max-w-full">
              <BubbleContent>
                {chosen.reply}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button mode="primary" size="small">
                    Check addresses
                  </Button>
                  <Button mode="secondary" size="small">
                    Notify the owner
                  </Button>
                </div>
              </BubbleContent>
            </Bubble>
          </>
        ) : (
          <QuickReplyBubbleGroup
            options={DEMO_OPTIONS}
            onSelect={(option) => setPicked(option.id)}
          />
        )}
      </CardContent>
    </Card>
  )
}
