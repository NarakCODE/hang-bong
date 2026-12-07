"use client"

import * as React from "react"
import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/ui/card"
import { Input } from "@workspace/ui/components/ui/input"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { cn } from "@/lib/utils"

import {
  INITIAL_RULES,
  INITIAL_THREADS,
  formatWindowRemaining,
  simulateCommandReply,
  type CommandRule,
  type InboxMessage,
  type InboxThread,
  type MetaChannel,
} from "./mock-data"
import { HugeiconsIcon } from "@hugeicons/react";
import { SentIcon } from "@hugeicons/core-free-icons";

type ChannelFilter = "all" | MetaChannel

export function VariantInbox() {
  const [threads, setThreads] = React.useState<InboxThread[]>(INITIAL_THREADS)
  const [rules, setRules] = React.useState<CommandRule[]>(INITIAL_RULES)
  const [channelFilter, setChannelFilter] = React.useState<ChannelFilter>("all")
  const [activeThreadId, setActiveThreadId] = React.useState<string>(
    INITIAL_THREADS[0]!.id
  )
  const [draft, setDraft] = React.useState("")

  const visibleThreads = React.useMemo(
    () =>
      channelFilter === "all"
        ? threads
        : threads.filter((t) => t.channel === channelFilter),
    [channelFilter, threads]
  )

  const activeThread =
    threads.find((t) => t.id === activeThreadId) ?? visibleThreads[0] ?? threads[0]!

  const windowStatus = formatWindowRemaining(activeThread.windowMinutesLeft)
  const windowClosed = activeThread.windowMinutesLeft <= 0

  const activeRule =
    rules.find(
      (r) =>
        r.command.toLowerCase() === activeThread.lastCommand.toLowerCase() ||
        r.aliases.some(
          (a) => a.toLowerCase() === activeThread.lastCommand.toLowerCase()
        )
    ) ?? rules[0]!

  const appendSimulatedCustomerCommand = (commandText: string) => {
    const reply = simulateCommandReply(
      commandText,
      activeThread.channel,
      rules
    )
    const nowLabel = "Now"
    const customerMsg: InboxMessage = {
      id: `c-${Date.now()}`,
      sender: "customer",
      text: commandText,
      timestamp: nowLabel,
    }
    const nextMessages: InboxMessage[] = [customerMsg]

    if (activeThread.autoReplyEnabled && !windowClosed) {
      nextMessages.push({
        id: `b-${Date.now() + 1}`,
        sender: "bot",
        text: reply.text,
        timestamp: nowLabel,
        autoCommand: reply.matchedCommand ?? undefined,
        replyType: reply.replyType,
        products: reply.products,
        khqr: reply.khqr,
        quickReplies: reply.quickReplies,
      })
    }

    setThreads((prev) =>
      prev.map((t) =>
        t.id === activeThread.id
          ? {
              ...t,
              lastCommand: reply.matchedCommand ?? commandText,
              unread: false,
              messages: [...t.messages, ...nextMessages],
            }
          : t
      )
    )
  }

  const handleMerchantSend = (event: React.FormEvent) => {
    event.preventDefault()
    const trimmed = draft.trim()
    if (!trimmed || windowClosed) return
    setThreads((prev) =>
      prev.map((t) =>
        t.id === activeThread.id
          ? {
              ...t,
              unread: false,
              messages: [
                ...t.messages,
                {
                  id: `m-${Date.now()}`,
                  sender: "merchant",
                  text: trimmed,
                  timestamp: "Now",
                },
              ],
            }
          : t
      )
    )
    setDraft("")
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 md:p-6 starting:opacity-0 starting:translate-y-1 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-title-mini-medium text-text-primary">
            Unified DM inbox & 24h window ops
          </h1>
          <p className="text-body-small-regular text-text-secondary">
            Track live Messenger and Instagram threads, inspect triggered /commands, and pause automation for human handoff.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge title="Messenger · 42 open" type="blue" size="small" />
          <Badge title="Instagram · 29 open" type="purple" size="small" />
        </div>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-12">
        <Card className="border border-border-gray bg-bg-primary shadow-none lg:col-span-3">
          <CardHeader className="border-b border-border-gray px-3.5 py-3">
            <Tabs.Root
              value={channelFilter}
              onValueChange={(value) => setChannelFilter(value as ChannelFilter)}
            >
              <Tabs.List className="w-full border-b border-fill-quaternary">
                <Tabs.Trigger value="all" className="h-9 flex-1">
                  All
                </Tabs.Trigger>
                <Tabs.Trigger value="messenger" className="h-9 flex-1">
                  FB
                </Tabs.Trigger>
                <Tabs.Trigger value="instagram" className="h-9 flex-1">
                  IG
                </Tabs.Trigger>
              </Tabs.List>
            </Tabs.Root>
          </CardHeader>
          <CardContent className="divide-y divide-border-gray p-0">
            {visibleThreads.map((thread) => {
              const selected = thread.id === activeThread.id
              const w = formatWindowRemaining(thread.windowMinutesLeft)
              return (
                <button
                  key={thread.id}
                  type="button"
                  onClick={() => {
                    setActiveThreadId(thread.id)
                    setThreads((prev) =>
                      prev.map((t) =>
                        t.id === thread.id ? { ...t, unread: false } : t
                      )
                    )
                  }}
                  className={cn(
                    "flex w-full cursor-pointer flex-col gap-1.5 px-3.5 py-3 text-left transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected ? "bg-bg-secondary" : "hover:bg-control-hover/40"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-body-small-medium text-text-primary">
                      {thread.customerName}
                    </span>
                    <Badge
                      title={thread.channel === "messenger" ? "FB" : "IG"}
                      type={thread.channel === "messenger" ? "blue" : "purple"}
                      size="micro"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-body-mini-regular text-text-secondary">
                      {thread.lastCommand}
                    </span>
                    <span
                      className={cn(
                        "text-body-micro-medium tabular-nums",
                        w.tone === "green"
                          ? "text-green-emphasis"
                          : w.tone === "amber"
                            ? "text-amber-emphasis"
                            : "text-red-emphasis"
                      )}
                    >
                      {w.label}
                    </span>
                  </div>
                </button>
              )
            })}
          </CardContent>
        </Card>

        <Card className="border border-border-gray bg-bg-primary shadow-none lg:col-span-6">
          <CardHeader className="border-b border-border-gray px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-2">
                  <CardTitle className="text-body-regular-medium text-text-primary">
                    {activeThread.customerName}
                  </CardTitle>
                  <Badge
                    title={windowStatus.label}
                    type={windowStatus.tone}
                    size="micro"
                  />
                </div>
                <span className="text-body-mini-regular text-text-tertiary">
                  {activeThread.customerHandle}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-body-mini-medium text-text-secondary">
                  {activeThread.autoReplyEnabled
                    ? "Auto-reply on"
                    : "Human handoff"}
                </span>
                <Switch
                  color="green"
                  size="sm"
                  checked={activeThread.autoReplyEnabled}
                  onCheckedChange={(checked) => {
                    setThreads((prev) =>
                      prev.map((t) =>
                        t.id === activeThread.id
                          ? { ...t, autoReplyEnabled: checked }
                          : t
                      )
                    )
                    toast.info({
                      heading: checked
                        ? "Bot auto-reply resumed"
                        : "Paused for human handoff",
                    })
                  }}
                  aria-label="Toggle thread auto-reply"
                />
              </div>
            </div>
          </CardHeader>

          <CardContent className="flex flex-col gap-4 p-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-body-mini-regular text-text-tertiary">
                Simulate shopper:
              </span>
              {["/menu", "/pay", "price", "/hours"].map((cmd) => (
                <Button
                  key={cmd}
                  type="button"
                  mode="ghost"
                  size="micro"
                  onClick={() => appendSimulatedCustomerCommand(cmd)}
                >
                  {cmd}
                </Button>
              ))}
            </div>

            <Separator />

            <div className="flex flex-col gap-3">
              {activeThread.messages.map((msg) => {
                const isCustomer = msg.sender === "customer"
                return (
                  <div
                    key={msg.id}
                    className={cn(
                      "flex flex-col gap-1.5",
                      isCustomer ? "items-start" : "items-end"
                    )}
                  >
                    <div
                      className={cn(
                        "max-w-[85%] rounded-xl px-3.5 py-2.5 text-body-small-regular",
                        isCustomer
                          ? "bg-bg-secondary text-text-primary"
                          : "bg-blue-muted-fill text-text-primary"
                      )}
                    >
                      <div className="mb-1 flex items-center gap-2">
                        <span className="text-body-micro-medium text-text-tertiary">
                          {msg.sender === "customer"
                            ? activeThread.customerName
                            : msg.sender === "bot"
                              ? `Auto · ${msg.autoCommand ?? "/reply"}`
                              : "Staff"}
                        </span>
                        <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                          {msg.timestamp}
                        </span>
                      </div>
                      <p>{msg.text}</p>
                      {msg.attachmentLabel ? (
                        <div className="mt-2">
                          <Badge
                            title={msg.attachmentLabel}
                            type="amber"
                            size="micro"
                          />
                        </div>
                      ) : null}
                    </div>

                    {msg.khqr ? (
                      <div className="flex w-full max-w-60 flex-col gap-1 rounded-lg bg-text-white p-3 text-text-black ring-1 ring-inset ring-border">
                        <div className="flex items-baseline justify-between">
                          <span className="text-body-mini-medium">KHQR</span>
                          <span className="text-body-small-medium tabular-nums">
                            {msg.khqr.amount}
                          </span>
                        </div>
                        <span className="font-mono text-body-mini-regular">
                          {msg.khqr.accountId} · {msg.khqr.reference}
                        </span>
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>

            <Separator />

            {windowClosed ? (
              <p
                role="alert"
                className="rounded-lg bg-red-muted-fill px-3 py-2 text-body-small-regular text-red-emphasis"
              >
                Meta 24-hour messaging window has expired for this shopper. Automated replies wait until they message again.
              </p>
            ) : (
              <form
                onSubmit={handleMerchantSend}
                className="flex items-end gap-2"
              >
                <div className="min-w-0 flex-1">
                  <Input
                    size="small"
                    placeholder="Reply manually or type a response..."
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                </div>
                <Button
                  type="submit"
                  mode="primary"
                  size="small"
                  iconStart={<HugeiconsIcon icon={SentIcon} strokeWidth={2} aria-hidden="true" />}
                >
                  Reply
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <Card
          padding="sm"
          className="border border-border-gray bg-bg-primary shadow-none lg:col-span-3"
        >
          <div className="flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-body-small-medium text-text-primary">
                Rule {activeRule.command}
              </span>
              <Badge
                title={activeRule.enabled ? "Active" : "Off"}
                type={activeRule.enabled ? "green" : "gray"}
                size="micro"
              />
            </div>
            <p className="text-body-mini-regular text-text-secondary">
              {activeRule.description}
            </p>
            <Separator />
            <Textarea
              label="Auto-reply copy"
              value={activeRule.replyText}
              onChange={(e) =>
                setRules((prev) =>
                  prev.map((r) =>
                    r.id === activeRule.id
                      ? { ...r, replyText: e.target.value }
                      : r
                  )
                )
              }
            />
            <Input
              label="Quick replies"
              value={activeRule.quickReplies.join(", ")}
              onChange={(e) =>
                setRules((prev) =>
                  prev.map((r) =>
                    r.id === activeRule.id
                      ? {
                          ...r,
                          quickReplies: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        }
                      : r
                  )
                )
              }
            />
            <Button
              mode="secondary"
              size="small"
              onClick={() =>
                toast.success({
                  heading: `Updated ${activeRule.command}`,
                  description: "Next matching DM uses this reply.",
                })
              }
            >
              Update command
            </Button>
          </div>
        </Card>
      </div>
    </div>
  )
}
