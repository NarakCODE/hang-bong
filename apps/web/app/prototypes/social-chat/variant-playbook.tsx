"use client"

import * as React from "react"
import { PlayIcon } from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Card, CardContent } from "@workspace/ui/components/ui/card"
import { Input } from "@workspace/ui/components/ui/input"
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
  type JourneyStage,
  type MetaChannel,
  type SimulatedBotReply,
} from "./mock-data"
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon, ArrowUp01Icon, Add01Icon } from "@hugeicons/core-free-icons";

const STAGE_LABELS: Record<"all" | JourneyStage, string> = {
  all: "All stages",
  discovery: "Discovery & catalog",
  checkout: "Checkout & KHQR",
  support: "Store info & handoff",
}

export function VariantPlaybook() {
  const [channels, setChannels] =
    React.useState<ChannelAccount[]>(INITIAL_CHANNELS)
  const [rules, setRules] = React.useState<CommandRule[]>(INITIAL_RULES)
  const [stageFilter, setStageFilter] = React.useState<"all" | JourneyStage>(
    "all"
  )
  const [expandedId, setExpandedId] = React.useState<string | null>(
    INITIAL_RULES[0]!.id
  )

  const [tryChannel, setTryChannel] = React.useState<MetaChannel>("instagram")
  const [tryInput, setTryInput] = React.useState("/shop")
  const [tryResult, setTryResult] = React.useState<SimulatedBotReply | null>(
    () => simulateCommandReply("/shop", "instagram", INITIAL_RULES)
  )

  const [showAdd, setShowAdd] = React.useState(false)
  const [newCmd, setNewCmd] = React.useState("")
  const [newReply, setNewReply] = React.useState("")
  const [newStage, setNewStage] = React.useState<JourneyStage>("discovery")

  const visibleRules = React.useMemo(
    () =>
      stageFilter === "all"
        ? rules
        : rules.filter((r) => r.stage === stageFilter),
    [rules, stageFilter]
  )

  const runCommandPreview = (input: string) => {
    const trimmed = input.trim()
    if (!trimmed) return
    setTryInput(trimmed)
    setTryResult(simulateCommandReply(trimmed, tryChannel, rules))
  }

  const handleAddRule = (event: React.FormEvent) => {
    event.preventDefault()
    const cmd = newCmd.trim().startsWith("/")
      ? newCmd.trim().toLowerCase()
      : `/${newCmd.trim().toLowerCase()}`
    if (cmd.length < 2 || !newReply.trim()) {
      toast.warning({ heading: "Provide both a /command and reply copy" })
      return
    }
    const created: CommandRule = {
      id: `play-${Date.now()}`,
      command: cmd,
      aliases: [],
      channels: ["messenger", "instagram"],
      stage: newStage,
      replyType: "text",
      replyText: newReply.trim(),
      quickReplies: ["/menu", "/pay"],
      enabled: true,
      weeklyHits: 0,
      description: "Playbook automation rule",
    }
    setRules((prev) => [created, ...prev])
    setExpandedId(created.id)
    setShowAdd(false)
    setNewCmd("")
    setNewReply("")
    toast.success({ heading: `Added ${created.command} to playbook` })
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 md:p-8 starting:opacity-0 starting:translate-y-1 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none">
      <header className="flex flex-wrap items-baseline justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-title-small-medium text-text-primary">
            Facebook & Instagram automation playbook
          </h1>
          <p className="max-w-prose text-body-regular text-text-secondary">
            Since Meta DM lacks a Mini App canvas, map shopper /commands and post comments directly to product carousels, KHQR cards, and Quick Replies.
          </p>
        </div>
        <Button
          mode="primary"
          size="small"
          iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
          onClick={() => setShowAdd((prev) => !prev)}
        >
          Add /command
        </Button>
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        {channels
          .filter((ch) => ch.id !== "telegram")
          .map((ch) => (
            <Card
              key={ch.id}
              padding="sm"
              className="border border-border-gray bg-bg-primary shadow-none"
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-body-regular-medium text-text-primary">
                        {ch.label}
                      </span>
                      <Badge
                        title={ch.connected ? "Connected" : "Paused"}
                        type={ch.connected ? "green" : "amber"}
                        size="micro"
                      />
                    </div>
                    <span className="text-body-small-regular text-text-secondary">
                      {ch.handle} · {ch.externalId}
                    </span>
                  </div>
                  <Switch
                    color="green"
                    checked={ch.connected}
                    onCheckedChange={(checked) => {
                      setChannels((prev) =>
                        prev.map((item) =>
                          item.id === ch.id
                            ? { ...item, connected: checked }
                            : item
                        )
                      )
                      toast.success({
                        heading: checked
                          ? `${ch.label} enabled`
                          : `${ch.label} paused`,
                      })
                    }}
                    aria-label={`Connect ${ch.label}`}
                  />
                </div>

                <Separator />

                <div className="flex flex-wrap items-center justify-between gap-2 text-body-mini-regular text-text-secondary">
                  <span>
                    Comment-to-DM (&ldquo;price&rdquo;, &ldquo;/shop&rdquo;)
                  </span>
                  <Switch
                    size="sm"
                    checked={Boolean(ch.commentToDmEnabled)}
                    onCheckedChange={(checked) =>
                      setChannels((prev) =>
                        prev.map((item) =>
                          item.id === ch.id
                            ? { ...item, commentToDmEnabled: checked }
                            : item
                        )
                      )
                    }
                    aria-label={`Toggle Comment-to-DM for ${ch.label}`}
                  />
                </div>
              </div>
            </Card>
          ))}
      </div>

      {showAdd ? (
        <Card
          padding="sm"
          className="border border-border-gray bg-bg-primary shadow-none"
        >
          <form onSubmit={handleAddRule} className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Command"
                placeholder="/promo"
                value={newCmd}
                onChange={(e) => setNewCmd(e.target.value)}
              />
              <div className="flex flex-col gap-1.5">
                <span className="text-body-small-medium text-text-primary">
                  Journey stage
                </span>
                <Tabs.Root
                  value={newStage}
                  onValueChange={(v) => setNewStage(v as JourneyStage)}
                >
                  <Tabs.List className="flex-wrap border-b border-fill-quaternary">
                    <Tabs.Trigger value="discovery" className="h-9">
                      Discovery
                    </Tabs.Trigger>
                    <Tabs.Trigger value="checkout" className="h-9">
                      Checkout
                    </Tabs.Trigger>
                    <Tabs.Trigger value="support" className="h-9">
                      Support
                    </Tabs.Trigger>
                  </Tabs.List>
                </Tabs.Root>
              </div>
            </div>
            <Textarea
              label="Automated response"
              placeholder="Order 2 iced drinks today for free Phnom Penh delivery."
              value={newReply}
              onChange={(e) => setNewReply(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                mode="ghost"
                size="small"
                onClick={() => setShowAdd(false)}
              >
                Cancel
              </Button>
              <Button type="submit" mode="primary" size="small">
                Save to playbook
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      <Card
        padding="sm"
        className="border border-border-gray bg-bg-primary shadow-none"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-body-regular-medium text-text-primary">
              Try any shopper command
            </span>
            <Tabs.Root
              value={tryChannel}
              onValueChange={(v) => {
                const next = v as MetaChannel
                setTryChannel(next)
                setTryResult(simulateCommandReply(tryInput, next, rules))
              }}
            >
              <Tabs.List className="flex-wrap border-b border-fill-quaternary">
                <Tabs.Trigger value="instagram" className="h-9">
                  Instagram DM
                </Tabs.Trigger>
                <Tabs.Trigger value="messenger" className="h-9">
                  Messenger
                </Tabs.Trigger>
              </Tabs.List>
            </Tabs.Root>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              runCommandPreview(tryInput)
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <div className="min-w-52 flex-1">
              <Input
                size="small"
                value={tryInput}
                placeholder="Type /menu, /pay, /cart, price, or តម្លៃ"
                onChange={(e) => setTryInput(e.target.value)}
              />
            </div>
            <Button
              type="submit"
              mode="secondary"
              size="small"
              iconStart={<PlayIcon aria-hidden="true" />}
            >
              Run command
            </Button>
            {["/menu", "/pay", "តម្លៃ"].map((chip) => (
              <Button
                key={chip}
                type="button"
                mode="ghost"
                size="small"
                onClick={() => runCommandPreview(chip)}
              >
                {chip}
              </Button>
            ))}
          </form>

          {tryResult ? (
            <div className="flex flex-col gap-3 rounded-lg bg-bg-secondary p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  title={
                    tryResult.matchedCommand
                      ? `Matched ${tryResult.matchedCommand}`
                      : "Fallback reply"
                  }
                  type={tryResult.matchedCommand ? "blue" : "amber"}
                  size="micro"
                />
                <span className="text-body-mini-regular text-text-tertiary">
                  Delivered as{" "}
                  {tryChannel === "instagram"
                    ? "Instagram DM"
                    : "Facebook Messenger"}
                </span>
              </div>

              <p className="text-body-small-regular text-text-primary">
                {tryResult.text}
              </p>

              {tryResult.products ? (
                <div className="grid gap-2 sm:grid-cols-3">
                  {tryResult.products.map((product) => (
                    <div
                      key={product.id}
                      className="flex flex-col gap-0.5 rounded-lg bg-bg-primary p-3"
                    >
                      <span className="text-body-small-medium text-text-primary">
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

              {tryResult.khqr ? (
                <div className="flex w-full max-w-64 flex-col gap-1 rounded-lg bg-text-white p-3 text-text-black ring-1 ring-inset ring-border">
                  <div className="flex items-baseline justify-between">
                    <span className="text-body-mini-medium">Bakong KHQR</span>
                    <span className="text-body-small-medium tabular-nums">
                      {tryResult.khqr.amount}
                    </span>
                  </div>
                  <span className="font-mono text-body-mini-regular">
                    {tryResult.khqr.accountId} · {tryResult.khqr.reference}
                  </span>
                </div>
              ) : null}

              {tryResult.quickReplies.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-body-mini-regular text-text-tertiary">
                    Quick replies:
                  </span>
                  {tryResult.quickReplies.map((qr) => (
                    <Button
                      key={qr}
                      type="button"
                      mode="secondary"
                      size="micro"
                      onClick={() => runCommandPreview(qr)}
                    >
                      {qr}
                    </Button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </Card>

      <div className="flex flex-col gap-3">
        <Tabs.Root
          value={stageFilter}
          onValueChange={(v) => setStageFilter(v as "all" | JourneyStage)}
        >
          <Tabs.List className="flex-wrap border-b border-fill-quaternary">
            {(["all", "discovery", "checkout", "support"] as const).map(
              (stage) => (
                <Tabs.Trigger key={stage} value={stage} className="h-10">
                  {STAGE_LABELS[stage]}
                </Tabs.Trigger>
              )
            )}
          </Tabs.List>
        </Tabs.Root>

        <Card className="border border-border-gray bg-bg-primary shadow-none">
          <CardContent className="divide-y divide-border-gray p-0">
            {visibleRules.map((rule) => {
              const isExpanded = expandedId === rule.id
              return (
                <div key={rule.id} className="flex flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedId(isExpanded ? null : rule.id)
                      }
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="font-mono text-body-small-medium text-text-primary">
                        {rule.command}
                      </span>
                      <span className="hidden truncate text-body-small-regular text-text-secondary sm:inline">
                        {rule.description}
                      </span>
                    </button>

                    <div className="flex items-center gap-3">
                      <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                        {rule.weeklyHits} triggers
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
                        aria-label={`Toggle ${rule.command}`}
                      />
                      <button
                        type="button"
                        aria-label={
                          isExpanded ? "Collapse command" : "Expand command"
                        }
                        onClick={() =>
                          setExpandedId(isExpanded ? null : rule.id)
                        }
                        className="flex size-6 cursor-pointer items-center justify-center rounded-sm text-text-tertiary transition-colors duration-150 ease-out hover:bg-control-hover hover:text-text-primary"
                      >
                        {isExpanded ? (
                          <HugeiconsIcon icon={ArrowUp01Icon} strokeWidth={2} className="size-4" />
                        ) : (
                          <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} className="size-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isExpanded ? (
                    <div
                      className={cn(
                        "flex flex-col gap-3 bg-bg-secondary/60 px-4 py-3.5 starting:opacity-0 transition-opacity duration-200 ease-out motion-reduce:transition-none"
                      )}
                    >
                      <Textarea
                        label="Automated DM response"
                        value={rule.replyText}
                        onChange={(e) =>
                          setRules((prev) =>
                            prev.map((item) =>
                              item.id === rule.id
                                ? { ...item, replyText: e.target.value }
                                : item
                            )
                          )
                        }
                      />
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-body-mini-regular text-text-tertiary">
                          Aliases:{" "}
                          {rule.aliases.length > 0
                            ? rule.aliases.join(", ")
                            : "None"}
                        </span>
                        <div className="flex items-center gap-2">
                          <Button
                            mode="secondary"
                            size="small"
                            onClick={() => runCommandPreview(rule.command)}
                          >
                            Test above
                          </Button>
                          <Button
                            mode="primary"
                            size="small"
                            onClick={() =>
                              toast.success({
                                heading: `Saved ${rule.command}`,
                              })
                            }
                          >
                            Save
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              )
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
