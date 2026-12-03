"use client"

import { useState } from "react"

import { Button } from "@workspace/ui/components/ui/button"

import { ChatHeader, DmThread, MessageField, ReplyBar } from "./dm-thread"
import { OrderActions, OrderFields, PastOrders } from "./order-form"
import { useOrderDraft } from "./use-order-draft"

export function VariantTicket({ startOpen = true }: { startOpen?: boolean }) {
  const state = useOrderDraft()
  const [open, setOpen] = useState(startOpen)

  return (
    <div data-variant="telegram" className="flex h-full min-h-0 flex-col bg-bg-base">
      <ChatHeader tone="telegram" />
      <DmThread
        tone="telegram"
        messages={state.messages}
        onReply={state.setReplyingTo}
        onToggleReaction={state.toggleReaction}
        onBuy={state.addVariant}
        onOpenOrder={() => setOpen(true)}
      />
      {open ? (
        <div className="inbox-order-in flex max-h-[58%] min-h-0 flex-col border-t border-border-gray bg-bg-primary">
          <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-2">
            <p className="text-body-small-medium text-text-primary">Create order</p>
            <Button
              type="button"
              mode="ghost"
              size="small"
              onClick={() => setOpen(false)}
            >
              Close
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto pb-3">
            <div className="px-3">
              <ReplyBar
                message={state.replyingMessage}
                onClear={() => state.setReplyingTo(null)}
              />
            </div>
            <PastOrders />
            <div className="px-3">
              <OrderFields state={state} />
            </div>
          </div>
          <OrderActions
            state={state}
            primaryLabel="Send order"
            onPrimary={() => {
              state.postSummary()
              setOpen(false)
            }}
          />
        </div>
      ) : (
        <div className="flex shrink-0 flex-col border-t border-border-gray bg-bg-primary px-3 py-2">
          <ReplyBar
            message={state.replyingMessage}
            onClear={() => state.setReplyingTo(null)}
          />
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-48 flex-1">
              <MessageField
                text={state.text}
                onText={state.setText}
                onSubmit={state.sendText}
                placeholder="Message"
              />
            </div>
            <Button
              type="button"
              mode="secondary"
              size="small"
              onClick={() => setOpen(true)}
            >
              Create order
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
