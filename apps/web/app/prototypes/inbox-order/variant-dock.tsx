"use client"

import { ChatHeader, DmThread, MessageField, ReplyBar } from "./dm-thread"
import { OrderActions, OrderFields, PastOrders } from "./order-form"
import { useOrderDraft } from "./use-order-draft"

export function VariantDock() {
  const state = useOrderDraft()

  return (
    <div
      data-variant="messenger"
      className="flex h-full min-h-0 flex-col bg-bg-base md:flex-row"
    >
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <ChatHeader tone="messenger" />
        <DmThread
          tone="messenger"
          messages={state.messages}
          onReply={state.setReplyingTo}
          onToggleReaction={state.toggleReaction}
          onBuy={state.addVariant}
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
            placeholder="Aa"
          />
        </div>
      </section>
      <aside className="flex max-h-[52%] min-h-0 w-full shrink-0 flex-col border-t border-border-gray bg-bg-primary md:h-full md:max-h-none md:w-[22.5rem] md:border-t-0 md:border-l">
        <PastOrders className="border-b border-border-gray" />
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          <OrderFields state={state} />
        </div>
        <OrderActions
          state={state}
          primaryLabel="Send order"
          onPrimary={state.postSummary}
        />
      </aside>
    </div>
  )
}
