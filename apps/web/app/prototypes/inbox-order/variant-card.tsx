"use client"

import { useEffect, useRef } from "react"

import { Bubble, BubbleContent } from "@workspace/ui/components/ui/bubble"

import { ChatHeader, DmThread, MessageField, ReplyBar } from "./dm-thread"
import { OrderActions, OrderFields, PastOrders } from "./order-form"
import { useOrderDraft } from "./use-order-draft"

export function VariantCard() {
  const state = useOrderDraft()
  const skipFirstScroll = useRef(true)

  useEffect(() => {
    if (skipFirstScroll.current) {
      skipFirstScroll.current = false
      return
    }
    const last = state.messages[state.messages.length - 1]
    if (!last) return
    document
      .getElementById(`inbox-order-msg-${last.id}`)
      ?.scrollIntoView({ block: "start" })
  }, [state.messages])

  return (
    <div
      data-variant="instagram"
      className="mx-auto flex h-full min-h-0 w-full max-w-xl flex-col bg-bg-base"
    >
      <ChatHeader tone="instagram" />
      <PastOrders className="border-b border-border-gray bg-bg-primary" />
      <DmThread
        tone="instagram"
        messages={state.messages}
        onReply={state.setReplyingTo}
        onToggleReaction={state.toggleReaction}
        onBuy={state.addVariant}
        after={
          <div className="inbox-order-in">
            <Bubble
              variant="outline"
              align="end"
              className="w-full max-w-none sm:max-w-none"
            >
              <BubbleContent className="w-full px-0 py-0">
                <div className="px-3 py-2">
                  <p className="text-body-small-medium text-text-primary">Draft order</p>
                </div>
                <div className="px-3 pb-3">
                  <OrderFields state={state} />
                </div>
                <OrderActions
                  state={state}
                  primaryLabel="Confirm order"
                  onPrimary={state.postSummary}
                />
              </BubbleContent>
            </Bubble>
          </div>
        }
      />
      <div className="shrink-0 border-t border-border-gray bg-bg-primary px-3 py-2">
        <ReplyBar
          message={state.replyingMessage}
          onClear={() => state.setReplyingTo(null)}
        />
        <MessageField
          text={state.text}
          onText={state.setText}
          onSubmit={state.sendText}
          placeholder="Message"
        />
      </div>
    </div>
  )
}
