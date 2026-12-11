"use client"

import * as React from "react"
import {
  botUiConfigSchema,
  type BotMenuAction,
  type BotUiConfig,
} from "@hangbong/contracts"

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
import { useSerializedAutoSave } from "@/hooks/use-auto-save"
import { formatMoney, hasStorePermission } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Add01Icon,
  ArrowDownIcon,
  ArrowUpIcon,
  Copy01Icon,
  Delete02Icon,
  Link01Icon,
  Menu09Icon,
  SentIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons"

const MENU_ACTION_OPTIONS: { value: BotMenuAction; label: string }[] = [
  { value: "catalog", label: "Products" },
  { value: "wallet", label: "Add funds" },
  { value: "profile", label: "Profile" },
  { value: "orders", label: "Order history" },
  { value: "language", label: "Language" },
  { value: "transactions", label: "Transactions" },
  { value: "keys", label: "My keys" },
  { value: "support", label: "Support" },
  { value: "miniapp", label: "Open Mini App" },
]

const MENU_ACTION_LABELS: Record<BotMenuAction, string> = Object.fromEntries(
  MENU_ACTION_OPTIONS.map((opt) => [opt.value, opt.label])
) as Record<BotMenuAction, string>

type ChatPreviewScreen = "welcome" | "catalog" | "support" | "commands"
type EditorTab = "messages" | "keyboard" | "commands" | "catalog"

const PREVIEW_SCREEN_OPTIONS: { id: ChatPreviewScreen; label: string }[] = [
  { id: "welcome", label: "Welcome" },
  { id: "catalog", label: "Catalog" },
  { id: "support", label: "Support" },
  { id: "commands", label: "Commands" },
]

let nextClientRowId = 0
function createRowKey(): string {
  nextClientRowId += 1
  return `row-${nextClientRowId}`
}

export interface BotChatUiEditorProps {
  title?: string
  isKm?: boolean
  connectBotHref?: string
  onConnectBot?: () => void
  botLinkAction?: {
    copied: boolean
    onCopy: () => void
  }
}

