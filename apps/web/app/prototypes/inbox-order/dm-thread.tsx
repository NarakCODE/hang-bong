"use client"

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"

import { Avatar } from "@workspace/ui/components/ui/avatar"
import {
  Bubble,
  BubbleContent,
  BubbleGroup,
  BubbleReactions,
  type BubblePosition,
} from "@workspace/ui/components/ui/bubble"
import { Button } from "@workspace/ui/components/ui/button"
import { ReactionButton } from "@workspace/ui/components/ui/c-bubble-4"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@workspace/ui/components/ui/context-menu"
import {
  EmojiPicker,
  EmojiPickerContent,
  EmojiPickerTrigger,
} from "@workspace/ui/components/ui/emoji-picker"
import { Input } from "@workspace/ui/components/ui/input"
import { Marker, MarkerContent } from "@workspace/ui/components/ui/marker"
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageGroup,
} from "@workspace/ui/components/ui/message"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@workspace/ui/components/ui/message-scroller"
import {
  CheckCheckIcon,
  SmilePlusIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"

import {
  CUSTOMER,
  QUICK_REACTIONS,
  REACTION_EMOJI_BASE,
  type ChatMessage,
  type Direction,
  type ReactionId,
} from "./order-model"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon, UndoIcon } from "@hugeicons/core-free-icons";

const KHMER = /[\u1780-\u17FF]/
const SWIPE_MAX = 64
const SWIPE_TRIGGER = 40

export type ChatTone = "telegram" | "messenger" | "instagram"
export type ReactionName = ReactionId

function ReactionEmoji({ code, className }: { code: string; className?: string }) {
  return (
    // Emoji art is a fixed 24px glyph, not a content image.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`${REACTION_EMOJI_BASE}/${code}.png`}
      alt=""
      width={24}
      height={24}
      draggable={false}
      className={cn("pointer-events-none size-6", className)}
    />
  )
}

export function ChatHeader({ tone }: { tone: ChatTone }) {
  const active = tone !== "telegram"
  return (
    <header className="flex shrink-0 items-center gap-3 border-b border-border-gray bg-bg-primary px-4 py-2.5">
      <Avatar
        src={CUSTOMER.avatar}
        fallbackText={CUSTOMER.name}
        imageAlt={CUSTOMER.name}
        size={tone === "messenger" ? 36 : 32}
        textSize="small"
        className="rounded-full"
      />
      <div className="min-w-0">
        <p className="truncate text-body-regular-medium leading-relaxed text-text-primary">
          {CUSTOMER.name}
        </p>
        <p className="truncate text-body-mini-regular text-text-secondary">
          {tone === "instagram" ? <span>{CUSTOMER.handle} · </span> : null}
          <span className={active ? "text-green-emphasis" : undefined}>
            {active ? "Active now" : "Last seen recently"}
          </span>
        </p>
      </div>
    </header>
  )
}

export function ReplyBar({
  message,
  onClear,
}: {
  message: ChatMessage | null
  onClear: () => void
}) {
  if (!message) return null
  const who = message.direction === "in" ? CUSTOMER.name : "Roast & Co."
  return (
    <div className="mb-2 flex min-w-0 items-center gap-2">
      <div className="min-w-0 flex-1 border-l-2 border-blue-emphasis pl-2">
        <p className="truncate text-body-mini-medium leading-relaxed text-blue-emphasis">
          {who}
        </p>
        <p className="truncate text-body-mini-regular text-text-secondary">{message.body}</p>
      </div>
      <Button type="button" mode="ghost" size="small" onClick={onClear}>
        Cancel
      </Button>
    </div>
  )
}

