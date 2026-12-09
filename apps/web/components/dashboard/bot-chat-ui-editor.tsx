"use client"

import * as React from "react"
import type { BotMenuAction, BotUiConfig } from "@hangbong/contracts"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { StoreLogo } from "@/components/brand/store-logo"
import {
  DashboardCardsSkeleton,
  DashboardInlineError,
  DashboardQueryError,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { formatMoney, hasStorePermission } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDownIcon, ArrowUpIcon, Menu09Icon, Add01Icon, SentIcon, Delete02Icon } from "@hugeicons/core-free-icons";

const MENU_ACTION_OPTIONS: { value: BotMenuAction; label: string }[] = [
  { value: "catalog", label: "Products" },
  { value: "wallet", label: "Add Funds" },
  { value: "profile", label: "Profile" },
  { value: "orders", label: "Order History" },
  { value: "language", label: "Language" },
  { value: "transactions", label: "Transactions" },
  { value: "keys", label: "My keys" },
  { value: "support", label: "Support" },
  { value: "miniapp", label: "Open Mini App" },
]

type ChatPreviewScreen = "welcome" | "catalog" | "support" | "commands"

export function BotChatUiEditor() {
  const { activeStore, botUiConfig, storeStatus } = useHangBong()
  const serializedConfig = React.useMemo(
    () => JSON.stringify(botUiConfig),
    [botUiConfig]
  )
  if (storeStatus.loading) {
    return <DashboardCardsSkeleton label="Loading Telegram chat shop" />
  }
  if (storeStatus.error && !activeStore.id) {
    return (
      <DashboardQueryError
        title="Could not load Telegram chat shop"
        message={storeStatus.error}
        onRetry={() => void storeStatus.retry()}
        retrying={storeStatus.refreshing}
      />
    )
  }
  return (
    <BotChatUiEditorInner
      key={activeStore.id}
      serializedConfig={serializedConfig}
    />
  )
}