export function BotChatUiEditor({
  title = "Chat bot",
  isKm = false,
  connectBotHref = "/settings/channels",
  onConnectBot,
  botLinkAction,
}: BotChatUiEditorProps) {
  const { activeStore, botUiConfig, storeStatus } = useHangBong()
  const serializedConfig = React.useMemo(
    () => JSON.stringify(botUiConfig),
    [botUiConfig]
  )
  if (storeStatus.loading) {
    return <DashboardCardsSkeleton label="Loading Chat bot" />
  }
  if (storeStatus.error && !activeStore.id) {
    return (
      <DashboardQueryError
        title="Could not load Chat bot"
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
      title={title}
      isKm={isKm}
      connectBotHref={connectBotHref}
      onConnectBot={onConnectBot}
      botLinkAction={botLinkAction}
    />
  )
}

function BotChatUiEditorInner({
  serializedConfig,
  title,
  isKm,
  connectBotHref,
  onConnectBot,
  botLinkAction,
}: {
  serializedConfig: string
  title: string
  isKm: boolean
  connectBotHref?: string
  onConnectBot?: () => void
  botLinkAction?: {
    copied: boolean
    onCopy: () => void
  }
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
  const [pageSizeInput, setPageSizeInput] = React.useState(
    String(botUiConfig.catalogPageSize)
  )
  const [saveStatus, setSaveStatus] = React.useState<
    "idle" | "saving" | "saved" | "invalid"
  >("idle")
  const latestDraftRef = React.useRef<BotUiConfig>(botUiConfig)
  const lastSyncedConfigRef = React.useRef(serializedConfig)
  const lastAttemptedRef = React.useRef(serializedConfig)
  const mountedRef = React.useRef(true)
  const saveResetTimerRef = React.useRef<number | null>(null)
  const autoSave = useSerializedAutoSave(550)
  const [menuKeys, setMenuKeys] = React.useState<string[]>(() =>
    botUiConfig.persistentMenu.map((_, idx) => `menu-init-${idx}`)
  )
  const [commandKeys, setCommandKeys] = React.useState<string[]>(() =>
    botUiConfig.commands.map((_, idx) => `cmd-init-${idx}`)
  )
  const menuInputRefs = React.useRef<Array<HTMLInputElement | null>>([])
  const addMenuButtonRef = React.useRef<HTMLButtonElement | null>(null)
  const commandInputRefs = React.useRef<Array<HTMLInputElement | null>>([])
  const addCommandButtonRef = React.useRef<HTMLButtonElement | null>(null)
  const [editorTab, setEditorTab] = React.useState<EditorTab>("messages")
  const [previewScreen, setPreviewScreen] =
    React.useState<ChatPreviewScreen>("welcome")

  React.useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (saveResetTimerRef.current !== null) {
        window.clearTimeout(saveResetTimerRef.current)
      }
    }
  }, [])

  const pageSizeValidRef = React.useRef(true)

  React.useEffect(() => {
    if (serializedConfig === lastSyncedConfigRef.current) return
    const prevSynced = lastSyncedConfigRef.current
    lastSyncedConfigRef.current = serializedConfig
    lastAttemptedRef.current = serializedConfig
    if (JSON.stringify(latestDraftRef.current) === prevSynced) {
      latestDraftRef.current = botUiConfig
      pageSizeValidRef.current = true
      setDraft(botUiConfig)
      setPageSizeInput(String(botUiConfig.catalogPageSize))
      setMenuKeys(botUiConfig.persistentMenu.map(() => createRowKey()))
      setCommandKeys(botUiConfig.commands.map(() => createRowKey()))
    }
  }, [botUiConfig, serializedConfig])

  const parsedPageSize = Number(pageSizeInput.trim())
  const pageSizeValid =
    pageSizeInput.trim().length > 0 &&
    Number.isInteger(parsedPageSize) &&
    parsedPageSize >= 1 &&
    parsedPageSize <= 20
  const pageSizeError = pageSizeValid
    ? undefined
    : isKm
      ? "បញ្ចូលចំនួនគត់ពី 1 ដល់ 20"
      : "Enter a whole number from 1 to 20"

  const welcomeEnError =
    draft.welcomeText.trim().length === 0
      ? isKm
        ? "សូមបញ្ចូលសារស្វាគមន៍"
        : "Enter a welcome message"
      : undefined
  const menuButtonTextError =
    draft.menuButtonText.trim().length === 0
      ? isKm
        ? "សូមបញ្ចូលអក្សរប៊ូតុងម៉ឺនុយ"
        : "Enter a menu button label"
      : undefined
  const inputPlaceholderError =
    draft.inputPlaceholder.trim().length === 0
      ? isKm
        ? "សូមបញ្ចូលអក្សរណែនាំក្នុងប្រអប់សារ"
        : "Enter a message box placeholder"
      : undefined

  const commitDraft = React.useCallback(
    async (targetDraft: BotUiConfig, hasPendingInvalidPageSize = false) => {
      if (hasPendingInvalidPageSize) {
        if (mountedRef.current) setSaveStatus("invalid")
        return
      }
      const parsed = botUiConfigSchema.safeParse(targetDraft)
      if (!parsed.success) {
        if (mountedRef.current) setSaveStatus("invalid")
        return
      }
      const nextSerialized = JSON.stringify(parsed.data)
      if (nextSerialized === lastAttemptedRef.current) {
        if (mountedRef.current) setSaveStatus("idle")
        return
      }
      const prevAttempted = lastAttemptedRef.current
      lastAttemptedRef.current = nextSerialized
      if (saveResetTimerRef.current !== null) {
        window.clearTimeout(saveResetTimerRef.current)
        saveResetTimerRef.current = null
      }
      if (mountedRef.current) setSaveStatus("saving")
      const ok = await updateStoreBotUiConfig(parsed.data, { quiet: true })
      if (ok) {
        lastSyncedConfigRef.current = nextSerialized
        if (mountedRef.current) {
          setSaveStatus("saved")
          saveResetTimerRef.current = window.setTimeout(() => {
            saveResetTimerRef.current = null
            if (mountedRef.current) setSaveStatus("idle")
          }, 2200)
        }
      } else {
        lastAttemptedRef.current = prevAttempted
        if (mountedRef.current) setSaveStatus("idle")
      }
    },
    [updateStoreBotUiConfig]
  )

  const applyDraftUpdate = React.useCallback(
    (
      updater: (prev: BotUiConfig) => BotUiConfig,
      mode: "schedule" | "flush" = "schedule"
    ) => {
      const next = updater(latestDraftRef.current)
      if (next === latestDraftRef.current) return
      latestDraftRef.current = next
      setDraft(next)
      if (mode === "flush") {
        autoSave.flush(() =>
          commitDraft(latestDraftRef.current, !pageSizeValidRef.current)
        )
      } else {
        autoSave.schedule(() =>
          commitDraft(latestDraftRef.current, !pageSizeValidRef.current)
        )
      }
    },
    [autoSave, commitDraft]
  )

  const flushPendingSave = React.useCallback(() => {
    autoSave.flush(() =>
      commitDraft(latestDraftRef.current, !pageSizeValidRef.current)
    )
  }, [autoSave, commitDraft])

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault()
      flushPendingSave()
    }
  }

  const updateMenuItem = (
    index: number,
    patch: Partial<{ label: string; action: BotMenuAction }>,
    mode: "schedule" | "flush" = "schedule"
  ) => {
    applyDraftUpdate(
      (prev) => ({
        ...prev,
        persistentMenu: prev.persistentMenu.map((item, idx) =>
          idx === index ? { ...item, ...patch } : item
        ),
      }),
      mode
    )
  }

  const moveMenuItem = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= latestDraftRef.current.persistentMenu.length) {
      return
    }
    setMenuKeys((prev) => {
      const next = [...prev]
      const current = next[index]
      const swapped = next[target]
      if (current === undefined || swapped === undefined) return prev
      next[index] = swapped
      next[target] = current
      return next
    })
    applyDraftUpdate((prev) => {
      const next = [...prev.persistentMenu]
      const current = next[index]!
      next[index] = next[target]!
      next[target] = current
      return { ...prev, persistentMenu: next }
    }, "flush")
  }

  const addMenuItem = () => {
    if (latestDraftRef.current.persistentMenu.length >= 8) return
    setMenuKeys((prev) => [...prev, createRowKey()])
    applyDraftUpdate(
      (prev) => ({
        ...prev,
        persistentMenu: [
          ...prev.persistentMenu,
          { label: "New button", action: "catalog" },
        ],
      }),
      "flush"
    )
  }

  const removeMenuItem = (index: number) => {
    if (latestDraftRef.current.persistentMenu.length <= 1) return
    const nextFocusIndex = Math.min(
      index,
      latestDraftRef.current.persistentMenu.length - 2
    )
    setMenuKeys((prev) => prev.filter((_, idx) => idx !== index))
    applyDraftUpdate(
      (prev) => ({
        ...prev,
        persistentMenu: prev.persistentMenu.filter((_, idx) => idx !== index),
      }),
      "flush"
    )
    window.requestAnimationFrame(() => {
      ;(
        menuInputRefs.current[nextFocusIndex] ?? addMenuButtonRef.current
      )?.focus()
    })
  }

  const updateCommand = (
    index: number,
    patch: Partial<{ command: string; description: string }>
  ) => {
    applyDraftUpdate((prev) => ({
      ...prev,
      commands: prev.commands.map((item, idx) =>
        idx === index ? { ...item, ...patch } : item
      ),
    }))
  }

  const addCommand = () => {
    if (latestDraftRef.current.commands.length >= 20) return
    setCommandKeys((prev) => [...prev, createRowKey()])
    applyDraftUpdate(
      (prev) => ({
        ...prev,
        commands: [
          ...prev.commands,
          {
            command: `cmd_${prev.commands.length + 1}`,
            description: "View store details",
          },
        ],
      }),
      "flush"
    )
  }

  const removeCommand = (index: number) => {
    if (latestDraftRef.current.commands.length <= 1) return
    const nextFocusIndex = Math.min(
      index,
      latestDraftRef.current.commands.length - 2
    )
    setCommandKeys((prev) => prev.filter((_, idx) => idx !== index))
    applyDraftUpdate(
      (prev) => ({
        ...prev,
        commands: prev.commands.filter((_, idx) => idx !== index),
      }),
      "flush"
    )
    window.requestAnimationFrame(() => {
      ;(
        commandInputRefs.current[nextFocusIndex] ?? addCommandButtonRef.current
      )?.focus()
    })
  }

  if (!canManageBot) {
    return (
      <div className="flex flex-1 items-center justify-center py-12">
        <EmptyState
          size="page"
          icon="lock"
          title={
            isKm
              ? "ឆាតបូតសម្រាប់ម្ចាស់ហាងប៉ុណ្ណោះ"
              : "Chat bot is owner-only"
          }
          description={
            isKm
              ? "មានតែម្ចាស់ហាងប៉ុណ្ណោះដែលអាចកែសម្រួលសារស្វាគមន៍ ប៊ូតុង និងពាក្យបញ្ជាឆាតបូត។ សុំឱ្យម្ចាស់ហាងធ្វើបច្ចុប្បន្នភាពជំនួស។"
              : "Ask the store owner to update chat bot welcome messages, keyboard buttons, and commands."
          }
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
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <h1
            className={cn(
              "min-w-0 wrap-anywhere text-title-mini-medium text-text-primary",
              isKm && "leading-relaxed"
            )}
          >
            {title}
          </h1>
          <Badge
            title={
              activeStore.botConnected
                ? activeStore.botUsername ||
                  (isKm ? "បានភ្ជាប់ bot" : "Bot connected")
                : isKm
                  ? "មិនទាន់ភ្ជាប់ bot"
                  : "No bot connected"
            }
            type={activeStore.botConnected ? "green" : "amber"}
            size="small"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            role="status"
            aria-live="polite"
            className={cn(
              "text-body-mini-medium transition-opacity duration-150 ease-out motion-reduce:transition-none",
              saveStatus === "invalid"
                ? "text-red-emphasis opacity-100"
                : saveStatus === "idle"
                  ? "text-text-secondary opacity-0"
                  : "text-text-secondary opacity-100"
            )}
          >
            {saveStatus === "saving"
              ? isKm
                ? "កំពុងរក្សាទុកការផ្លាស់ប្តូរ..."
                : "Saving changes…"
              : saveStatus === "saved"
                ? isKm
                  ? "បានរក្សាទុកការផ្លាស់ប្តូរ"
                  : "Changes saved"
                : saveStatus === "invalid"
                  ? isKm
                    ? "សូមកែប្រអប់ដែលមានបញ្ហាដើម្បីរក្សាទុក"
                    : "Fix highlighted fields to save"
                  : ""}
          </span>
          {!activeStore.botConnected && onConnectBot ? (
            <Button
              type="button"
              mode="primary"
              iconStart={
                <HugeiconsIcon icon={Link01Icon} strokeWidth={1.75} aria-hidden="true" />
              }
              onClick={onConnectBot}
            >
              {isKm ? "ភ្ជាប់ bot" : "Connect bot"}
            </Button>
          ) : !activeStore.botConnected && connectBotHref ? (
            <Button
              mode="primary"
              href={connectBotHref}
              iconStart={
                <HugeiconsIcon icon={Link01Icon} strokeWidth={1.75} aria-hidden="true" />
              }
            >
              {isKm ? "ភ្ជាប់ bot" : "Connect bot"}
            </Button>
          ) : null}
          {botLinkAction ? (
            <Button
              type="button"
              mode="ghost"
              iconStart={
                botLinkAction.copied ? (
                  <HugeiconsIcon icon={Tick02Icon} strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <HugeiconsIcon icon={Copy01Icon} strokeWidth={1.75} aria-hidden="true" />
                )
              }
              onClick={botLinkAction.onCopy}
            >
              {botLinkAction.copied
                ? isKm
                  ? "បានចម្លងតំណ bot"
                  : "Copied bot link"
                : isKm
                  ? "ចម្លងតំណ bot"
                  : "Copy bot link"}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        {/* Left Controls */}
        <div className="flex min-w-0 flex-col gap-4">
          <div className="@container min-w-0 rounded-xl border border-border-gray bg-bg-primary p-4">
            <Tabs.Root
              value={editorTab}
              onValueChange={(next) => {
                const tab = next as EditorTab
                setEditorTab(tab)
                if (tab === "commands") setPreviewScreen("commands")
                else if (tab === "catalog") setPreviewScreen("catalog")
                else if (tab === "messages") setPreviewScreen("welcome")
              }}
              className="gap-5"
            >
              <Tabs.List
                divider="bottom"
                aria-label={
                  isKm ? "ផ្នែកកែសម្រួលឆាតបូត" : "Chat bot sections"
                }
              >
                <Tabs.Trigger value="messages" className="h-10 shrink-0">
                  {isKm ? "សារ" : "Messages"}
                </Tabs.Trigger>
                <Tabs.Trigger value="keyboard" className="h-10 shrink-0">
                  {isKm ? "ក្តារចុច" : "Keyboard"}
                </Tabs.Trigger>
                <Tabs.Trigger value="commands" className="h-10 shrink-0">
                  {isKm ? "ពាក្យបញ្ជា" : "Commands"}
                </Tabs.Trigger>
                <Tabs.Trigger value="catalog" className="h-10 shrink-0">
                  {isKm ? "កាតាឡុក" : "Catalog"}
                </Tabs.Trigger>
              </Tabs.List>

              <Tabs.Content
                value="messages"
                className="mt-0 flex flex-col gap-6"
              >
                <section className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-body-small-medium text-text-primary">
                      {isKm ? "ភាសាឆ្លើយតបរបស់ Bot" : "Bot reply language"}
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
                            applyDraftUpdate(
                              (prev) => ({
                                ...prev,
                                language: next as BotUiConfig["language"],
                              }),
                              "flush"
                            )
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
                    <div className="flex flex-col gap-0.5">
                      <span className="text-body-small-medium text-text-primary">
                        {isKm ? "សារស្វាគមន៍" : "Welcome message"}
                      </span>
                      <span className="text-body-mini-regular text-text-secondary">
                        {isKm
                          ? "សារដំបូងដែលអតិថិជនឃើញពេលចុច /start"
                          : "First message customers see after tapping /start"}
                      </span>
                    </div>
                    <div className="flex flex-col gap-3">
                      {draft.language !== "km" ? (
                        <Textarea
                          id="bot-welcome-en"
                          label={
                            draft.language === "both" ? (
                              <span className="text-body-mini-medium text-text-secondary">
                                English
                              </span>
                            ) : undefined
                          }
                          aria-label={
                            draft.language === "both"
                              ? undefined
                              : "Welcome message (English)"
                          }
                          rows={3}
                          maxLength={1000}
                          error={Boolean(welcomeEnError)}
                          errorMessage={welcomeEnError}
                          value={draft.welcomeText}
                          onFocus={() => setPreviewScreen("welcome")}
                          onBlur={flushPendingSave}
                          onChange={(event) =>
                            applyDraftUpdate((prev) => ({
                              ...prev,
                              welcomeText: event.target.value,
                            }))
                          }
                        />
                      ) : null}
                      {draft.language !== "en" ? (
                        <Textarea
                          id="bot-welcome-km"
                          lang="km"
                          label={
                            draft.language === "both" ? (
                              <span className="text-body-mini-medium text-text-secondary">
                                Khmer
                              </span>
                            ) : undefined
                          }
                          aria-label={
                            draft.language === "both"
                              ? undefined
                              : "Welcome message (Khmer)"
                          }
                          rows={3}
                          maxLength={1000}
                          contentClassName="leading-relaxed"
                          value={draft.welcomeTextKm ?? ""}
                          onFocus={() => setPreviewScreen("welcome")}
                          onBlur={flushPendingSave}
                          onChange={(event) =>
                            applyDraftUpdate((prev) => ({
                              ...prev,
                              welcomeTextKm: event.target.value,
                            }))
                          }
                        />
                      ) : null}
                    </div>
                  </div>
                </section>

                <section className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="bot-support-text"
                      className="text-body-small-medium text-text-primary"
                    >
                      {isKm ? "សារឆ្លើយតបផ្នែកជំនួយ" : "Support reply"}
                    </label>
                    <Textarea
                      id="bot-support-text"
                      rows={2}
                      maxLength={500}
                      hint={
                        isKm
                          ? "ផ្ញើដោយស្វ័យប្រវត្តិនៅពេលអតិថិជនចុចប៊ូតុងជំនួយ"
                          : "Sent automatically when a customer taps Support"
                      }
                      value={draft.supportText ?? ""}
                      onFocus={() => setPreviewScreen("support")}
                      onBlur={flushPendingSave}
                      onChange={(event) =>
                        applyDraftUpdate((prev) => ({
                          ...prev,
                          supportText: event.target.value,
                        }))
                      }
                    />
                  </div>
                </section>
              </Tabs.Content>

              <Tabs.Content
                value="keyboard"
                className="mt-0 flex flex-col gap-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-body-small-medium text-text-primary tabular-nums">
                      {isKm
                        ? `ប៊ូតុងក្តារចុច (${draft.persistentMenu.length} / 8)`
                        : `Chat keyboard buttons (${draft.persistentMenu.length} / 8)`}
                    </span>
                    <span className="text-body-mini-regular text-text-secondary">
                      {isKm
                        ? "ប៊ូតុងរហ័សបង្ហាញនៅខាងក្រោមប្រអប់ផ្ញើសារក្នុង Telegram"
                        : "Shortcut buttons shown below the Telegram message box"}
                    </span>
                  </div>
                  {draft.persistentMenu.length < 8 ? (
                    <Button
                      ref={addMenuButtonRef}
                      type="button"
                      mode="secondary"
                      size="micro"
                      iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={1.75} aria-hidden="true" />}
                      onClick={addMenuItem}
                    >
                      {isKm ? "បន្ថែមប៊ូតុង" : "Add button"}
                    </Button>
                  ) : null}
                </div>

                <div className="hidden @md:grid @md:grid-cols-[minmax(0,1fr)_10rem_5.5rem] @md:items-center @md:gap-2 px-0.5 text-body-mini-medium text-text-secondary">
                  <span>{isKm ? "អក្សរប៊ូតុង" : "Button label"}</span>
                  <span>{isKm ? "សកម្មភាព" : "Action"}</span>
                  <span className="sr-only">Row actions</span>
                </div>

                <div className="flex flex-col gap-2.5">
                  {draft.persistentMenu.map((item, index) => {
                    const labelError =
                      item.label.trim().length === 0
                        ? isKm
                          ? "សូមបញ្ចូលអក្សរប៊ូតុង"
                          : "Enter a button label"
                        : undefined
                    const itemName = item.label.trim() || `button ${index + 1}`
                    return (
                    <div
                      key={menuKeys[index] ?? `menu-${index}`}
                      className="flex flex-col gap-2 @md:flex-row @md:items-start"
                    >
                      <div className="min-w-0 flex-1">
                        <Input
                          ref={(node) => {
                            menuInputRefs.current[index] = node
                          }}
                          aria-label={`Button ${index + 1} label`}
                          placeholder="Browse products"
                          maxLength={32}
                          error={Boolean(labelError)}
                          errorMessage={labelError}
                          value={item.label}
                          onBlur={flushPendingSave}
                          onKeyDown={handleInputKeyDown}
                          onChange={(event) =>
                            updateMenuItem(index, { label: event.target.value })
                          }
                        />
                      </div>
                      <div className="@md:w-40">
                        <Dropdown.Root>
                          <Dropdown.Trigger
                            buttonWithChevron
                            aria-label={`Button ${index + 1} action`}
                            className="w-full justify-between"
                          >
                            {MENU_ACTION_LABELS[item.action]}
                          </Dropdown.Trigger>
                          <Dropdown.Content align="start" size={184}>
                            <Dropdown.RadioGroup
                              value={item.action}
                              onValueChange={(value) =>
                                updateMenuItem(
                                  index,
                                  {
                                    action: value as BotMenuAction,
                                  },
                                  "flush"
                                )
                              }
                            >
                              {MENU_ACTION_OPTIONS.map((option) => (
                                <Dropdown.RadioItem
                                  key={option.value}
                                  value={option.value}
                                >
                                  {option.label}
                                </Dropdown.RadioItem>
                              ))}
                            </Dropdown.RadioGroup>
                          </Dropdown.Content>
                        </Dropdown.Root>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5 @md:pt-1">
                        <Button
                          type="button"
                          mode="ghost"
                          size="micro"
                          disabled={index === 0}
                          aria-label={`Move ${itemName} up`}
                          onClick={() => moveMenuItem(index, -1)}
                        >
                          <HugeiconsIcon icon={ArrowUpIcon} strokeWidth={1.75} aria-hidden="true" className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          mode="ghost"
                          size="micro"
                          disabled={index === draft.persistentMenu.length - 1}
                          aria-label={`Move ${itemName} down`}
                          onClick={() => moveMenuItem(index, 1)}
                        >
                          <HugeiconsIcon icon={ArrowDownIcon} strokeWidth={1.75} aria-hidden="true" className="size-3.5" />
                        </Button>
                        {draft.persistentMenu.length > 1 ? (
                          <Button
                            type="button"
                            mode="ghost"
                            size="micro"
                            className="ms-1"
                            aria-label={`Remove ${itemName}`}
                            onClick={() => removeMenuItem(index)}
                          >
                            <HugeiconsIcon icon={Delete02Icon} strokeWidth={1.75} aria-hidden="true" className="size-3.5" />
                          </Button>
                        ) : (
                          <span className="ms-1 inline-block size-6" aria-hidden="true" />
                        )}
                      </div>
                    </div>
                  )})}
                </div>
              </Tabs.Content>

              <Tabs.Content
                value="commands"
                className="mt-0 flex flex-col gap-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-body-small-medium text-text-primary tabular-nums">
                      {isKm
                        ? `ពាក្យបញ្ជាជជែក (${draft.commands.length} / 20)`
                        : `Chat commands (${draft.commands.length} / 20)`}
                    </span>
                    <span className="text-body-mini-regular text-text-secondary">
                      {isKm
                        ? "ផ្លូវកាត់ដែលអតិថិជនអាចជ្រើសពីម៉ឺនុយ / ក្នុង Telegram"
                        : "Shortcuts customers pick from the / menu in Telegram"}
                    </span>
                  </div>
                  {draft.commands.length < 20 ? (
                    <Button
                      ref={addCommandButtonRef}
                      type="button"
                      mode="secondary"
                      size="micro"
                      iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={1.75} aria-hidden="true" />}
                      onClick={addCommand}
                    >
                      {isKm ? "បន្ថែមពាក្យបញ្ជា" : "Add command"}
                    </Button>
                  ) : null}
                </div>

                <div className="hidden @md:grid @md:grid-cols-[9rem_minmax(0,1fr)_1.5rem] @md:items-center @md:gap-2 px-0.5 text-body-mini-medium text-text-secondary">
                  <span>{isKm ? "ពាក្យបញ្ជា" : "Command"}</span>
                  <span>{isKm ? "ការពិពណ៌នា" : "Description"}</span>
                  <span className="sr-only">Row actions</span>
                </div>

                <div className="flex flex-col gap-2.5">
                  {draft.commands.map((cmd, index) => {
                    const cmdSlugError =
                      !/^[a-z0-9_]{1,32}$/.test(cmd.command.trim())
                        ? isKm
                          ? "ប្រើអក្សរតូច a-z, លេខ 0-9 ឬ _"
                          : "Use 1–32 lowercase letters, numbers, or underscores"
                        : undefined
                    const cmdDescError =
                      cmd.description.trim().length === 0
                        ? isKm
                          ? "សូមបញ្ចូលការពិពណ៌នា"
                          : "Enter a description"
                        : undefined
                    const cmdLabel = cmd.command.trim()
                      ? `/${cmd.command.trim()}`
                      : `command ${index + 1}`
                    return (
                    <div
                      key={commandKeys[index] ?? `cmd-${index}`}
                      className="flex flex-col gap-2 @md:flex-row @md:items-start"
                    >
                      <div className="@md:w-36">
                        <Input
                          ref={(node) => {
                            commandInputRefs.current[index] = node
                          }}
                          aria-label={`Command ${index + 1}`}
                          placeholder="orders"
                          maxLength={32}
                          error={Boolean(cmdSlugError)}
                          errorMessage={cmdSlugError}
                          value={cmd.command}
                          onBlur={flushPendingSave}
                          onKeyDown={handleInputKeyDown}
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
                          aria-label={`Command ${index + 1} description`}
                          placeholder="View your recent orders"
                          maxLength={256}
                          error={Boolean(cmdDescError)}
                          errorMessage={cmdDescError}
                          value={cmd.description}
                          onBlur={flushPendingSave}
                          onKeyDown={handleInputKeyDown}
                          onChange={(event) =>
                            updateCommand(index, {
                              description: event.target.value,
                            })
                          }
                        />
                      </div>
                      {draft.commands.length > 1 ? (
                        <div className="shrink-0 @md:pt-1">
                          <Button
                            type="button"
                            mode="ghost"
                            size="micro"
                            aria-label={`Remove ${cmdLabel}`}
                            onClick={() => removeCommand(index)}
                          >
                            <HugeiconsIcon icon={Delete02Icon} strokeWidth={1.75} aria-hidden="true" className="size-3.5" />
                          </Button>
                        </div>
                      ) : (
                        <span className="hidden size-6 shrink-0 @md:inline-block" aria-hidden="true" />
                      )}
                    </div>
                  )})}
                </div>
              </Tabs.Content>

              <Tabs.Content
                value="catalog"
                className="mt-0 flex flex-col gap-6"
              >
                <section className="flex flex-col gap-3">
                  <div className="grid gap-3 @sm:grid-cols-2 @sm:items-start">
                    <Input
                      label={isKm ? "អក្សរប៊ូតុងម៉ឺនុយ" : "Menu button label"}
                      maxLength={30}
                      hint={
                        isKm
                          ? "ប៊ូតុងនៅជាប់ប្រអប់ផ្ញើសារ Telegram"
                          : "Button shown beside the Telegram message box"
                      }
                      error={Boolean(menuButtonTextError)}
                      errorMessage={menuButtonTextError}
                      value={draft.menuButtonText}
                      onBlur={flushPendingSave}
                      onKeyDown={handleInputKeyDown}
                      onChange={(event) =>
                        applyDraftUpdate((prev) => ({
                          ...prev,
                          menuButtonText: event.target.value,
                        }))
                      }
                    />
                    <Input
                      label={isKm ? "អក្សរណែនាំក្នុងប្រអប់សារ" : "Message box placeholder"}
                      maxLength={64}
                      hint={
                        isKm
                          ? "អក្សរស្រាលបង្ហាញមុនពេលអតិថិជនវាយសារ"
                          : "Ghost text shown before a customer types"
                      }
                      error={Boolean(inputPlaceholderError)}
                      errorMessage={inputPlaceholderError}
                      value={draft.inputPlaceholder}
                      onBlur={flushPendingSave}
                      onKeyDown={handleInputKeyDown}
                      onChange={(event) =>
                        applyDraftUpdate((prev) => ({
                          ...prev,
                          inputPlaceholder: event.target.value,
                        }))
                      }
                    />
                  </div>
                </section>

                <section className="flex flex-col gap-4">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-body-small-medium text-text-primary">
                        {isKm ? "ទម្រង់បង្ហាញទំនិញលំនាំដើម" : "Default product view"}
                      </span>
                      <span className="text-body-mini-regular text-text-secondary">
                        {isKm
                          ? "អតិថិជនអាចប្តូររវាងបញ្ជី និងរូបភាពក្នុងឆាត"
                          : "Customers can switch between list and photo cards in chat"}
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
                        className="w-full justify-between sm:w-auto sm:min-w-32 sm:shrink-0"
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
                              applyDraftUpdate(
                                (prev) => ({
                                  ...prev,
                                  catalogView: value,
                                }),
                                "flush"
                              )
                              setPreviewScreen("catalog")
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

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <label
                        htmlFor="bot-catalog-page-size"
                        className="text-body-small-medium text-text-primary"
                      >
                        {isKm ? "ទំនិញក្នុងមួយទំព័រ" : "Items per chat page"}
                      </label>
                      <span className="text-body-mini-regular text-text-secondary">
                        {isKm
                          ? "បង្ហាញពី 1 ដល់ 20 មុខក្នុងមួយទំព័រ (ទម្រង់រូបភាពអតិបរមា 10)"
                          : "Show 1 to 20 products per page in list view (up to 10 in image view)"}
                      </span>
                    </div>
                    <div className="w-full sm:w-28 sm:shrink-0">
                      <Input
                        id="bot-catalog-page-size"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={20}
                        error={!pageSizeValid}
                        errorMessage={pageSizeError}
                        value={pageSizeInput}
                        onFocus={() => setPreviewScreen("catalog")}
                        onBlur={flushPendingSave}
                        onKeyDown={handleInputKeyDown}
                        onChange={(event) => {
                          const raw = event.target.value
                          setPageSizeInput(raw)
                          const parsed = Number(raw.trim())
                          if (
                            raw.trim().length === 0 ||
                            !Number.isInteger(parsed) ||
                            parsed < 1 ||
                            parsed > 20
                          ) {
                            pageSizeValidRef.current = false
                            autoSave.clearTimer()
                            setSaveStatus("invalid")
                            return
                          }
                          pageSizeValidRef.current = true
                          applyDraftUpdate((prev) => ({
                            ...prev,
                            catalogPageSize: parsed,
                          }))
                        }}
                      />
                    </div>
                  </div>
                </section>
              </Tabs.Content>
            </Tabs.Root>
          </div>
        </div>

        {/* Right Live Telegram Chat Preview */}
        <section
          aria-labelledby="bot-live-preview-heading"
          className="mx-auto flex w-full max-w-sm flex-col gap-3 scroll-mt-16 lg:sticky lg:top-19"
        >
          <h2 id="bot-live-preview-heading" className="sr-only">
            {isKm ? "ការមើលជាមុន" : "Live preview"}
          </h2>
          <div
            role="group"
            aria-label="Preview screen"
            className="flex flex-wrap items-center gap-1"
          >
            {PREVIEW_SCREEN_OPTIONS.map((screen) => (
              <Button
                key={screen.id}
                type="button"
                size="micro"
                mode={previewScreen === screen.id ? "secondary" : "ghost"}
                aria-pressed={previewScreen === screen.id}
                onClick={() => setPreviewScreen(screen.id)}
              >
                {screen.label}
              </Button>
            ))}
          </div>

          <div className="flex w-full flex-col overflow-hidden rounded-2xl border border-border-gray bg-bg-base text-text-primary">
            {/* Telegram chat header */}
            <div className="flex items-center gap-2.5 border-b border-border-gray bg-bg-primary px-4 py-3">
              <StoreLogo
                src={activeStore.logoUrl}
                name={activeStore.name}
                size="md"
                className="rounded-full"
              />
              <div className="min-w-0 flex-1">
                <p className="wrap-break-word text-body-small-medium text-text-primary">
                  {activeStore.name}
                </p>
                <p className="wrap-break-word font-mono text-body-mini-regular text-text-tertiary">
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
            <div className="flex min-h-80 flex-col gap-3 bg-bg-secondary p-4">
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
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-body-small-medium text-text-primary">
                      {(draft.catalogView ?? "list") === "image"
                        ? "Image view"
                        : `Available products (${sampleProducts.length})`}
                    </span>
                    <span className="text-body-mini-regular text-text-secondary">
                      {(draft.catalogView ?? "list") === "image"
                        ? "Default: Image"
                        : "Default: List"}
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
                          <span className="min-w-0 wrap-break-word text-body-mini-medium text-text-primary">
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
                          <span className="rounded-md bg-bg-secondary px-2 py-1 text-center text-body-mini-medium text-text-primary">
                            Prev
                          </span>
                          <span className="rounded-md bg-blue-muted-fill px-2 py-1 text-center text-body-mini-medium text-blue-emphasis">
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
                              <span className="min-w-0 wrap-break-word text-body-mini-medium text-text-primary">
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
                              <span className="rounded-md bg-bg-secondary px-2 py-1 text-center text-body-mini-medium text-text-primary">
                                Add to cart
                              </span>
                              <span className="rounded-md bg-blue-muted-fill px-2 py-1 text-center text-body-mini-medium text-blue-emphasis">
                                Buy now
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )
                  ) : (
                    <span className="text-body-mini-regular text-text-secondary">
                      {isKm
                        ? "មិនទាន់មានទំនិញដាក់លក់ទេ។ ដាក់ផ្សាយទំនិញមួយដើម្បីមើលជាមុននៅទីនេះ។"
                        : "No active products yet. Publish a product to preview it here."}
                    </span>
                  )}
                </div>
              ) : null}

              {previewScreen === "commands" ? (
                <div className="flex flex-col gap-1 self-start rounded-xl border border-border-gray bg-bg-primary p-3">
                  {draft.commands.map((cmd, idx) => (
                    <div
                      key={commandKeys[idx] ?? `preview-cmd-${idx}`}
                      className="flex items-baseline gap-2 text-body-mini-regular"
                    >
                      <span className="font-mono text-blue-emphasis">
                        /{cmd.command || "command"}
                      </span>
                      <span className="wrap-break-word text-text-secondary">
                        {cmd.description}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            {/* Telegram composer bar */}
            <div className="flex items-center gap-2 border-t border-border-gray bg-bg-primary px-3 py-2">
              <Button
                type="button"
                mode="secondary"
                size="small"
                onClick={() =>
                  setPreviewScreen((prev) =>
                    prev === "commands" ? "welcome" : "commands"
                  )
                }
                iconStart={
                  <HugeiconsIcon icon={Menu09Icon} strokeWidth={2} aria-hidden="true" />
                }
                className="shrink-0"
              >
                {draft.menuButtonText || "Open shop"}
              </Button>
              <span className="min-w-0 flex-1 wrap-break-word text-body-mini-regular text-text-tertiary">
                {draft.inputPlaceholder || "Message the store"}
              </span>
              <HugeiconsIcon icon={SentIcon} strokeWidth={2} aria-hidden="true" className="size-4 shrink-0 text-text-tertiary" />
            </div>

            {/* Persistent reply keyboard */}
            <div className="grid grid-cols-2 gap-1.5 border-t border-border-gray bg-bg-secondary p-2">
              {draft.persistentMenu.map((item, index) => (
                <Button
                  key={menuKeys[index] ?? `preview-menu-${index}`}
                  type="button"
                  mode="secondary"
                  onClick={() => {
                    if (item.action === "catalog") setPreviewScreen("catalog")
                    else if (item.action === "support")
                      setPreviewScreen("support")
                    else setPreviewScreen("welcome")
                  }}
                  className="h-auto min-h-9 w-full whitespace-normal wrap-break-word py-2"
                >
                  {item.label || "Button"}
                </Button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
