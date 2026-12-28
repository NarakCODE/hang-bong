"use client"

import * as React from "react"
import {
  RiArrowLeftLine,
  RiBankCardLine,
  RiTeamLine,
  RiTruckLine,
} from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { cx } from "@workspace/ui/utils/cx"
import { HangBongMark } from "@/components/brand/hangbong-logo"
import {
  CHAT_SCRIPT,
  type ChatCardId,
  type ChatMessage,
  type ChatReply,
  type ChatThreadId,
} from "@/components/marketing/chat-script"
import {
  COURIERS,
  CourierLogo,
  DemoKhqr,
  motionVars,
  Photo,
} from "@/components/marketing/landing-parts"
import { ButtonNextLink } from "@/components/ui/links"
import type { Locale } from "@/lib/hangbong-types"

interface LogItem {
  key: number
  own: boolean
  message: ChatMessage
  /** 0 = lead bubble in newly arrived batch, 1+ = support bubbles; null when settled. */
  batchIndex: number | null
}

interface Log {
  items: readonly LogItem[]
  node: string
  typing: boolean
}

const FIRST: ChatThreadId = "shop"
const REPLY_DELAY_MS = 450

/** Shrinking gaps (0 -> 90 -> 145 -> capped 180ms) with decreasing travel/scale. */
const BOT_BATCH_TIMING = [
  { delay: "0ms", dur: "240ms", y: "8px", scale: "0.94" },
  { delay: "90ms", dur: "210ms", y: "5px", scale: "0.96" },
  { delay: "145ms", dur: "190ms", y: "3px", scale: "0.98" },
  { delay: "180ms", dur: "180ms", y: "2px", scale: "0.99" },
] as const

const TYPING_DOT_DELAYS = ["0ms", "110ms", "190ms"] as const

function bubbleMotionVars(own: boolean, batchIndex: number) {
  if (own) {
    return motionVars({
      "--delay": "0ms",
      "--bubble-dur": "200ms",
      "--bubble-y": "6px",
      "--bubble-scale": "0.94",
    })
  }
  const spec =
    BOT_BATCH_TIMING[Math.min(batchIndex, BOT_BATCH_TIMING.length - 1)]!
  return motionVars({
    "--delay": spec.delay,
    "--bubble-dur": spec.dur,
    "--bubble-y": spec.y,
    "--bubble-scale": spec.scale,
  })
}

function append(
  items: readonly LogItem[],
  messages: readonly ChatMessage[],
  own = false,
  animate = false
): LogItem[] {
  return [
    ...items.map((item) =>
      item.batchIndex === null ? item : { ...item, batchIndex: null }
    ),
    ...messages.map((message, index) => ({
      key: items.length + index,
      own,
      message,
      batchIndex: animate ? index : null,
    })),
  ]
}

