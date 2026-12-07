"use client"

import { useState, type ReactNode } from "react"
import {
  Bubble,
  BubbleContent,
  BubbleReactions,
} from "@workspace/ui/components/ui/bubble"
import { Button } from "@workspace/ui/components/ui/button"
import { Card, CardContent } from "@workspace/ui/components/ui/card"
import { HugeiconsIcon } from "@hugeicons/react";
import { EyeIcon, Notification02Icon, ThumbsUpIcon } from "@hugeicons/core-free-icons";

/**
 * ReUI `c-bubble-4`: a static reaction row, a pressable reaction with a count,
 * and a top-anchored row. Fitted to the existing Bubble, Button, and Card.
 */
export function ReactionButton({
  pressed,
  count,
  label,
  onClick,
  children,
}: {
  pressed: boolean
  count: number
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Button
      mode="ghost"
      size="micro"
      className="rounded-[inherit]"
      aria-pressed={pressed}
      aria-label={label}
      onClick={onClick}
    >
      {children}
      <span className="tabular-nums group-aria-pressed/button:text-blue-emphasis">
        {count}
      </span>
    </Button>
  )
}

export function Pattern() {
  const [reacted, setReacted] = useState(false)
  const cheers = reacted ? 4 : 3

  return (
    <Card className="w-full max-w-sm border border-border-gray shadow-none">
      <CardContent className="gap-8">
        <Bubble variant="secondary">
          <BubbleContent>The new empty state shipped behind the flag.</BubbleContent>
          <BubbleReactions
            role="img"
            aria-label="Reactions: heart, thumbs up, and 2 more"
          >
            <HugeiconsIcon icon={Notification02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
            <HugeiconsIcon icon={ThumbsUpIcon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
            <span>+2</span>
          </BubbleReactions>
        </Bubble>
        <Bubble variant="tinted" align="end">
          <BubbleContent>Rolling it out to the beta workspaces now.</BubbleContent>
          <BubbleReactions align="start">
            <ReactionButton
              pressed={reacted}
              count={cheers}
              label={`Love, ${cheers}`}
              onClick={() => setReacted((value) => !value)}
            >
              <HugeiconsIcon icon={Notification02Icon} strokeWidth={2} aria-hidden="true" className={reacted ? "fill-current" : undefined} />
            </ReactionButton>
          </BubbleReactions>
        </Bubble>
        <Bubble variant="muted">
          <BubbleContent>Docs update is queued for tomorrow.</BubbleContent>
          <BubbleReactions
            side="top"
            align="start"
            role="img"
            aria-label="Reaction: seen"
          >
            <HugeiconsIcon icon={EyeIcon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
          </BubbleReactions>
        </Bubble>
      </CardContent>
    </Card>
  )
}