export function DmThread({
  tone,
  messages,
  after,
  onReply,
  onToggleReaction,
  onBuy,
  onOpenOrder,
}: {
  tone: ChatTone
  messages: readonly ChatMessage[]
  after?: ReactNode
  onReply?: (messageId: string) => void
  onToggleReaction?: (messageId: string, reaction: ReactionName) => void
  onBuy?: (variantId: string) => void
  onOpenOrder?: () => void
}) {
  const groups = clusterMessages(messages)
  const followsLiveEdge = tone !== "instagram"
  const byId = new Map(messages.map((message) => [message.id, message]))
  const [jump, setJump] = useState<{ id: string; nonce: number } | null>(null)

  useEffect(() => {
    if (!jump) return
    const timeout = window.setTimeout(() => setJump(null), 220)
    return () => window.clearTimeout(timeout)
  }, [jump])

  const jumpTo = (id: string) => {
    document.getElementById(`inbox-order-msg-${id}`)?.scrollIntoView({ block: "center" })
    setJump((prev) => ({ id, nonce: (prev?.nonce ?? 0) + 1 }))
  }

  const openProducts = () => {
    onOpenOrder?.()
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.getElementById("inbox-order-products")?.scrollIntoView({ block: "nearest" })
      })
    })
  }

  return (
    <MessageScrollerProvider
      autoScroll={followsLiveEdge}
      defaultScrollPosition={followsLiveEdge ? "end" : undefined}
    >
      <MessageScroller className="min-h-0 flex-1">
        <MessageScrollerViewport
          preserveScrollOnPrepend
          aria-label={`Conversation with ${CUSTOMER.name}`}
        >
          <MessageScrollerContent className="px-3 py-3">
            <MessageScrollerItem
              className={
                tone === "telegram" ? "sticky top-2 z-10 w-fit self-center" : undefined
              }
            >
              <Marker variant="default" className="my-1.5 justify-center">
                <MarkerContent className="rounded-full border border-border-gray bg-bg-primary px-3 py-0.5 text-body-micro-medium text-text-secondary">
                  {tone === "telegram" ? "December 3" : "Today"}
                </MarkerContent>
              </Marker>
            </MessageScrollerItem>
            {groups.map((group) => {
              const last = group.messages[group.messages.length - 1]!
              const outbound = group.direction === "out"
              const receipt = outboundReceipt(tone, group, messages)
              return (
                <MessageScrollerItem
                  key={group.messages[0]!.id}
                  messageId={last.id}
                  scrollAnchor={followsLiveEdge && group.end === messages.length - 1}
                >
                  <MessageGroup>
                    <Message align={outbound ? "end" : "start"}>
                      {!outbound ? (
                        <MessageAvatar>
                          <Avatar
                            src={CUSTOMER.avatar}
                            fallbackText={CUSTOMER.name}
                            imageAlt={CUSTOMER.name}
                            size={28}
                            textSize="small"
                            className="rounded-full"
                          />
                        </MessageAvatar>
                      ) : null}
                      <MessageContent>
                        <BubbleGroup>
                          {group.messages.map((message, index) => (
                            <ThreadBubble
                              key={message.id}
                              tone={tone}
                              message={message}
                              messages={messages}
                              quoted={message.replyTo ? byId.get(message.replyTo) : undefined}
                              position={bubblePosition(index, group.messages.length)}
                              jumpNonce={jump?.id === message.id ? jump.nonce : null}
                              onReply={onReply}
                              onToggleReaction={onToggleReaction}
                              onJump={jumpTo}
                              onBuy={onBuy}
                              onOpenProducts={openProducts}
                            />
                          ))}
                        </BubbleGroup>
                        {tone === "telegram" ? null : (
                          <MessageFooter>
                            <span>{last.at}</span>
                            {receipt ? <span>{receipt}</span> : null}
                          </MessageFooter>
                        )}
                      </MessageContent>
                    </Message>
                  </MessageGroup>
                </MessageScrollerItem>
              )
            })}
            {after ? <MessageScrollerItem>{after}</MessageScrollerItem> : null}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton direction="end" position="end" />
      </MessageScroller>
    </MessageScrollerProvider>
  )
}