const prefersCalm = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** A scripted Telegram-style chat. The visitor buys from a sample shop. */
export function ChatDemo({
  locale,
  startHref,
  startLabel,
}: {
  locale: Locale
  startHref: string
  startLabel: string
}) {
  const script = CHAT_SCRIPT[locale]
  const isKm = locale === "km"
  const find = (id: ChatThreadId) =>
    script.threads.find((thread) => thread.id === id)!
  const begin = (id: ChatThreadId): Log => ({
    items: append([], find(id).nodes.start!.say),
    node: "start",
    typing: false,
  })

  const [threadNav, setThreadNav] = React.useState<{
    active: ChatThreadId
    direction: 1 | -1
    seq: number
    animateLog: boolean
  }>({ active: FIRST, direction: 1, seq: 0, animateLog: false })
  /** On a phone, the chat covers the list of chats. */
  const [mobileNav, setMobileNav] = React.useState<{
    showChat: boolean
    seq: number
  }>({ showChat: true, seq: 0 })
  const [logs, setLogs] = React.useState<Partial<Record<ChatThreadId, Log>>>(
    () => ({ [FIRST]: begin(FIRST) })
  )
  const timers = React.useRef<Map<ChatThreadId, ReturnType<typeof setTimeout>>>(
    new Map()
  )
  const scroller = React.useRef<HTMLDivElement>(null)
  const lastOwnRef = React.useRef<HTMLDivElement>(null)

  const active = threadNav.active
  const showChat = mobileNav.showChat

  React.useEffect(() => {
    const pending = timers.current
    return () => {
      pending.forEach(clearTimeout)
      pending.clear()
    }
  }, [])

  const thread = find(active)
  const log = logs[active]!
  const replies = thread.nodes[log.node]!.replies

  function open(id: ChatThreadId | "pricing") {
    if (id === "pricing") {
      document.getElementById("pricing")?.scrollIntoView({
        behavior: prefersCalm() ? "auto" : "smooth",
      })
      return
    }
    setLogs((current) => {
      const target = current[id]
      if (!target) return { ...current, [id]: begin(id) }
      // Settle prior batch items so switching tabs never replays bubble stagger.
      const settled = target.items.some((item) => item.batchIndex !== null)
      if (!settled) return current
      return {
        ...current,
        [id]: {
          ...target,
          items: target.items.map((item) =>
            item.batchIndex === null ? item : { ...item, batchIndex: null }
          ),
        },
      }
    })
    const panelWasHidden = !mobileNav.showChat
    setThreadNav((current) => {
      if (current.active === id) {
        return panelWasHidden && current.animateLog
          ? { ...current, animateLog: false }
          : current
      }
      const prevIdx = script.threads.findIndex((t) => t.id === current.active)
      const nextIdx = script.threads.findIndex((t) => t.id === id)
      return {
        active: id,
        direction: nextIdx >= prevIdx ? 1 : -1,
        seq: current.seq + 1,
        // Avoid double parent+child animation when mobile panel itself slides in.
        animateLog: !panelWasHidden,
      }
    })
    if (panelWasHidden) {
      setMobileNav((current) => ({ showChat: true, seq: current.seq + 1 }))
    }
  }

  function send(reply: ChatReply) {
    if ("open" in reply) return open(reply.open)
    const id = active
    const next = thread.nodes[reply.to]!
    const existingTimer = timers.current.get(id)
    if (existingTimer) {
      clearTimeout(existingTimer)
      timers.current.delete(id)
    }

    if (prefersCalm()) {
      setLogs((current) => {
        const withOwn = append(current[id]!.items, [reply.label], true, false)
        return {
          ...current,
          [id]: {
            items: append(withOwn, next.say, false, false),
            node: reply.to,
            typing: false,
          },
        }
      })
      return
    }

    setLogs((current) => ({
      ...current,
      [id]: {
        ...current[id]!,
        items: append(current[id]!.items, [reply.label], true, true),
        typing: true,
      },
    }))

    const timer = setTimeout(() => {
      timers.current.delete(id)
      setLogs((current) => ({
        ...current,
        [id]: {
          items: append(current[id]!.items, next.say, false, true),
          node: reply.to,
          typing: false,
        },
      }))
    }, REPLY_DELAY_MS)
    timers.current.set(id, timer)
  }

  // A new message scrolls in. A newly opened chat starts at its top.
  const latest = `${log.items.length}-${log.typing}`
  const untouched = !log.items.some((item) => item.own)
  const seen = React.useRef({ active, latest })
  React.useLayoutEffect(() => {
    const element = scroller.current
    if (!element) return
    if (seen.current.active !== active) {
      element.scrollTop = untouched ? 0 : element.scrollHeight
    } else if (seen.current.latest !== latest && lastOwnRef.current) {
      element.scrollTo({
        top: lastOwnRef.current.offsetTop - 16,
        behavior: prefersCalm() ? "auto" : "smooth",
      })
    }
    seen.current = { active, latest }
  }, [active, latest, untouched])

  // The last thing the visitor said stays in view with its answer below it.
  const lastOwn = log.items.map((item) => item.own).lastIndexOf(true)

  return (
    <div className="flex h-[min(680px,calc(100svh-120px))] min-h-125 w-full overflow-hidden rounded-3xl bg-background-full text-text-primary ring-1 ring-white/10 md:h-[min(680px,calc(100svh-220px))] md:min-h-115">
      <aside
        key={
          !showChat && mobileNav.seq > 0
            ? `list-${mobileNav.seq}`
            : "list-steady"
        }
        style={
          !showChat && mobileNav.seq > 0
            ? motionVars({
                "--enter-x": "-12px",
                "--enter-y": "0px",
                "--enter-dur": "180ms",
              })
            : undefined
        }
        className={cx(
          "w-full flex-col border-separator-border md:flex md:w-80 md:shrink-0 md:border-e lg:w-90",
          showChat ? "hidden" : "flex",
          !showChat && mobileNav.seq > 0 && "landing-enter"
        )}
      >
        <p className="flex h-16 shrink-0 items-center px-5 text-headline-semibold">
          {script.chats}
        </p>
        <nav
          aria-label={script.chats}
          className="scrollbar-custom min-h-0 flex-1 overflow-y-auto px-2 pb-3"
        >
          <ul>
            {script.threads.map((entry) => {
              const current = entry.id === active
              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    aria-current={current ? "true" : undefined}
                    onClick={() => open(entry.id)}
                    className={cx(
                      "flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-start transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
                      current
                        ? "md:bg-accent-600 md:text-white"
                        : "hover:bg-background-secondary-default"
                    )}
                  >
                    <ThreadAvatar id={entry.id} />
                    <span
                      className={cx(
                        "min-w-0 flex-1",
                        isKm && "leading-relaxed"
                      )}
                    >
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-body-semibold">
                          {entry.name}
                        </span>
                        <span
                          className={cx(
                            "shrink-0 text-caption-1-regular text-text-secondary",
                            current && "md:text-white/80"
                          )}
                        >
                          {entry.time}
                        </span>
                      </span>
                      <span
                        className={cx(
                          "block truncate text-body-regular text-text-secondary",
                          current && "md:text-white/85"
                        )}
                      >
                        {entry.preview}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>
      </aside>

      <div
        key={
          showChat && mobileNav.seq > 0
            ? `panel-${mobileNav.seq}`
            : "panel-steady"
        }
        style={
          showChat && mobileNav.seq > 0
            ? motionVars({
                "--enter-x": "12px",
                "--enter-y": "0px",
                "--enter-dur": "180ms",
              })
            : undefined
        }
        className={cx(
          "min-w-0 flex-1 flex-col md:flex",
          showChat ? "flex" : "hidden",
          showChat && mobileNav.seq > 0 && "landing-enter"
        )}
      >
        <div className="flex h-16 shrink-0 items-center gap-3 border-b border-separator-border px-4 md:px-6">
          <Button
            className="md:hidden"
            variant="ghost"
            iconOnly
            leadingIcon={RiArrowLeftLine}
            aria-label={script.allChats}
            onClick={() => {
              setThreadNav((current) =>
                current.animateLog ? { ...current, animateLog: false } : current
              )
              setMobileNav((current) => ({
                showChat: false,
                seq: current.seq + 1,
              }))
            }}
          />
          <ThreadAvatar id={thread.id} small />
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-body-semibold">{thread.name}</h3>
            <p className="truncate text-body-2-regular text-text-secondary">
              {log.typing ? script.typing : thread.about}
            </p>
          </div>
        </div>

        <div
          ref={scroller}
          className="landing-chat-wall relative min-h-0 flex-1 overflow-y-auto"
        >
          <div
            key={
              threadNav.animateLog
                ? `${active}-${threadNav.seq}`
                : `steady-${active}`
            }
            role="log"
            aria-label={`${script.chatWith} ${thread.name}`}
            style={
              threadNav.animateLog
                ? motionVars({
                    "--enter-x": "0px",
                    "--enter-y": `${threadNav.direction * 6}px`,
                    "--enter-dur": "180ms",
                  })
                : undefined
            }
            className={cx(
              "mx-auto flex min-h-full max-w-2xl flex-col justify-end gap-2 px-4 py-5",
              threadNav.animateLog && "landing-enter"
            )}
          >
            {log.items.map((item, index) => (
              <div
                key={`${active}-${item.key}`}
                ref={index === lastOwn ? lastOwnRef : undefined}
                className={cx("flex", item.own && "justify-end")}
              >
                <div
                  data-own={item.own ? "" : undefined}
                  style={
                    item.batchIndex !== null
                      ? bubbleMotionVars(item.own, item.batchIndex)
                      : undefined
                  }
                  className={cx(
                    item.batchIndex !== null && "landing-chat-bubble",
                    typeof item.message === "string"
                      ? cx(
                          "w-fit max-w-[88%] rounded-2xl px-4 py-2.5 text-headline-regular sm:max-w-[78%]",
                          isKm && "leading-relaxed",
                          item.own
                            ? "rounded-br-xs bg-accent-600 text-white"
                            : "rounded-bl-xs bg-background-full"
                        )
                      : "max-w-full min-w-0"
                  )}
                >
                  {typeof item.message === "string" ? (
                    item.message
                  ) : (
                    <ChatCard
                      id={item.message.card}
                      thread={active}
                      locale={locale}
                      onEnterShop={() => open("shop")}
                    />
                  )}
                </div>
              </div>
            ))}
            {log.typing ? (
              <div
                aria-hidden="true"
                style={motionVars({
                  "--delay": "110ms",
                  "--bubble-dur": "180ms",
                  "--bubble-y": "4px",
                  "--bubble-scale": "0.94",
                })}
                className="landing-chat-bubble flex h-10 w-fit items-center gap-1 rounded-2xl rounded-bl-xs bg-background-full px-4"
              >
                {TYPING_DOT_DELAYS.map((delay) => (
                  <span
                    key={delay}
                    style={motionVars({ "--delay": delay })}
                    className="landing-chat-dot size-1.5 rounded-full bg-text-secondary"
                  />
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <div className="shrink-0 border-t border-separator-border bg-background-full px-4 py-3">
          <div
            className={cx(
              "mx-auto flex max-w-2xl flex-wrap justify-center gap-2 transition-opacity duration-150",
              log.typing && "pointer-events-none opacity-40"
            )}
          >
            {replies.map((reply) => (
              <Button
                key={reply.label}
                variant="secondary"
                disabled={log.typing}
                onClick={() => send(reply)}
              >
                {reply.label}
              </Button>
            ))}
            <ButtonNextLink href={startHref} className="max-md:hidden">
              {startLabel}
            </ButtonNextLink>
          </div>
        </div>
      </div>
    </div>
  )
}

const THREAD_ICONS = {
  payments: RiBankCardLine,
  delivery: RiTruckLine,
  team: RiTeamLine,
}

function ThreadAvatar({ id, small }: { id: ChatThreadId; small?: boolean }) {
  const size = small ? "size-9" : "size-12"
  if (id === "hangbong") return <HangBongMark className={size} />
  if (id === "shop") {
    return (
      <Photo
        id="logo"
        sizes="48px"
        className={cx(size, "shrink-0 rounded-full")}
      />
    )
  }
  const Icon = THREAD_ICONS[id]
  return (
    <span
      className={cx(
        size,
        "flex shrink-0 items-center justify-center rounded-full bg-accent-100 text-accent-700"
      )}
    >
      <Icon aria-hidden="true" className={small ? "size-5" : "size-6"} />
    </span>
  )
}

const CARD = "max-w-full overflow-hidden rounded-2xl bg-background-full"

function ChatCard({
  id,
  thread,
  locale,
  onEnterShop,
}: {
  id: ChatCardId
  thread: ChatThreadId
  locale: Locale
  onEnterShop: () => void
}) {
  const script = CHAT_SCRIPT[locale]
  switch (id) {
    case "products":
      return (
        <ul className="grid w-md max-w-full grid-cols-3 gap-2">
          {script.products.map((product) => (
            <li
              key={product.id}
              className="overflow-hidden rounded-2xl bg-background-full"
            >
              <Photo
                id={product.id}
                sizes="150px"
                className="aspect-square w-full"
              />
              <div className="px-2.5 pt-1.5 pb-2">
                <p
                  className={cx(
                    "truncate text-body-2-medium",
                    locale === "km" && "leading-relaxed"
                  )}
                >
                  {product.name}
                </p>
                <p className="text-body-2-regular text-text-secondary tabular-nums">
                  ${product.price.toFixed(2)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )
    case "khqr":
      return (
        <DemoKhqr
          amount={thread === "shop" ? "$45.00" : "$18.00"}
          badge={script.khqrDemo}
          alt={script.khqrAlt}
          className="w-60"
        />
      )
    case "tracking":
      return (
        <div className={cx(CARD, "flex w-80 items-center gap-3 p-3")}>
          <CourierLogo id="jnt_express" className="size-11" />
          <div>
            <p className="text-body-semibold">{script.tracking.title}</p>
            <p className="text-body-regular text-text-secondary">
              {script.tracking.body}
            </p>
          </div>
        </div>
      )
    case "couriers":
      return (
        <ul className={cx(CARD, "grid w-96 grid-cols-2 gap-x-3 gap-y-3.5 p-4")}>
          {COURIERS.map((courier) => (
            <li
              key={courier.id}
              className="flex items-center gap-2.5 text-body-medium"
            >
              <CourierLogo id={courier.id} />
              {courier.name}
            </li>
          ))}
        </ul>
      )
    case "setup":
      return (
        <ol
          className={cx(
            CARD,
            "w-96 divide-y divide-separator-border px-4 py-1"
          )}
        >
          {script.setup.map((step, index) => (
            <li key={step.title} className="flex gap-3 py-3">
              <span className="w-4 text-headline-semibold text-accent-600 tabular-nums">
                {index + 1}
              </span>
              <span>
                <span className="block text-headline-medium">{step.title}</span>
                <span className="block text-body-regular text-text-secondary">
                  {step.body}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )
    case "shop":
      return (
        <div className={cx(CARD, "w-80")}>
          <div className="grid h-44 grid-cols-[1.6fr_1fr] gap-0.5">
            <Photo id="watch" sizes="200px" className="size-full min-h-0" />
            <div className="grid min-h-0 grid-rows-2 gap-0.5">
              <Photo
                id="headphones"
                sizes="125px"
                className="size-full min-h-0"
              />
              <Photo id="serum" sizes="125px" className="size-full min-h-0" />
            </div>
          </div>
          <div className="p-3">
            <p className="px-1 text-body-semibold">Sala Goods</p>
            <p className="px-1 pb-3 text-body-regular text-text-secondary">
              {script.shopCard.about}
            </p>
            <Button
              variant="secondary"
              className="w-full"
              onClick={onEnterShop}
            >
              {script.shopCard.enter}
            </Button>
          </div>
        </div>
      )
  }
}