function BotChatUiEditorInner({
  serializedConfig,
}: {
  serializedConfig: string
}) {
  const {
    activeStore,
    storeStatus,
    botUiConfig,
    role,
    currency,
    products,
    updateStoreBotUiConfig,
  } = useHangBong()

  const canManageBot = hasStorePermission(role, "settings:bot")
  const [draft, setDraft] = React.useState<BotUiConfig>(botUiConfig)
  const [saving, setSaving] = React.useState(false)
  const savingRef = React.useRef(false)
  const lastSyncedConfigRef = React.useRef(serializedConfig)
  const [previewDark, setPreviewDark] = React.useState(false)
  const [previewScreen, setPreviewScreen] =
    React.useState<ChatPreviewScreen>("welcome")

  React.useEffect(() => {
    if (serializedConfig === lastSyncedConfigRef.current) return
    const prevSynced = lastSyncedConfigRef.current
    lastSyncedConfigRef.current = serializedConfig
    setDraft((prev) => (JSON.stringify(prev) === prevSynced ? botUiConfig : prev))
  }, [botUiConfig, serializedConfig])

  const hasUnsavedChanges = React.useMemo(
    () => JSON.stringify(draft) !== serializedConfig,
    [draft, serializedConfig]
  )

  const handleSave = async () => {
    if (savingRef.current) return
    savingRef.current = true
    setSaving(true)
    try {
      await updateStoreBotUiConfig(draft)
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const updateMenuItem = (
    index: number,
    patch: Partial<{ label: string; action: BotMenuAction }>
  ) => {
    setDraft((prev) => ({
      ...prev,
      persistentMenu: prev.persistentMenu.map((item, idx) =>
        idx === index ? { ...item, ...patch } : item
      ),
    }))
  }

  const moveMenuItem = (index: number, direction: -1 | 1) => {
    setDraft((prev) => {
      const target = index + direction
      if (target < 0 || target >= prev.persistentMenu.length) return prev
      const next = [...prev.persistentMenu]
      const current = next[index]!
      next[index] = next[target]!
      next[target] = current
      return { ...prev, persistentMenu: next }
    })
  }

  const addMenuItem = () => {
    if (draft.persistentMenu.length >= 8) return
    setDraft((prev) => ({
      ...prev,
      persistentMenu: [
        ...prev.persistentMenu,
        { label: "New button", action: "catalog" },
      ],
    }))
  }

  const removeMenuItem = (index: number) => {
    if (draft.persistentMenu.length <= 1) return
    setDraft((prev) => ({
      ...prev,
      persistentMenu: prev.persistentMenu.filter((_, idx) => idx !== index),
    }))
  }

  const updateCommand = (
    index: number,
    patch: Partial<{ command: string; description: string }>
  ) => {
    setDraft((prev) => ({
      ...prev,
      commands: prev.commands.map((item, idx) =>
        idx === index ? { ...item, ...patch } : item
      ),
    }))
  }

  const addCommand = () => {
    if (draft.commands.length >= 20) return
    setDraft((prev) => ({
      ...prev,
      commands: [
        ...prev.commands,
        { command: `cmd_${prev.commands.length + 1}`, description: "Command" },
      ],
    }))
  }

  const removeCommand = (index: number) => {
    if (draft.commands.length <= 1) return
    setDraft((prev) => ({
      ...prev,
      commands: prev.commands.filter((_, idx) => idx !== index),
    }))
  }

  if (!canManageBot) {
    return (
      <div className="flex flex-1 items-center justify-center py-12">
        <EmptyState
          size="page"
          icon="lock"
          title="Bot chat UI is owner-only"
          description="Only the store owner can edit Telegram bot welcome messages, reply keyboard buttons, and slash commands."
        />
      </div>
    )
  }

  const previewWelcome =
    draft.language === "km"
      ? draft.welcomeTextKm?.trim() || draft.welcomeText
      : draft.language === "both" && draft.welcomeTextKm?.trim()
        ? `${draft.welcomeText}\n\n${draft.welcomeTextKm}`
        : draft.welcomeText

  const publishedProducts = products.filter((product) => product.active)
  const sampleProducts = publishedProducts.slice(
    0,
    Math.min(draft.catalogPageSize, 5)
  )

  return (
    <div className="flex flex-col gap-5">
      {storeStatus.error ? (
        <DashboardInlineError
          message={storeStatus.error}
          onRetry={() => void storeStatus.retry()}
          retrying={storeStatus.refreshing}
        />
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Badge
            title={
              activeStore.botConnected
                ? activeStore.botUsername || "Bot connected"
                : "Bot not connected"
            }
            type={activeStore.botConnected ? "green" : "amber"}
            size="small"
          />
          {hasUnsavedChanges ? (
            <span className="text-body-mini-regular text-text-secondary">
              Unsaved changes
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {hasUnsavedChanges ? (
            <Button
              type="button"
              mode="ghost"
              disabled={saving}
              onClick={() => setDraft(botUiConfig)}
            >
              Reset
            </Button>
          ) : null}
          <Button
            type="button"
            mode="primary"
            iconStart="check"
            disabled={!hasUnsavedChanges}
            loading={{ isLoading: saving }}
            onClick={() => void handleSave()}
          >
            Save and sync bot UI
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Controls */}
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-6">
          <div className="min-w-0 rounded-xl border border-border-gray bg-bg-primary p-4">
            <Tabs.Root defaultValue="messages" className="gap-4">
              <Tabs.List
                aria-label="Bot editor sections"
                className="border-b border-fill-quaternary"
              >
                <Tabs.Trigger value="messages" className="h-10">
                  Messages
                </Tabs.Trigger>
                <Tabs.Trigger value="keyboard" className="h-10">
                  Keyboard
                </Tabs.Trigger>
                <Tabs.Trigger value="commands" className="h-10">
                  Commands
                </Tabs.Trigger>
              </Tabs.List>

              <Tabs.Content
                value="messages"
                className="mt-0 flex flex-col gap-4"
              >
                <div className="flex flex-col gap-1.5">
                  <span className="text-body-small-medium text-text-primary">
                    Bot reply language
                  </span>
                  <Dropdown.Root>
                    <Dropdown.Trigger
                      fullSizeAndButtonWithChevronToTheRight
                      aria-label={`${
                        draft.language === "km"
                          ? "Khmer"
                          : draft.language === "both"
                            ? "Bilingual"
                            : "English"
                      } — bot reply language`}
                      className="w-full sm:w-56"
                    >
                      {draft.language === "km"
                        ? "Khmer"
                        : draft.language === "both"
                          ? "Bilingual"
                          : "English"}
                    </Dropdown.Trigger>
                    <Dropdown.Content fullWidth align="start">
                      <Dropdown.RadioGroup
                        value={draft.language}
                        onValueChange={(next) =>
                          setDraft((prev) => ({
                            ...prev,
                            language: next as BotUiConfig["language"],
                          }))
                        }
                      >
                        <Dropdown.RadioItem value="en">
                          English
                        </Dropdown.RadioItem>
                        <Dropdown.RadioItem value="km">
                          Khmer
                        </Dropdown.RadioItem>
                        <Dropdown.RadioItem value="both">
                          Bilingual
                        </Dropdown.RadioItem>
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown.Root>
                </div>

                <div className="flex flex-col gap-2">
                  <span className="text-body-small-medium text-text-primary">
                    Welcome message
                  </span>
                  <div className="flex flex-col gap-2.5">
                    <Textarea
                      id="bot-welcome-en"
                      label={
                        <span className="text-body-mini-medium text-text-secondary">
                          English
                        </span>
                      }
                      rows={3}
                      maxLength={1000}
                      value={draft.welcomeText}
                      onChange={(event) =>
                        setDraft((prev) => ({
                          ...prev,
                          welcomeText: event.target.value,
                        }))
                      }
                    />
                    <Textarea
                      id="bot-welcome-km"
                      label={
                        <span className="text-body-mini-medium text-text-secondary">
                          Khmer
                        </span>
                      }
                      rows={3}
                      maxLength={1000}
                      contentClassName="leading-relaxed"
                      value={draft.welcomeTextKm ?? ""}
                      onChange={(event) =>
                        setDraft((prev) => ({
                          ...prev,
                          welcomeTextKm: event.target.value,
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="bot-support-text"
                    className="text-body-small-medium text-text-primary"
                  >
                    Support reply text
                  </label>
                  <Textarea
                    id="bot-support-text"
                    rows={2}
                    maxLength={500}
                    value={draft.supportText ?? ""}
                    onChange={(event) =>
                      setDraft((prev) => ({
                        ...prev,
                        supportText: event.target.value,
                      }))
                    }
                  />
                </div>

                <Separator />

                <div className="grid gap-3 sm:grid-cols-2 sm:items-start">
                  <Input
                    label="Menu button text"
                    maxLength={30}
                    hint="Shown on Telegram chat menu button"
                    value={draft.menuButtonText}
                    onChange={(event) =>
                      setDraft((prev) => ({
                        ...prev,
                        menuButtonText: event.target.value,
                      }))
                    }
                  />
                  <Input
                    label="Input placeholder"
                    maxLength={64}
                    hint="Shown in Telegram message bar"
                    value={draft.inputPlaceholder}
                    onChange={(event) =>
                      setDraft((prev) => ({
                        ...prev,
                        inputPlaceholder: event.target.value,
                      }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-small-medium text-text-primary">
                      Default product view
                    </span>
                    <span className="text-body-mini-regular text-text-secondary">
                      Customers can switch between list and image view in chat
                    </span>
                  </div>
                  <Dropdown.Root>
                    <Dropdown.Trigger
                      buttonWithChevron
                      aria-label={`${
                        (draft.catalogView ?? "list") === "image"
                          ? "Image view"
                          : "List view"
                      } — default product view`}
                      className="min-w-28 shrink-0 justify-between"
                    >
                      {(draft.catalogView ?? "list") === "image"
                        ? "Image view"
                        : "List view"}
                    </Dropdown.Trigger>
                    <Dropdown.Content align="end" size={160}>
                      <Dropdown.RadioGroup
                        value={draft.catalogView ?? "list"}
                        onValueChange={(value) => {
                          if (value === "list" || value === "image") {
                            setDraft((prev) => ({
                              ...prev,
                              catalogView: value,
                            }))
                          }
                        }}
                      >
                        <Dropdown.RadioItem value="list">
                          List view
                        </Dropdown.RadioItem>
                        <Dropdown.RadioItem value="image">
                          Image view
                        </Dropdown.RadioItem>
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown.Root>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-col gap-0.5">
                    <label
                      htmlFor="bot-catalog-page-size"
                      className="text-body-small-medium text-text-primary"
                    >
                      Products per page
                    </label>
                    <span className="text-body-mini-regular text-text-secondary">
                      Number of products shown per chat page (1 to 20; image view shows up to 10)
                    </span>
                  </div>
                  <div className="w-24 shrink-0">
                    <Input
                      id="bot-catalog-page-size"
                      type="number"
                      min={1}
                      max={20}
                      value={String(draft.catalogPageSize)}
                      onChange={(event) => {
                        const parsed = Number.parseInt(event.target.value, 10)
                        if (Number.isNaN(parsed)) return
                        setDraft((prev) => ({
                          ...prev,
                          catalogPageSize: Math.max(1, Math.min(20, parsed)),
                        }))
                      }}
                    />
                  </div>
                </div>
              </Tabs.Content>

              <Tabs.Content
                value="keyboard"
                className="mt-0 flex flex-col gap-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-body-small-regular text-text-secondary">
                    Persistent reply keyboard buttons ({draft.persistentMenu.length} / 8)
                  </span>
                  {draft.persistentMenu.length < 8 ? (
                    <Button
                      type="button"
                      mode="secondary"
                      size="micro"
                      iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
                      onClick={addMenuItem}
                    >
                      Add button
                    </Button>
                  ) : null}
                </div>

                <div className="divide-y divide-border-gray">
                  {draft.persistentMenu.map((item, index) => (
                    <div
                      key={index}
                      className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-end"
                    >
                      <div className="min-w-0 flex-1">
                        <Input
                          label="Button label"
                          maxLength={32}
                          value={item.label}
                          onChange={(event) =>
                            updateMenuItem(index, { label: event.target.value })
                          }
                        />
                      </div>
                      <div className="flex flex-col gap-1.5 sm:w-40">
                        <label
                          htmlFor={`bot-action-${index}`}
                          className="text-body-small-medium text-text-primary"
                        >
                          Action
                        </label>
                        <select
                          id={`bot-action-${index}`}
                          value={item.action}
                          onChange={(event) =>
                            updateMenuItem(index, {
                              action: event.target.value as BotMenuAction,
                            })
                          }
                          className="h-8 rounded-md border border-border-gray bg-bg-primary px-2.5 text-body-small-regular text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {MENU_ACTION_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-center gap-1 pb-0.5">
                        <Button
                          type="button"
                          mode="ghost"
                          size="micro"
                          disabled={index === 0}
                          aria-label="Move button up"
                          onClick={() => moveMenuItem(index, -1)}
                        >
                          <HugeiconsIcon icon={ArrowUpIcon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          mode="ghost"
                          size="micro"
                          disabled={index === draft.persistentMenu.length - 1}
                          aria-label="Move button down"
                          onClick={() => moveMenuItem(index, 1)}
                        >
                          <HugeiconsIcon icon={ArrowDownIcon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                        </Button>
                        {draft.persistentMenu.length > 1 ? (
                          <Button
                            type="button"
                            mode="ghost"
                            size="micro"
                            aria-label="Remove button"
                            onClick={() => removeMenuItem(index)}
                          >
                            <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </Tabs.Content>

              <Tabs.Content
                value="commands"
                className="mt-0 flex flex-col gap-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-body-small-regular text-text-secondary">
                    Slash commands synced to Telegram ({draft.commands.length} / 20)
                  </span>
                  {draft.commands.length < 20 ? (
                    <Button
                      type="button"
                      mode="secondary"
                      size="micro"
                      iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
                      onClick={addCommand}
                    >
                      Add command
                    </Button>
                  ) : null}
                </div>

                <div className="divide-y divide-border-gray">
                  {draft.commands.map((cmd, index) => (
                    <div
                      key={index}
                      className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-end"
                    >
                      <div className="sm:w-36">
                        <Input
                          label="Command"
                          maxLength={32}
                          value={cmd.command}
                          onChange={(event) =>
                            updateCommand(index, {
                              command: event.target.value
                                .toLowerCase()
                                .replace(/[^a-z0-9_]/g, ""),
                            })
                          }
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <Input
                          label="Description"
                          maxLength={256}
                          value={cmd.description}
                          onChange={(event) =>
                            updateCommand(index, {
                              description: event.target.value,
                            })
                          }
                        />
                      </div>
                      {draft.commands.length > 1 ? (
                        <div className="pb-0.5">
                          <Button
                            type="button"
                            mode="ghost"
                            size="micro"
                            aria-label="Remove command"
                            onClick={() => removeCommand(index)}
                          >
                            <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </Tabs.Content>
            </Tabs.Root>
          </div>
        </div>

        {/* Right Live Telegram Chat Preview */}
        <div className="flex min-w-0 flex-col gap-3 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <span className="text-body-small-medium text-text-primary">
              Live Telegram chat preview
            </span>
            <Tabs.Root
              value={previewDark ? "dark" : "light"}
              onValueChange={(next) => setPreviewDark(next === "dark")}
            >
              <Tabs.List
                aria-label="Preview theme"
                className="w-fit border-b border-fill-quaternary"
              >
                <Tabs.Trigger value="light" className="h-9">
                  Light
                </Tabs.Trigger>
                <Tabs.Trigger value="dark" className="h-9">
                  Dark
                </Tabs.Trigger>
              </Tabs.List>
            </Tabs.Root>
          </div>

          <div
            className={cn(
              "mx-auto flex w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-border-gray bg-bg-base text-text-primary",
              previewDark && "dark"
            )}
          >
            {/* Telegram chat header */}
            <div className="flex items-center gap-2.5 border-b border-border-gray bg-bg-primary px-4 py-3">
              <StoreLogo
                src={activeStore.logoUrl}
                name={activeStore.name}
                size="md"
                className="rounded-full"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-body-small-medium text-text-primary">
                  {activeStore.name}
                </p>
                <p className="truncate font-mono text-body-micro-regular text-text-tertiary">
                  {activeStore.botUsername || "@your_store_bot"} · bot
                </p>
              </div>
              <Button
                type="button"
                mode="ghost"
                size="micro"
                onClick={() => setPreviewScreen("welcome")}
              >
                /start
              </Button>
            </div>

            {/* Chat message area */}
            <div className="flex min-h-80 flex-col gap-3 bg-bg-secondary/50 p-4">
              <div className="self-end rounded-xl bg-blue-muted-fill px-3 py-2 text-body-small-regular text-blue-emphasis">
                {previewScreen === "catalog"
                  ? "/products"
                  : previewScreen === "support"
                    ? "Support"
                    : previewScreen === "commands"
                      ? "/"
                      : "/start"}
              </div>

              {previewScreen === "welcome" ? (
                <div className="max-w-prose self-start whitespace-pre-line rounded-xl border border-border-gray bg-bg-primary px-3.5 py-2.5 text-body-small-regular leading-relaxed text-text-primary">
                  {previewWelcome}
                </div>
              ) : null}

              {previewScreen === "support" ? (
                <div className="max-w-prose self-start whitespace-pre-line rounded-xl border border-border-gray bg-bg-primary px-3.5 py-2.5 text-body-small-regular leading-relaxed text-text-primary">
                  {draft.supportText?.trim() ||
                    "Send a message here and the store will reply in this chat."}
                </div>
              ) : null}

              {previewScreen === "catalog" ? (
                <div className="flex flex-col gap-2 self-start rounded-xl border border-border-gray bg-bg-primary p-3 text-body-small-regular text-text-primary">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-body-small-medium text-text-primary">
                      {(draft.catalogView ?? "list") === "image"
                        ? "Image view"
                        : `Available products (${sampleProducts.length})`}
                    </span>
                    <span className="rounded-full bg-bg-secondary px-2 py-0.5 text-body-micro-medium text-text-secondary">
                      {(draft.catalogView ?? "list") === "image"
                        ? "List view"
                        : "Image view"}
                    </span>
                  </div>
                  {sampleProducts.length > 0 ? (
                    (draft.catalogView ?? "list") === "image" ? (
                      <div className="flex flex-col gap-2">
                        <div className="flex aspect-video items-center justify-center rounded-lg border border-border-gray bg-bg-secondary text-body-mini-regular text-text-tertiary">
                          {Math.min(draft.catalogPageSize, 10, publishedProducts.length) > 1
                            ? `Product photos (1–${Math.min(draft.catalogPageSize, 10, publishedProducts.length)} / ${publishedProducts.length})`
                            : `Product photo (1 / ${publishedProducts.length})`}
                        </div>
                        <div className="flex items-baseline justify-between gap-3 text-body-mini-regular">
                          <span className="truncate text-body-mini-medium text-text-primary">
                            {sampleProducts[0]!.name}
                          </span>
                          <span className="shrink-0 tabular-nums text-text-secondary">
                            {formatMoney(
                              sampleProducts[0]!.variants[0]?.priceMinor ?? 0,
                              currency
                            )}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <span className="rounded-md bg-bg-secondary px-2 py-1 text-center text-body-micro-medium text-text-primary">
                            Prev
                          </span>
                          <span className="rounded-md bg-blue-muted-fill px-2 py-1 text-center text-body-micro-medium text-blue-emphasis">
                            Next
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="divide-y divide-border-gray">
                        {sampleProducts.map((product) => (
                          <div
                            key={product.id}
                            className="flex flex-col gap-1.5 py-2 first:pt-0 last:pb-0 text-body-mini-regular"
                          >
                            <div className="flex items-baseline justify-between gap-3">
                              <span className="truncate text-body-mini-medium text-text-primary">
                                {product.name}
                              </span>
                              <span className="shrink-0 tabular-nums text-text-secondary">
                                {formatMoney(
                                  product.variants[0]?.priceMinor ?? 0,
                                  currency
                                )}
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-1.5">
                              <span className="rounded-md bg-bg-secondary px-2 py-1 text-center text-body-micro-medium text-text-primary">
                                Add to cart
                              </span>
                              <span className="rounded-md bg-blue-muted-fill px-2 py-1 text-center text-body-micro-medium text-blue-emphasis">
                                Buy now
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )
                  ) : (
                    <span className="text-body-mini-regular text-text-secondary">
                      No published products yet. Publish products in your store
                      to show them in Telegram chat.
                    </span>
                  )}
                </div>
              ) : null}

              {previewScreen === "commands" ? (
                <div className="flex flex-col gap-1 self-start rounded-xl border border-border-gray bg-bg-primary p-3">
                  {draft.commands.map((cmd, idx) => (
                    <div
                      key={idx}
                      className="flex items-baseline gap-2 text-body-mini-regular"
                    >
                      <span className="font-mono text-blue-emphasis">
                        /{cmd.command || "command"}
                      </span>
                      <span className="text-text-secondary">
                        {cmd.description}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            {/* Telegram composer bar */}
            <div className="flex items-center gap-2 border-t border-border-gray bg-bg-primary px-3 py-2">
              <button
                type="button"
                onClick={() =>
                  setPreviewScreen((prev) =>
                    prev === "commands" ? "welcome" : "commands"
                  )
                }
                className="flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-blue-muted-fill px-2.5 text-body-micro-medium text-blue-emphasis transition-colors duration-150 ease-out"
              >
                <HugeiconsIcon icon={Menu09Icon} strokeWidth={2} aria-hidden="true" className="size-3" />
                <span>{draft.menuButtonText || "Open shop"}</span>
              </button>
              <span className="min-w-0 flex-1 truncate text-body-mini-regular text-text-tertiary">
                {draft.inputPlaceholder || "Message the store"}
              </span>
              <HugeiconsIcon icon={SentIcon} strokeWidth={2} aria-hidden="true" className="size-4 shrink-0 text-text-tertiary" />
            </div>

            {/* Persistent reply keyboard */}
            <div className="grid grid-cols-2 gap-1.5 border-t border-border-gray bg-bg-secondary p-2">
              {draft.persistentMenu.map((item, index) => (
                <button
                  key={index}
                  type="button"
                  onClick={() => {
                    if (item.action === "catalog") setPreviewScreen("catalog")
                    else if (item.action === "support")
                      setPreviewScreen("support")
                    else setPreviewScreen("welcome")
                  }}
                  className="cursor-pointer truncate rounded-lg border border-border-gray bg-bg-primary px-2.5 py-2 text-center text-body-mini-medium text-text-primary transition-colors duration-150 ease-out hover:bg-control-hover"
                >
                  {item.label || "Button"}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