export function MessageField({
  text,
  onText,
  onSubmit,
  placeholder = "Message",
}: {
  text: string
  onText: (value: string) => void
  onSubmit: () => void
  placeholder?: string
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const caretRef = useRef({ start: 0, end: 0 })

  const rememberCaret = () => {
    const node = inputRef.current
    if (!node || document.activeElement !== node) {
      caretRef.current = { start: text.length, end: text.length }
      return
    }
    caretRef.current = {
      start: node.selectionStart ?? text.length,
      end: node.selectionEnd ?? text.length,
    }
  }

  const insertEmoji = (glyph: string) => {
    const start = Math.min(caretRef.current.start, text.length)
    const end = Math.min(Math.max(caretRef.current.end, start), text.length)
    const next = `${text.slice(0, start)}${glyph}${text.slice(end)}`
    const caret = start + glyph.length
    caretRef.current = { start: caret, end: caret }
    onText(next)
    requestAnimationFrame(() => {
      const node = inputRef.current
      if (!node) return
      node.focus()
      node.setSelectionRange(caret, caret)
    })
  }

  return (
    <form
      className="flex min-w-0 flex-1 items-end gap-2"
      onSubmit={(event: FormEvent) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <EmojiPicker
        value={null}
        size="sm"
        onEmojiSelect={(selection) => insertEmoji(selection.value)}
      >
        <EmojiPickerTrigger mode="ghost" size="icon-sm" onPointerDown={rememberCaret}>
          <SmilePlusIcon aria-hidden="true" />
        </EmojiPickerTrigger>
        <EmojiPickerContent side="top" align="start" returnFocus={inputRef} />
      </EmojiPicker>
      <Input
        ref={inputRef}
        aria-label="Message"
        placeholder={placeholder}
        value={text}
        onChange={(event) => onText(event.target.value)}
        size="small"
        className="min-w-0 flex-1"
      />
      <Button type="submit" mode="primary" size="small" disabled={text.trim() === ""}>
        Send
      </Button>
    </form>
  )
}

function ThreadBubble({
  tone,
  message,
  messages,
  quoted,
  position,
  jumpNonce,
  onReply,
  onToggleReaction,
  onJump,
  onBuy,
  onOpenProducts,
}: {
  tone: ChatTone
  message: ChatMessage
  messages: readonly ChatMessage[]
  quoted?: ChatMessage
  position: BubblePosition
  jumpNonce: number | null
  onReply?: (messageId: string) => void
  onToggleReaction?: (messageId: string, reaction: ReactionName) => void
  onJump: (messageId: string) => void
  onBuy?: (variantId: string) => void
  onOpenProducts: () => void
}) {
  const telegram = tone === "telegram"
  const outbound = message.direction === "out"
  const { slideRef, iconRef } = useSwipeReply(telegram, () => onReply?.(message.id))
  const pointerType = useRef("mouse")
  const status = telegram ? telegramStatus(message, messages) : null

  const bubble = (
    <div
      className={cn(
        "relative w-fit max-w-[85%] sm:max-w-[76%]",
        outbound ? "self-end" : "self-start",
        (message.reactions?.length ?? 0) > 0 && "mb-4"
      )}
    >
      {telegram ? (
        <HugeiconsIcon icon={UndoIcon} strokeWidth={2} ref={iconRef} aria-hidden="true" className="pointer-events-none absolute top-1/2 right-1 size-4 -translate-y-1/2 text-text-secondary opacity-0" />
      ) : null}
      <div
        ref={slideRef}
        className={telegram ? "touch-pan-y" : undefined}
        onPointerDown={(event) => {
          pointerType.current = event.pointerType
        }}
        onDoubleClick={(event) => {
          if (!telegram) return
          if (event.target instanceof Element && event.target.closest("button, a")) return
          if (pointerType.current === "mouse") onReply?.(message.id)
          else onToggleReaction?.(message.id, "heart")
        }}
      >
        <Bubble
          variant={outbound ? "tinted" : "muted"}
          align={outbound ? "end" : "start"}
          position={position}
          className="max-w-full sm:max-w-full"
        >
          {jumpNonce !== null ? (
            <span
              key={jumpNonce}
              aria-hidden="true"
              className="inbox-jump pointer-events-none absolute inset-0 rounded-2xl"
            />
          ) : null}
          <BubbleContent
            id={`inbox-order-msg-${message.id}`}
            className={KHMER.test(message.body) ? "leading-relaxed" : undefined}
          >
            {quoted ? (
              <button
                type="button"
                onClick={() => onJump(quoted.id)}
                className="mb-1.5 flex w-full min-w-0 border-l-2 border-blue-emphasis pl-2 text-left"
              >
                <span className="min-w-0">
                  <span className="block truncate text-body-mini-medium leading-relaxed text-blue-emphasis">
                    {quoted.direction === "in" ? CUSTOMER.name : "Roast & Co."}
                  </span>
                  <span className="block truncate text-body-mini-regular text-text-primary">
                    {quoted.body}
                  </span>
                </span>
              </button>
            ) : null}
            <span>{message.body}</span>
            {telegram ? (
              <span
                className={cn(
                  "float-right mt-1 ml-2 inline-flex items-center gap-0.5 text-body-micro-regular whitespace-nowrap tabular-nums",
                  outbound ? "text-blue-emphasis" : "text-text-tertiary"
                )}
              >
                {message.at}
                {status === "read" ? (
                  <>
                    <CheckCheckIcon aria-hidden="true" className="size-3.5" />
                    <span className="sr-only">Read</span>
                  </>
                ) : null}
                {status === "sent" ? (
                  <>
                    <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                    <span className="sr-only">Sent</span>
                  </>
                ) : null}
              </span>
            ) : null}
            {message.card ? (
              <div className="clear-both mt-2 flex flex-col gap-2 border-t border-blue-border pt-2">
                <p className="text-body-small-medium text-text-primary">{message.card.title}</p>
                <p className="text-body-mini-regular text-text-primary tabular-nums">
                  {message.card.detail} · {message.card.price}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    mode="primary"
                    size="micro"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => onBuy?.(message.card?.variantId ?? "")}
                  >
                    Buy now
                  </Button>
                  <Button
                    type="button"
                    mode="secondary"
                    size="micro"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={onOpenProducts}
                  >
                    View details
                  </Button>
                </div>
              </div>
            ) : null}
          </BubbleContent>
          {(message.reactions?.length ?? 0) > 0 ? (
            <BubbleReactions align="start">
              {QUICK_REACTIONS.filter((reaction) =>
                message.reactions?.includes(reaction.id)
              ).map((reaction) => (
                <ReactionButton
                  key={reaction.id}
                  pressed
                  count={1}
                  label={`${reaction.label}, 1`}
                  onClick={() => onToggleReaction?.(message.id, reaction.id)}
                >
                  <ReactionEmoji code={reaction.code} className="size-4" />
                </ReactionButton>
              ))}
            </BubbleReactions>
          ) : null}
        </Bubble>
      </div>
    </div>
  )

  if (!telegram) return bubble

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{bubble}</ContextMenuTrigger>
      <ContextMenuContent className="w-72 overflow-x-visible overflow-y-visible">
        <div className="absolute inset-x-1 bottom-full mb-1.5 flex items-center justify-between rounded-full border border-border-gray bg-bg-primary px-1.5 py-1">
          {QUICK_REACTIONS.map((reaction) => {
            const selected = message.reactions?.includes(reaction.id) ?? false
            return (
              <ContextMenuItem
                key={reaction.id}
                aria-pressed={selected}
                className={cn(
                  "size-8 shrink-0 justify-center rounded-full p-0 transition-colors duration-150 ease-out active:opacity-85 motion-reduce:transition-none",
                  selected && "bg-control-selected"
                )}
                onSelect={() => onToggleReaction?.(message.id, reaction.id)}
              >
                <ReactionEmoji code={reaction.code} />
                <span className="sr-only">{reaction.label}</span>
              </ContextMenuItem>
            )
          })}
          <ContextMenuItem
            aria-label="Close reactions"
            className="size-8 shrink-0 justify-center rounded-full bg-text-primary p-0 text-bg-primary transition-opacity duration-150 ease-out focus:bg-text-primary focus:text-bg-primary active:opacity-85 motion-reduce:transition-none"
          >
            <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" className="size-4" />
          </ContextMenuItem>
        </div>
        <ContextMenuItem onSelect={() => onReply?.(message.id)}>Reply</ContextMenuItem>
        <ContextMenuItem onSelect={() => copyText(message.body)}>Copy</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

function useSwipeReply(enabled: boolean, onReply: () => void) {
  const slideRef = useRef<HTMLDivElement>(null)
  const iconRef = useRef<SVGSVGElement>(null)
  const onReplyRef = useRef(onReply)

  useEffect(() => {
    onReplyRef.current = onReply
  }, [onReply])

  useEffect(() => {
    const slide = slideRef.current
    const icon = iconRef.current
    if (!enabled || !slide) return

    let pointerId: number | null = null
    let originX = 0
    let originY = 0
    let axis: "x" | "y" | null = null
    let dx = 0
    let lastX = 0
    let lastT = 0
    let velocity = 0
    let holdTimer = 0
    let held = false

    const setShift = (value: number) => {
      slide.style.transform = `translate3d(${value}px, 0, 0)`
      if (!icon) return
      icon.style.opacity = String(Math.min(1, Math.abs(value) / SWIPE_TRIGGER))
    }

    const reset = (animate: boolean) => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      const transition = animate && !reduce ? "transform 180ms cubic-bezier(0.23, 1, 0.32, 1)" : "none"
      slide.style.transition = transition
      if (icon) icon.style.transition = animate && !reduce ? "opacity 180ms ease-out" : "none"
      setShift(0)
    }

    const finish = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return
      window.clearTimeout(holdTimer)
      const triggered = !held && axis === "x" && (dx <= -SWIPE_TRIGGER || velocity < -0.55)
      pointerId = null
      held = false
      axis = null
      dx = 0
      velocity = 0
      reset(true)
      if (triggered) onReplyRef.current()
    }

    const onDown = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return
      if (event.target instanceof Element && event.target.closest("button, a, input, textarea")) {
        return
      }
      pointerId = event.pointerId
      originX = event.clientX
      originY = event.clientY
      lastX = event.clientX
      lastT = event.timeStamp
      axis = null
      dx = 0
      velocity = 0
      held = false
      slide.style.transition = "none"
      if (icon) icon.style.transition = "none"
      window.clearTimeout(holdTimer)
      holdTimer = window.setTimeout(() => {
        if (axis === "x" || pointerId === null) return
        held = true
        slide.dispatchEvent(
          new MouseEvent("contextmenu", {
            bubbles: true,
            cancelable: true,
            clientX: originX,
            clientY: originY,
          })
        )
      }, 450)
    }

    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== pointerId || held) return
      const adx = event.clientX - originX
      const ady = event.clientY - originY
      if (!axis) {
        if (Math.abs(adx) < 8 && Math.abs(ady) < 8) return
        axis = Math.abs(adx) > Math.abs(ady) ? "x" : "y"
        if (axis === "y") window.clearTimeout(holdTimer)
      }
      if (axis !== "x") return
      window.clearTimeout(holdTimer)
      const dt = event.timeStamp - lastT
      if (dt > 0) velocity = (event.clientX - lastX) / dt
      lastX = event.clientX
      lastT = event.timeStamp
      const raw = Math.min(0, adx)
      dx = raw < -SWIPE_MAX ? -SWIPE_MAX + (raw + SWIPE_MAX) * 0.2 : raw
      setShift(dx)
      if (!slide.hasPointerCapture(event.pointerId)) {
        slide.setPointerCapture(event.pointerId)
      }
    }

    slide.addEventListener("pointerdown", onDown)
    slide.addEventListener("pointermove", onMove)
    slide.addEventListener("pointerup", finish)
    slide.addEventListener("pointercancel", finish)
    return () => {
      window.clearTimeout(holdTimer)
      slide.removeEventListener("pointerdown", onDown)
      slide.removeEventListener("pointermove", onMove)
      slide.removeEventListener("pointerup", finish)
      slide.removeEventListener("pointercancel", finish)
    }
  }, [enabled])

  return { slideRef, iconRef }
}

