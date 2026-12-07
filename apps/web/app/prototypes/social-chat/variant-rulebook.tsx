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
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { cn } from "@/lib/utils"

import {
  INITIAL_CHANNELS,
  INITIAL_RULES,
  simulateCommandReply,
  type ChannelAccount,
  type CommandRule,
  type MetaChannel,
  type ReplyFormat,
  type SimulatedBotReply,
  type SocialChannel,
} from "./mock-data"
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, SentIcon } from "@hugeicons/core-free-icons";

type SimEntry = {
  id: string
  sender: "customer" | "bot"
  text: string
  reply?: SimulatedBotReply
}

const REPLY_FORMAT_LABELS: Record<ReplyFormat, string> = {
  text: "Text reply",
  carousel: "Product carousel",
  khqr: "KHQR payment card",
}

const CHANNEL_TAGS: Array<{ id: SocialChannel; label: string }> = [
  { id: "messenger", label: "Messenger" },
  { id: "instagram", label: "Instagram" },
  { id: "telegram", label: "Telegram" },
]

export function VariantRulebook() {
  const [channels, setChannels] =
    React.useState<ChannelAccount[]>(INITIAL_CHANNELS)
  const [rules, setRules] = React.useState<CommandRule[]>(INITIAL_RULES)
  const [selectedRuleId, setSelectedRuleId] = React.useState<string>(
    INITIAL_RULES[0]!.id
  )
  const [search, setSearch] = React.useState("")
  const [creating, setCreating] = React.useState(false)
  const [newCmd, setNewCmd] = React.useState("")
  const [newAliases, setNewAliases] = React.useState("")
  const [newReply, setNewReply] = React.useState("")

  // Live DM Simulator state
  const [simChannel, setSimChannel] = React.useState<MetaChannel>("messenger")
  const [simInput, setSimInput] = React.useState("")
  const [simLog, setSimLog] = React.useState<SimEntry[]>(() => [
    { id: "s1", sender: "customer", text: "/menu" },
    {
      id: "s2",
      sender: "bot",
      text: INITIAL_RULES[0]!.replyText,
      reply: simulateCommandReply("/menu", "messenger", INITIAL_RULES),
    },
  ])

  const selectedRule =
    rules.find((r) => r.id === selectedRuleId) ?? rules[0] ?? null

  const filteredRules = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return rules
    return rules.filter(
      (r) =>
        r.command.toLowerCase().includes(q) ||
        r.aliases.some((a) => a.toLowerCase().includes(q)) ||
        r.replyText.toLowerCase().includes(q)
    )
  }, [rules, search])

  const updateSelectedRule = (patch: Partial<CommandRule>) => {
    if (!selectedRule) return
    setRules((prev) =>
      prev.map((rule) =>
        rule.id === selectedRule.id ? { ...rule, ...patch } : rule
      )
    )
  }

  const toggleRuleChannel = (channel: SocialChannel) => {
    if (!selectedRule) return
    const exists = selectedRule.channels.includes(channel)
    const next = exists
      ? selectedRule.channels.filter((c) => c !== channel)
      : [...selectedRule.channels, channel]
    updateSelectedRule({ channels: next })
  }

  const toggleChannelConnection = (id: SocialChannel) => {
    setChannels((prev) =>
      prev.map((ch) => (ch.id === id ? { ...ch, connected: !ch.connected } : ch))
    )
    const target = channels.find((c) => c.id === id)
    if (target) {
      toast.success({
        heading: target.connected
          ? `${target.label} paused`
          : `${target.label} active`,
      })
    }
  }

  const runSimulation = (rawText: string) => {
    const trimmed = rawText.trim()
    if (!trimmed) return
    const activeChannel = channels.find((c) => c.id === simChannel)
    const reply: SimulatedBotReply =
      activeChannel && !activeChannel.connected
        ? {
            matchedCommand: null,
            replyType: "text",
            text: `${activeChannel.label} automation is currently paused. Re-enable it in the channel strip above to test auto-replies.`,
            quickReplies: [],
          }
        : simulateCommandReply(trimmed, simChannel, rules)

    setSimLog((prev) => [
      ...prev.slice(-6),
      { id: `u-${Date.now()}`, sender: "customer", text: trimmed },
      {
        id: `b-${Date.now() + 1}`,
        sender: "bot",
        text: reply.text,
        reply,
      },
    ])
    setSimInput("")
  }

  const handleCreateRule = (event: React.FormEvent) => {
    event.preventDefault()
    const normalizedCmd = newCmd.trim().startsWith("/")
      ? newCmd.trim().toLowerCase()
      : `/${newCmd.trim().toLowerCase()}`
    if (normalizedCmd.length < 2 || !newReply.trim()) {
      toast.warning({ heading: "Enter both a /command and reply text" })
      return
    }
    const created: CommandRule = {
      id: `rule-${Date.now()}`,
      command: normalizedCmd,
      aliases: newAliases
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      channels: ["messenger", "instagram"],
      stage: "support",
      replyType: "text",
      replyText: newReply.trim(),
      quickReplies: ["/menu", "/pay"],
      enabled: true,
      weeklyHits: 0,
      description: "Custom merchant command",
    }
    setRules((prev) => [created, ...prev])
    setSelectedRuleId(created.id)
    setCreating(false)
    setNewCmd("")
    setNewAliases("")
    setNewReply("")
    toast.success({
      heading: `Added ${created.command}`,
      description: "Test it immediately in the simulator on the right.",
    })
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 md:p-6 starting:opacity-0 starting:translate-y-1 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-title-mini-medium text-text-primary">
            Social chat commands
          </h1>
          <p className="text-body-small-regular text-text-secondary">
            Configure /command and keyword auto-replies shared across Facebook Messenger, Instagram DM, and Telegram.
          </p>
        </div>
        <Button
          mode="primary"
          size="small"
          iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
          onClick={() => setCreating((prev) => !prev)}
        >
          {creating ? "Close form" : "New command"}
        </Button>
      </header>

      <Card className="border border-border-gray bg-bg-primary shadow-none">
        <CardContent className="grid divide-y divide-border-gray p-0 md:grid-cols-3 md:divide-x md:divide-y-0">
          {channels.map((ch) => (
            <div
              key={ch.id}
              className="flex items-center justify-between gap-3 px-4 py-3.5"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <div className="flex items-center gap-2">
                  <span className="truncate text-body-small-medium text-text-primary">
                    {ch.label}
                  </span>
                  <Badge
                    title={ch.connected ? "Connected" : "Paused"}
                    type={ch.connected ? "green" : "amber"}
                    size="micro"
                  />
                </div>
                <span className="truncate text-body-mini-regular text-text-tertiary">
                  {ch.handle} ·{" "}
                  <span className="tabular-nums">{ch.activeWindows24h}</span>{" "}
                  active chats
                </span>
              </div>
              <Switch
                color="green"
                size="sm"
                checked={ch.connected}
                onCheckedChange={() => toggleChannelConnection(ch.id)}
                aria-label={`Toggle ${ch.label}`}
              />
            </div>
          ))}
        </CardContent>
      </Card>

      {creating ? (
        <Card
          padding="sm"
          className="border border-border-gray bg-bg-primary shadow-none starting:opacity-0 starting:translate-y-1 transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none"
        >
          <form onSubmit={handleCreateRule} className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Command trigger"
                placeholder="/delivery"
                value={newCmd}
                onChange={(e) => setNewCmd(e.target.value)}
              />
              <Input
                label="Keyword aliases (comma-separated)"
                placeholder="shipping, ដឹកជញ្ជូន"
                value={newAliases}
                onChange={(e) => setNewAliases(e.target.value)}
              />
            </div>
            <Textarea
              label="Auto-reply message"
              placeholder="Same-day Phnom Penh courier is $1.50 or free above $15."
              value={newReply}
              onChange={(e) => setNewReply(e.target.value)}
            />
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                mode="ghost"
                size="small"
                onClick={() => setCreating(false)}
              >
                Cancel
              </Button>
              <Button type="submit" mode="primary" size="small">
                Save command
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      <div className="grid items-start gap-5 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          <Card className="border border-border-gray bg-bg-primary shadow-none">
            <CardHeader className="border-b border-border-gray px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <CardTitle className="text-body-regular-medium text-text-primary">
                  Command rules ({filteredRules.length})
                </CardTitle>
                <div className="w-full sm:w-56">
                  <SearchField
                    size="small"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter /commands or aliases"
                    clearLabel="Clear filter"
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent className="divide-y divide-border-gray p-0">
              {filteredRules.map((rule) => {
                const isSelected = selectedRule?.id === rule.id
                return (
                  <div
                    key={rule.id}
                    className={cn(
                      "flex items-center justify-between gap-3 px-4 py-3 transition-colors duration-150 ease-out",
                      isSelected ? "bg-bg-secondary" : "hover:bg-control-hover/40"
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedRuleId(rule.id)}
                      className="flex min-w-0 flex-1 cursor-pointer flex-col items-start gap-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-body-small-medium text-text-primary">
                          {rule.command}
                        </span>
                        <Badge
                          title={REPLY_FORMAT_LABELS[rule.replyType]}
                          type={
                            rule.replyType === "khqr"
                              ? "blue"
                              : rule.replyType === "carousel"
                                ? "purple"
                                : "gray"
                          }
                          size="micro"
                        />
                        {rule.aliases.length > 0 ? (
                          <span className="truncate text-body-mini-regular text-text-tertiary">
                            {rule.aliases.join(", ")}
                          </span>
                        ) : null}
                      </div>
                      <span className="w-full truncate text-body-mini-regular text-text-secondary">
                        {rule.replyText}
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-3">
                      <span className="hidden text-body-mini-regular text-text-tertiary tabular-nums sm:inline">
                        {rule.weeklyHits}/wk
                      </span>
                      <Switch
                        color="green"
                        size="sm"
                        checked={rule.enabled}
                        onCheckedChange={(checked) =>
                          setRules((prev) =>
                            prev.map((item) =>
                              item.id === rule.id
                                ? { ...item, enabled: checked }
                                : item
                            )
                          )
                        }
                        aria-label={`Enable ${rule.command}`}
                      />
                    </div>
                  </div>
                )
              })}
            </CardContent>
          </Card>

          {selectedRule ? (
            <Card
              padding="sm"
              className="border border-border-gray bg-bg-primary shadow-none"
            >
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-body-regular-medium text-text-primary">
                    Edit {selectedRule.command}
                  </span>
                  <Button
                    mode="secondary"
                    size="small"
                    onClick={() =>
                      runSimulation(selectedRule.command)
                    }
                  >
                    Test in simulator
                  </Button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Trigger"
                    value={selectedRule.command}
                    onChange={(e) =>
                      updateSelectedRule({ command: e.target.value })
                    }
                  />
                  <Input
                    label="Aliases"
                    value={selectedRule.aliases.join(", ")}
                    onChange={(e) =>
                      updateSelectedRule({
                        aliases: e.target.value
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-body-small-medium text-text-primary">
                    Active channels
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {CHANNEL_TAGS.map((tag) => {
                      const active = selectedRule.channels.includes(tag.id)
                      return (
                        <Button
                          key={tag.id}
                          type="button"
                          size="small"
                          mode={active ? "secondary" : "ghost"}
                          onClick={() => toggleRuleChannel(tag.id)}
                        >
                          {tag.label}
                        </Button>
                      )
                    })}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-body-small-medium text-text-primary">
                    Response format
                  </span>
                  <Tabs.Root
                    value={selectedRule.replyType}
                    onValueChange={(value) =>
                      updateSelectedRule({ replyType: value as ReplyFormat })
                    }
                  >
                    <Tabs.List className="border-b border-fill-quaternary">
                      <Tabs.Trigger value="text" className="h-9">
                        Text
                      </Tabs.Trigger>
                      <Tabs.Trigger value="carousel" className="h-9">
                        Carousel
                      </Tabs.Trigger>
                      <Tabs.Trigger value="khqr" className="h-9">
                        KHQR card
                      </Tabs.Trigger>
                    </Tabs.List>
                  </Tabs.Root>
                </div>

                <Textarea
                  label="Response copy"
                  value={selectedRule.replyText}
                  onChange={(e) =>
                    updateSelectedRule({ replyText: e.target.value })
                  }
                />

                <Input
                  label="Quick reply buttons (comma-separated)"
                  value={selectedRule.quickReplies.join(", ")}
                  onChange={(e) =>
                    updateSelectedRule({
                      quickReplies: e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                />

                <div className="flex items-center justify-end">
                  <Button
                    mode="primary"
                    size="small"
                    onClick={() =>
                      toast.success({
                        heading: `Saved ${selectedRule.command}`,
                        description:
                          "Live simulator already reflects your latest copy.",
                      })
                    }
                  >
                    Save rule
                  </Button>
                </div>
              </div>
            </Card>
          ) : null}
        </div>

        <Card className="border border-border-gray bg-bg-primary shadow-none lg:sticky lg:top-6 lg:col-span-5">
          <CardHeader className="border-b border-border-gray px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-body-regular-medium text-text-primary">
                DM command simulator
              </CardTitle>
              <Tabs.Root
                value={simChannel}
                onValueChange={(value) => setSimChannel(value as MetaChannel)}
              >
                <Tabs.List className="border-b border-fill-quaternary">
                  <Tabs.Trigger value="messenger" className="h-9">
                    Messenger
                  </Tabs.Trigger>
                  <Tabs.Trigger value="instagram" className="h-9">
                    Instagram
                  </Tabs.Trigger>
                </Tabs.List>
              </Tabs.Root>
            </div>
          </CardHeader>

          <CardContent className="flex flex-col gap-4 p-4">
            <div className="flex flex-col gap-3">
              {simLog.map((entry) => (
                <div
                  key={entry.id}
                  className={cn(
                    "flex flex-col gap-2",
                    entry.sender === "customer" ? "items-end" : "items-start"
                  )}
                >
                  <div
                    className={cn(
                      "max-w-[88%] rounded-xl px-3.5 py-2.5 text-body-small-regular",
                      entry.sender === "customer"
                        ? "bg-blue-muted-fill text-text-primary"
                        : "bg-bg-secondary text-text-primary"
                    )}
                  >
                    {entry.reply?.matchedCommand ? (
                      <div className="mb-1 flex items-center gap-1.5">
                        <Badge
                          title={`Matched ${entry.reply.matchedCommand}`}
                          type="blue"
                          size="micro"
                        />
                      </div>
                    ) : null}
                    <p>{entry.text}</p>
                  </div>

                  {entry.reply?.products ? (
                    <div className="flex w-full gap-2 overflow-x-auto pb-1">
                      {entry.reply.products.map((product) => (
                        <div
                          key={product.id}
                          className="flex min-w-36 shrink-0 flex-col gap-1 rounded-lg bg-bg-secondary p-2.5"
                        >
                          <span className="truncate text-body-mini-medium text-text-primary">
                            {product.name}
                          </span>
                          <span className="text-body-mini-regular text-text-tertiary">
                            {product.subtitle}
                          </span>
                          <span className="pt-1 text-body-small-medium text-text-primary tabular-nums">
                            {product.price}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {entry.reply?.khqr ? (
                    <div className="flex w-full max-w-64 flex-col gap-1.5 rounded-lg bg-text-white p-3 text-text-black ring-1 ring-inset ring-border">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-body-mini-medium">KHQR</span>
                        <span className="text-body-regular-medium tabular-nums">
                          {entry.reply.khqr.amount}
                        </span>
                      </div>
                      <Separator />
                      <span className="text-body-mini-regular">
                        {entry.reply.khqr.merchantName}
                      </span>
                      <span className="font-mono text-body-mini-regular">
                        {entry.reply.khqr.accountId} ·{" "}
                        {entry.reply.khqr.reference}
                      </span>
                    </div>
                  ) : null}

                  {entry.reply?.quickReplies.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {entry.reply.quickReplies.map((qr) => (
                        <Button
                          key={qr}
                          type="button"
                          mode="secondary"
                          size="micro"
                          onClick={() => runSimulation(qr)}
                        >
                          {qr}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>

            <Separator />

            <form
              onSubmit={(e) => {
                e.preventDefault()
                runSimulation(simInput)
              }}
              className="flex items-end gap-2"
            >
              <div className="min-w-0 flex-1">
                <Input
                  size="small"
                  placeholder="Try /menu, /pay, price, or ម៉ឺនុយ"
                  value={simInput}
                  onChange={(e) => setSimInput(e.target.value)}
                />
              </div>
              <Button
                type="submit"
                mode="primary"
                size="small"
                iconStart={<HugeiconsIcon icon={SentIcon} strokeWidth={2} aria-hidden="true" />}
              >
                Send
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