function copyText(value: string) {
  void navigator.clipboard?.writeText(value).catch(() => undefined)
}

type Cluster = {
  direction: Direction
  messages: ChatMessage[]
  end: number
}

// Same-sender runs share one avatar. The tail sits on the last bubble only.
function clusterMessages(messages: readonly ChatMessage[]): Cluster[] {
  const groups: Cluster[] = []
  messages.forEach((message, index) => {
    const last = groups[groups.length - 1]
    if (last && last.direction === message.direction) {
      last.messages.push(message)
      last.end = index
      return
    }
    groups.push({ direction: message.direction, messages: [message], end: index })
  })
  return groups
}

function bubblePosition(index: number, count: number): BubblePosition {
  if (count <= 1) return "single"
  if (index === 0) return "first"
  if (index === count - 1) return "last"
  return "middle"
}

function outboundReceipt(
  tone: ChatTone,
  group: Cluster,
  messages: readonly ChatMessage[]
): "Seen" | "Sent" | null {
  if (tone === "telegram" || group.direction !== "out") return null
  const later = messages.slice(group.end + 1)
  if (later.some((message) => message.direction === "in")) return "Seen"
  if (later.length === 0) return "Sent"
  return null
}

function telegramStatus(
  message: ChatMessage,
  messages: readonly ChatMessage[]
): "read" | "sent" | null {
  if (message.direction !== "out") return null
  const index = messages.findIndex((item) => item.id === message.id)
  const later = messages.slice(index + 1)
  return later.some((item) => item.direction === "in") ? "read" : "sent"
}
