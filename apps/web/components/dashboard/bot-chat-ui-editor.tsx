"use client"

import * as React from "react"
import {
  botUiConfigSchema,
  layoutBotMenuRows,
  sanitizeBotUiConfig,
  type BotMenuAction,
  type BotMenuItem,
  type BotMenuSpan,
  type BotUiConfig,
} from "@hangbong/contracts"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { useIsMobile } from "@workspace/ui/hooks/use-mobile"
import { StoreLogo } from "@/components/brand/store-logo"
import {
  BotActionSelect,
  BotButtonEditorDrawer,
  BotButtonEditorPopover,
} from "@/components/dashboard/bot-button-editor-popover"
import {
  BOT_MENU_ACTION_META,
  containsKhmer,
  getEffectiveSpan,
  getMenuItemIssues,
  hasMenuItemIssues,
  isMenuItemValid,
  sanitizeMenuItemForAction,
} from "@/components/dashboard/bot-menu-editor-helpers"
import {
  DashboardCardsSkeleton,
  DashboardInlineError,
  DashboardQueryError,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { formatMoney, hasStorePermission } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Add01Icon,
  Alert02Icon,
  ArrowDownIcon,
  ArrowUpIcon,
  Copy01Icon,
  Delete02Icon,
  Edit02Icon,
  Link01Icon,
  Menu09Icon,
  PlayIcon,
  SentIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons"

type ChatPreviewScreen = "welcome" | "catalog" | "support" | "commands"
type PreviewInteractionMode = "edit" | "test"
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
  const cleanBotUiConfig = React.useMemo(
    () => sanitizeBotUiConfig(botUiConfig),
    [botUiConfig]
  )
  const serializedConfig = React.useMemo(
    () => JSON.stringify(cleanBotUiConfig),
    [cleanBotUiConfig]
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
      botUiConfig={cleanBotUiConfig}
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
  botUiConfig,
  serializedConfig,
  title,
  isKm,
  connectBotHref,
  onConnectBot,
  botLinkAction,
}: {
  botUiConfig: BotUiConfig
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
    role,
    currency,
    products,
    updateStoreBotUiConfig,
  } = useHangBong()

  const isMobile = useIsMobile()
  const canManageBot = hasStorePermission(role, "settings:bot")
  const [draft, setDraft] = React.useState<BotUiConfig>(botUiConfig)
  const [pageSizeInput, setPageSizeInput] = React.useState(
    String(botUiConfig.catalogPageSize)
  )
  const [saveStatus, setSaveStatus] = React.useState<"idle" | "saving" | "saved">(
    "idle"
  )
  const latestDraftRef = React.useRef<BotUiConfig>(botUiConfig)
  const lastSyncedConfigRef = React.useRef(serializedConfig)
  const savingRef = React.useRef(false)
  const mountedRef = React.useRef(true)
  const saveResetTimerRef = React.useRef<number | null>(null)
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
  const [previewMode, setPreviewMode] =
    React.useState<PreviewInteractionMode>("edit")
  const [editingIndex, setEditingIndex] = React.useState<number | null>(null)
  const [editingAnchor, setEditingAnchor] = React.useState<"inline" | "reply">(
    "inline"
  )
  const [editSnapshot, setEditSnapshot] = React.useState<{
    index: number
    item: BotMenuItem
  } | null>(null)
  const editSnapshotRef = React.useRef<{
    index: number
    item: BotMenuItem
  } | null>(null)
  const updateEditSnapshot = React.useCallback(
    (next: { index: number; item: BotMenuItem } | null) => {
      editSnapshotRef.current = next
      setEditSnapshot(next)
    },
    []
  )
  const [simulatedMessage, setSimulatedMessage] = React.useState<{
    label: string
    title: string
    body: string
    meta?: string
  } | null>(null)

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
    if (JSON.stringify(latestDraftRef.current) === prevSynced) {
      latestDraftRef.current = botUiConfig
      pageSizeValidRef.current = true
      updateEditSnapshot(null)
      setEditingIndex(null)
      setDraft(botUiConfig)
      setPageSizeInput(String(botUiConfig.catalogPageSize))
      setMenuKeys(botUiConfig.persistentMenu.map(() => createRowKey()))
      setCommandKeys(botUiConfig.commands.map(() => createRowKey()))
    }
  }, [botUiConfig, serializedConfig, updateEditSnapshot])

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

  const isDirty = !pageSizeValid || JSON.stringify(draft) !== serializedConfig
  const parsedDraft = React.useMemo(
    () => botUiConfigSchema.safeParse(draft),
    [draft]
  )
  const isDraftValid = pageSizeValid && parsedDraft.success

  const applyDraftUpdate = React.useCallback(
    (updater: (prev: BotUiConfig) => BotUiConfig) => {
      const next = updater(latestDraftRef.current)
      if (next === latestDraftRef.current) return
      latestDraftRef.current = next
      setDraft(next)
      if (saveResetTimerRef.current !== null) {
        window.clearTimeout(saveResetTimerRef.current)
        saveResetTimerRef.current = null
      }
      setSaveStatus((prev) => (prev === "saved" ? "idle" : prev))
    },
    []
  )

  const handleSave = React.useCallback(async () => {
    if (!pageSizeValidRef.current || savingRef.current) return
    const current = latestDraftRef.current
    if (JSON.stringify(current) === serializedConfig) return
    const parsed = botUiConfigSchema.safeParse(current)
    if (!parsed.success) return

    savingRef.current = true
    if (saveResetTimerRef.current !== null) {
      window.clearTimeout(saveResetTimerRef.current)
      saveResetTimerRef.current = null
    }
    if (mountedRef.current) setSaveStatus("saving")
    try {
      const ok = await updateStoreBotUiConfig(parsed.data)
      if (ok) {
        const savedSerialized = JSON.stringify(parsed.data)
        lastSyncedConfigRef.current = savedSerialized
        latestDraftRef.current = parsed.data
        if (mountedRef.current) {
          setDraft(parsed.data)
          setPageSizeInput(String(parsed.data.catalogPageSize))
          setSaveStatus("saved")
          saveResetTimerRef.current = window.setTimeout(() => {
            saveResetTimerRef.current = null
            if (mountedRef.current) setSaveStatus("idle")
          }, 2200)
        }
      } else if (mountedRef.current) {
        setSaveStatus("idle")
      }
    } finally {
      savingRef.current = false
    }
  }, [serializedConfig, updateStoreBotUiConfig])

  const handleDiscard = React.useCallback(() => {
    if (savingRef.current) return
    if (saveResetTimerRef.current !== null) {
      window.clearTimeout(saveResetTimerRef.current)
      saveResetTimerRef.current = null
    }
    latestDraftRef.current = botUiConfig
    pageSizeValidRef.current = true
    updateEditSnapshot(null)
    setEditingIndex(null)
    setSimulatedMessage(null)
    setDraft(botUiConfig)
    setPageSizeInput(String(botUiConfig.catalogPageSize))
    setMenuKeys(botUiConfig.persistentMenu.map(() => createRowKey()))
    setCommandKeys(botUiConfig.commands.map(() => createRowKey()))
    setSaveStatus("idle")
  }, [botUiConfig, updateEditSnapshot])

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        event.key.toLowerCase() === "s"
      ) {
        event.preventDefault()
        void handleSave()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [handleSave])

  const updateMenuItem = (
    index: number,
    patch: Partial<
      Pick<BotMenuItem, "label" | "action" | "span" | "replyText" | "url">
    >
  ) => {
    applyDraftUpdate((prev) => ({
      ...prev,
      persistentMenu: prev.persistentMenu.map((item, idx) =>
        idx === index ? { ...item, ...patch } : item
      ),
    }))
  }

  const changeMenuItemAction = (index: number, nextAction: BotMenuAction) => {
    applyDraftUpdate((prev) => ({
      ...prev,
      persistentMenu: prev.persistentMenu.map((item, idx) =>
        idx === index ? sanitizeMenuItemForAction(item, nextAction) : item
      ),
    }))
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
    setEditingIndex((prev) =>
      prev === index ? target : prev === target ? index : prev
    )
    if (editSnapshotRef.current) {
      if (editSnapshotRef.current.index === index) {
        updateEditSnapshot({ ...editSnapshotRef.current, index: target })
      } else if (editSnapshotRef.current.index === target) {
        updateEditSnapshot({ ...editSnapshotRef.current, index })
      }
    }
    applyDraftUpdate((prev) => {
      const next = [...prev.persistentMenu]
      const current = next[index]!
      next[index] = next[target]!
      next[target] = current
      return { ...prev, persistentMenu: next }
    })
  }

  const addMenuItem = (openEditorAfterAdd = false) => {
    if (latestDraftRef.current.persistentMenu.length >= 8) return
    const nextIndex = latestDraftRef.current.persistentMenu.length
    const newItem: BotMenuItem = {
      label: isKm ? "ប៊ូតុងថ្មី" : "New button",
      action: "catalog",
      span: "half",
    }
    setMenuKeys((prev) => [...prev, createRowKey()])
    applyDraftUpdate((prev) => ({
      ...prev,
      persistentMenu: [...prev.persistentMenu, newItem],
    }))
    if (openEditorAfterAdd) {
      setPreviewScreen("welcome")
      setPreviewMode("edit")
      setSimulatedMessage(null)
      window.requestAnimationFrame(() => {
        updateEditSnapshot({ index: nextIndex, item: { ...newItem } })
        setEditingAnchor("inline")
        setEditingIndex(nextIndex)
      })
    }
  }

  const removeMenuItem = (index: number, fromContextualEditor = false) => {
    if (latestDraftRef.current.persistentMenu.length <= 1) return
    const nextFocusIndex = Math.min(
      index,
      latestDraftRef.current.persistentMenu.length - 2
    )
    if (editingIndex === index) {
      updateEditSnapshot(null)
      setEditingIndex(null)
    } else if (editingIndex !== null && index < editingIndex) {
      setEditingIndex((prev) => (prev !== null ? prev - 1 : null))
      if (editSnapshotRef.current && editSnapshotRef.current.index > index) {
        updateEditSnapshot({
          ...editSnapshotRef.current,
          index: editSnapshotRef.current.index - 1,
        })
      }
    }
    setMenuKeys((prev) => prev.filter((_, idx) => idx !== index))
    applyDraftUpdate((prev) => ({
      ...prev,
      persistentMenu: prev.persistentMenu.filter((_, idx) => idx !== index),
    }))
    if (!fromContextualEditor) {
      window.requestAnimationFrame(() => {
        ;(
          menuInputRefs.current[nextFocusIndex] ?? addMenuButtonRef.current
        )?.focus()
      })
    }
  }

  const openButtonEditor = (
    index: number,
    anchor: "inline" | "reply" = "inline"
  ) => {
    const target = latestDraftRef.current.persistentMenu[index]
    if (!target) return
    updateEditSnapshot({ index, item: { ...target } })
    setPreviewMode("edit")
    setSimulatedMessage(null)
    if (anchor === "inline") {
      setPreviewScreen("welcome")
    }
    setEditingAnchor(anchor)
    setEditingIndex(index)
  }

  const canUndoEditing = (index: number): boolean => {
    const current = draft.persistentMenu[index]
    if (!editSnapshot || editSnapshot.index !== index || !current) return false
    return JSON.stringify(editSnapshot.item) !== JSON.stringify(current)
  }

  const closeAndValidateEditor = (targetIndex: number | null) => {
    if (targetIndex === null) {
      updateEditSnapshot(null)
      setEditingIndex(null)
      return
    }
    const current = latestDraftRef.current.persistentMenu[targetIndex]
    const snap = editSnapshotRef.current
    if (
      current &&
      !isMenuItemValid(current) &&
      snap &&
      snap.index === targetIndex &&
      isMenuItemValid(snap.item)
    ) {
      applyDraftUpdate((prev) => ({
        ...prev,
        persistentMenu: prev.persistentMenu.map((it, idx) =>
          idx === targetIndex ? snap.item : it
        ),
      }))
    }
    updateEditSnapshot(null)
    setEditingIndex(null)
  }

  const handleEditorOpenChange = (
    index: number,
    anchor: "inline" | "reply",
    nextOpen: boolean
  ) => {
    if (nextOpen) {
      openButtonEditor(index, anchor)
      return
    }
    closeAndValidateEditor(index)
  }

  const handleRevertEditing = () => {
    const snap = editSnapshotRef.current
    if (!snap) return
    applyDraftUpdate((prev) => ({
      ...prev,
      persistentMenu: prev.persistentMenu.map((it, idx) =>
        idx === snap.index ? snap.item : it
      ),
    }))
  }

  const handleDoneEditing = () => {
    if (editingIndex === null) return
    const current = latestDraftRef.current.persistentMenu[editingIndex]
    if (current && !isMenuItemValid(current)) return
    updateEditSnapshot(null)
    setEditingIndex(null)
  }

  const handlePreviewModeChange = (next: PreviewInteractionMode) => {
    if (next === previewMode) return
    if (editingIndex !== null) {
      closeAndValidateEditor(editingIndex)
    }
    setSimulatedMessage(null)
    setPreviewMode(next)
  }

  const simulateButtonTap = (item: BotMenuItem) => {
    const label = item.label.trim() || (isKm ? "ប៊ូតុង" : "Button")
    if (item.action === "catalog") {
      setPreviewScreen("catalog")
      setSimulatedMessage(null)
      return
    }
    if (item.action === "support") {
      setPreviewScreen("support")
      setSimulatedMessage(null)
      return
    }
    setPreviewScreen("welcome")
    if (item.action === "reply") {
      setSimulatedMessage({
        label,
        title: isKm ? "សារឆ្លើយតបផ្ទាល់ខ្លួន" : "Custom auto-reply",
        body:
          item.replyText?.trim() ||
          (isKm ? "មិនទាន់មានសារឆ្លើយតបនៅឡើយទេ" : "No reply message configured yet."),
      })
      return
    }
    if (item.action === "url") {
      setSimulatedMessage({
        label,
        title: isKm ? "បើកតំណខាងក្រៅ" : "Open external link",
        body:
          item.url?.trim() ||
          (isKm ? "មិនទាន់មានតំណ URL" : "No destination URL configured yet."),
        meta: isKm ? "បើកក្នុងកម្មវិធីរុករក" : "Opens in browser",
      })
      return
    }
    if (item.action === "miniapp") {
      setSimulatedMessage({
        label,
        title: activeStore.name,
        body:
          draft.menuButtonText.trim() || (isKm ? "បើកហាង" : "Open shop"),
        meta: `/s/${activeStore.slug}`,
      })
      return
    }
    const meta = BOT_MENU_ACTION_META[item.action]
    setSimulatedMessage({
      label,
      title: isKm ? meta.labelKm : meta.label,
      body: isKm ? meta.descriptionKm : meta.description,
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
    applyDraftUpdate((prev) => ({
      ...prev,
      commands: [
        ...prev.commands,
        {
          command: `cmd_${prev.commands.length + 1}`,
          description: "View store details",
        },
      ],
    }))
  }

  const removeCommand = (index: number) => {
    if (latestDraftRef.current.commands.length <= 1) return
    const nextFocusIndex = Math.min(
      index,
      latestDraftRef.current.commands.length - 2
    )
    setCommandKeys((prev) => prev.filter((_, idx) => idx !== index))
    applyDraftUpdate((prev) => ({
      ...prev,
      commands: prev.commands.filter((_, idx) => idx !== index),
    }))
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
              saveStatus === "saving"
                ? "text-text-secondary opacity-100"
                : saveStatus === "saved" && !isDirty
                  ? "text-text-secondary opacity-100"
                  : isDirty && !isDraftValid
                    ? "text-red-emphasis opacity-100"
                    : isDirty
                      ? "text-amber-emphasis opacity-100"
                      : "text-text-secondary opacity-0"
            )}
          >
            {saveStatus === "saving"
              ? isKm
                ? "កំពុងរក្សាទុក..."
                : "Saving…"
              : saveStatus === "saved" && !isDirty
                ? isKm
                  ? "បានរក្សាទុកការផ្លាស់ប្តូរ"
                  : "Changes saved"
                : isDirty && !isDraftValid
                  ? isKm
                    ? "សូមកែប្រអប់ដែលមានបញ្ហាដើម្បីរក្សាទុក"
                    : "Fix highlighted fields to save"
                  : isDirty
                    ? isKm
                      ? "មានការផ្លាស់ប្តូរមិនទាន់រក្សាទុក"
                      : "Unsaved changes"
                    : ""}
          </span>
          {!activeStore.botConnected && onConnectBot ? (
            <Button
              type="button"
              mode="secondary"
              iconStart={
                <HugeiconsIcon icon={Link01Icon} strokeWidth={2} aria-hidden="true" />
              }
              onClick={onConnectBot}
            >
              {isKm ? "ភ្ជាប់ bot" : "Connect bot"}
            </Button>
          ) : !activeStore.botConnected && connectBotHref ? (
            <Button
              mode="secondary"
              href={connectBotHref}
              iconStart={
                <HugeiconsIcon icon={Link01Icon} strokeWidth={2} aria-hidden="true" />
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
                  <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" />
                ) : (
                  <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} aria-hidden="true" />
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
          {isDirty && saveStatus !== "saving" ? (
            <Button
              type="button"
              mode="ghost"
              size="small"
              onClick={handleDiscard}
            >
              {isKm ? "បោះបង់" : "Discard"}
            </Button>
          ) : null}
          <Button
            type="button"
            mode="primary"
            size="small"
            disabled={!isDirty || !isDraftValid || saveStatus === "saving"}
            onClick={() => void handleSave()}
          >
            {saveStatus === "saving"
              ? isKm
                ? "កំពុងរក្សាទុក..."
                : "Saving…"
              : isKm
                ? "រក្សាទុកការផ្លាស់ប្តូរ"
                : "Save changes"}
          </Button>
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
                        mode="field"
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
                            applyDraftUpdate((prev) => ({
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
                        ? `ប៊ូតុងសារស្វាគមន៍ និងក្តារចុច (${draft.persistentMenu.length} / 8)`
                        : `Action buttons (${draft.persistentMenu.length} / 8)`}
                    </span>
                    <span className="text-body-mini-regular text-text-secondary">
                      {isKm
                        ? "បង្ហាញទាំងក្រោមសារស្វាគមន៍ និងនៅខាងក្រោមប្រអប់ផ្ញើសារ — ឬចុចប៊ូតុងក្នុងការមើលជាមុន"
                        : "Shown under /start and below the message box — or click any button in the preview"}
                    </span>
                  </div>
                  {draft.persistentMenu.length < 8 ? (
                    <Button
                      ref={addMenuButtonRef}
                      type="button"
                      mode="secondary"
                      size="small"
                      iconStart={
                        <HugeiconsIcon
                          icon={Add01Icon}
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                      }
                      onClick={() => addMenuItem(false)}
                    >
                      {isKm ? "បន្ថែមប៊ូតុង" : "Add button"}
                    </Button>
                  ) : null}
                </div>

                <div className="hidden px-0.5 text-body-mini-medium text-text-secondary @md:grid @md:grid-cols-[minmax(0,1fr)_11.5rem_auto] @md:items-center @md:gap-2">
                  <span>{isKm ? "អក្សរប៊ូតុង" : "Button label"}</span>
                  <span>{isKm ? "សកម្មភាព" : "Action"}</span>
                  <span className="sr-only">Row actions</span>
                </div>

                <div className="flex flex-col gap-3">
                  {draft.persistentMenu.map((item, index) => {
                    const issues = getMenuItemIssues(
                      item,
                      index,
                      draft.persistentMenu,
                      {
                        isKm,
                      }
                    )
                    const effectiveSpan = getEffectiveSpan(item, index)
                    const itemName = item.label.trim() || `button ${index + 1}`
                    const isActiveInPreview = editingIndex === index
                    return (
                      <div
                        key={menuKeys[index] ?? `menu-${index}`}
                        className={cn(
                          "flex flex-col gap-2 rounded-lg border p-2.5 transition-colors duration-150 ease-out motion-reduce:transition-none",
                          isActiveInPreview
                            ? "border-brand-cobalt bg-blue-muted-fill/35"
                            : "border-border-gray bg-bg-primary"
                        )}
                      >
                        <div className="grid grid-cols-1 gap-2 @md:grid-cols-[minmax(0,1fr)_11.5rem_auto] @md:items-start">
                          <div className="min-w-0">
                            <Input
                              ref={(node) => {
                                menuInputRefs.current[index] = node
                              }}
                              aria-label={`Button ${index + 1} label`}
                              placeholder={
                                isKm ? "មើលទំនិញ" : "Browse products"
                              }
                              maxLength={32}
                              error={Boolean(issues.labelError)}
                              errorMessage={issues.labelError}
                              value={item.label}
                              onFocus={() => setPreviewScreen("welcome")}
                              onChange={(event) =>
                                updateMenuItem(index, {
                                  label: event.target.value,
                                })
                              }
                              className={cn(
                                containsKhmer(item.label) && "leading-relaxed"
                              )}
                            />
                          </div>
                          <div className="min-w-0">
                            <BotActionSelect
                              value={item.action}
                              onValueChange={(nextAction) =>
                                changeMenuItemAction(index, nextAction)
                              }
                              isKm={isKm}
                              ariaLabel={`Button ${index + 1} action`}
                            />
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center gap-1">
                            <Button
                              type="button"
                              mode="secondary"
                              size="small"
                              aria-label={`Toggle ${itemName} width (${effectiveSpan})`}
                              onClick={() =>
                                updateMenuItem(index, {
                                  span:
                                    effectiveSpan === "full" ? "half" : "full",
                                })
                              }
                            >
                              {effectiveSpan === "full"
                                ? isKm
                                  ? "ពេញ"
                                  : "Full"
                                : isKm
                                  ? "ពាក់កណ្តាល"
                                  : "Half"}
                            </Button>
                            <Button
                              type="button"
                              mode={isActiveInPreview ? "primary" : "ghost"}
                              size="icon"
                              aria-label={`Edit ${itemName} in preview`}
                              iconStart={
                                <HugeiconsIcon
                                  icon={Edit02Icon}
                                  strokeWidth={2}
                                  aria-hidden="true"
                                />
                              }
                              onClick={() => openButtonEditor(index, "inline")}
                            />
                            <Button
                              type="button"
                              mode="ghost"
                              size="icon"
                              disabled={index === 0}
                              aria-label={`Move ${itemName} up`}
                              iconStart={
                                <HugeiconsIcon
                                  icon={ArrowUpIcon}
                                  strokeWidth={2}
                                  aria-hidden="true"
                                />
                              }
                              onClick={() => moveMenuItem(index, -1)}
                            />
                            <Button
                              type="button"
                              mode="ghost"
                              size="icon"
                              disabled={index === draft.persistentMenu.length - 1}
                              aria-label={`Move ${itemName} down`}
                              iconStart={
                                <HugeiconsIcon
                                  icon={ArrowDownIcon}
                                  strokeWidth={2}
                                  aria-hidden="true"
                                />
                              }
                              onClick={() => moveMenuItem(index, 1)}
                            />
                            {draft.persistentMenu.length > 1 ? (
                              <Button
                                type="button"
                                mode="ghost"
                                size="icon"
                                aria-label={`Remove ${itemName}`}
                                iconStart={
                                  <HugeiconsIcon
                                    icon={Delete02Icon}
                                    strokeWidth={2}
                                    aria-hidden="true"
                                  />
                                }
                                onClick={() => removeMenuItem(index, false)}
                              />
                            ) : (
                              <span
                                className="inline-block size-8 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                          </div>
                        </div>

                        {item.action === "reply" ? (
                          <Textarea
                            aria-label={`Button ${index + 1} reply message`}
                            rows={2}
                            maxLength={500}
                            placeholder={
                              isKm
                                ? "សរសេរសារឆ្លើយតបនៅទីនេះ..."
                                : "Write the auto-reply customers receive when tapping this button..."
                            }
                            error={Boolean(issues.replyError)}
                            errorMessage={issues.replyError}
                            value={item.replyText ?? ""}
                            onFocus={() => setPreviewScreen("welcome")}
                            onChange={(event) =>
                              updateMenuItem(index, {
                                replyText: event.target.value,
                              })
                            }
                            contentClassName={cn(
                              containsKhmer(item.replyText ?? "") &&
                                "leading-relaxed"
                            )}
                          />
                        ) : null}

                        {item.action === "url" ? (
                          <Input
                            type="url"
                            aria-label={`Button ${index + 1} destination URL`}
                            maxLength={500}
                            placeholder="https://maps.google.com/..."
                            error={Boolean(issues.urlError)}
                            errorMessage={issues.urlError}
                            value={item.url ?? ""}
                            onFocus={() => setPreviewScreen("welcome")}
                            onChange={(event) =>
                              updateMenuItem(index, { url: event.target.value })
                            }
                          />
                        ) : null}

                        {issues.warnings.length > 0 ? (
                          <div className="flex items-start gap-2 rounded-md border border-amber-border bg-amber-muted-fill px-2.5 py-1.5 text-body-mini-regular text-amber-emphasis">
                            <HugeiconsIcon
                              icon={Alert02Icon}
                              strokeWidth={2}
                              aria-hidden="true"
                              className="mt-0.5 size-3.5 shrink-0"
                            />
                            <div className="flex min-w-0 flex-col gap-0.5">
                              {issues.warnings.map((warning) => (
                                <span key={warning} className="wrap-break-word">
                                  {warning}
                                </span>
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    )
                  })}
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
                      size="small"
                      iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
                      onClick={addCommand}
                    >
                      {isKm ? "បន្ថែមពាក្យបញ្ជា" : "Add command"}
                    </Button>
                  ) : null}
                </div>

                <div className="hidden @md:grid @md:grid-cols-[9rem_minmax(0,1fr)_2rem] @md:items-center @md:gap-2 px-0.5 text-body-mini-medium text-text-secondary">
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
                      className="grid grid-cols-1 gap-2 @md:grid-cols-[9rem_minmax(0,1fr)_2rem] @md:items-start"
                    >
                      <div className="min-w-0">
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
                          onChange={(event) =>
                            updateCommand(index, {
                              command: event.target.value
                                .toLowerCase()
                                .replace(/[^a-z0-9_]/g, ""),
                            })
                          }
                        />
                      </div>
                      <div className="min-w-0">
                        <Input
                          aria-label={`Command ${index + 1} description`}
                          placeholder="View your recent orders"
                          maxLength={256}
                          error={Boolean(cmdDescError)}
                          errorMessage={cmdDescError}
                          value={cmd.description}
                          onChange={(event) =>
                            updateCommand(index, {
                              description: event.target.value,
                            })
                          }
                        />
                      </div>
                      {draft.commands.length > 1 ? (
                        <Button
                          type="button"
                          mode="ghost"
                          size="icon"
                          aria-label={`Remove ${cmdLabel}`}
                          iconStart={<HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" />}
                          onClick={() => removeCommand(index)}
                        />
                      ) : (
                        <span className="hidden size-8 shrink-0 @md:inline-block" aria-hidden="true" />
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
                        fullSizeAndButtonWithChevronToTheRight
                        mode="field"
                        aria-label={`${
                          (draft.catalogView ?? "list") === "image"
                            ? "Image view"
                            : "List view"
                        } — default product view`}
                        className="w-full sm:w-36 sm:shrink-0"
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
                              applyDraftUpdate((prev) => ({
                                ...prev,
                                catalogView: value,
                              }))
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
                            setSaveStatus((prev) =>
                              prev === "saved" ? "idle" : prev
                            )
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

          <div className="flex flex-col gap-2">
            <SegmentedToggleGroup.Root
              size="small"
              value={previewScreen}
              onValueChange={(next) => setPreviewScreen(next as ChatPreviewScreen)}
              aria-label="Preview screen"
              className="w-full"
            >
              {PREVIEW_SCREEN_OPTIONS.map((screen) => (
                <SegmentedToggleGroup.Item
                  key={screen.id}
                  value={screen.id}
                  className="flex-1"
                >
                  {screen.label}
                </SegmentedToggleGroup.Item>
              ))}
            </SegmentedToggleGroup.Root>

            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="text-body-mini-regular text-text-secondary">
                {previewMode === "edit"
                  ? isKm
                    ? "ចុចប៊ូតុងណាមួយដើម្បីកែសម្រួល"
                    : "Click any button to edit"
                  : isKm
                    ? "សាកល្បងចុចប៊ូតុងដូចអតិថិជន"
                    : "Tap buttons to test shopper flow"}
              </span>
              <SegmentedToggleGroup.Root
                size="small"
                value={previewMode}
                onValueChange={(next) =>
                  handlePreviewModeChange(next as PreviewInteractionMode)
                }
                aria-label={isKm ? "របៀបមើលជាមុន" : "Preview mode"}
              >
                <SegmentedToggleGroup.Item value="edit">
                  <span className="inline-flex items-center gap-1">
                    <HugeiconsIcon icon={Edit02Icon} strokeWidth={2} aria-hidden="true" className="size-3" />
                    <span>{isKm ? "កែ" : "Edit"}</span>
                  </span>
                </SegmentedToggleGroup.Item>
                <SegmentedToggleGroup.Item value="test">
                  <span className="inline-flex items-center gap-1">
                    <HugeiconsIcon icon={PlayIcon} strokeWidth={2} aria-hidden="true" className="size-3" />
                    <span>{isKm ? "សាកល្បង" : "Test"}</span>
                  </span>
                </SegmentedToggleGroup.Item>
              </SegmentedToggleGroup.Root>
            </div>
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
                <div className="flex w-full max-w-full flex-col gap-1.5 self-start">
                  <div className="max-w-prose self-start whitespace-pre-line rounded-xl bg-bg-primary px-3.5 py-2.5 text-body-small-regular leading-relaxed text-text-primary">
                    {previewWelcome}
                  </div>

                  {/* Click-to-edit Telegram inline welcome buttons */}
                  <div
                    role="group"
                    aria-label={
                      isKm ? "ប៊ូតុងសារស្វាគមន៍" : "Welcome message buttons"
                    }
                    className="flex flex-col gap-1.5"
                  >
                    {layoutBotMenuRows(draft.persistentMenu).map(
                      (row, rowIndex) => (
                        <div
                          key={`inline-row-${rowIndex}`}
                          className={cn(
                            "grid gap-1.5",
                            row.length === 2 ? "grid-cols-2" : "grid-cols-1"
                          )}
                        >
                          {row.map(({ item, index }) => {
                            const isSelected =
                              editingIndex === index &&
                              editingAnchor === "inline"
                            const anyEditing = editingIndex !== null
                            const issues = getMenuItemIssues(
                              item,
                              index,
                              draft.persistentMenu,
                              {
                                isKm,
                              }
                            )
                            const hasIssue = hasMenuItemIssues(issues)
                            const itemKhmer = containsKhmer(item.label)

                            const buttonNode = (
                              <button
                                key={
                                  previewMode === "edit" && !isMobile
                                    ? undefined
                                    : (menuKeys[index] ??
                                      `inline-btn-${index}`)
                                }
                                type="button"
                                aria-label={
                                  previewMode === "edit"
                                    ? `Edit button: ${item.label || `Button ${index + 1}`}`
                                    : item.label || `Button ${index + 1}`
                                }
                                aria-pressed={
                                  previewMode === "edit"
                                    ? isSelected
                                    : undefined
                                }
                                onClick={
                                  previewMode === "edit"
                                    ? isMobile
                                      ? () => openButtonEditor(index, "inline")
                                      : undefined
                                    : () => simulateButtonTap(item)
                                }
                                className={cn(
                                  "relative flex min-h-9 min-w-0 items-center justify-center rounded-lg border px-2.5 py-1.5 text-body-mini-medium transition-[background-color,border-color,opacity,box-shadow] duration-150 ease-out motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cobalt",
                                  itemKhmer && "leading-relaxed",
                                  isSelected
                                    ? "border-brand-cobalt bg-blue-muted-fill text-blue-emphasis ring-2 ring-brand-cobalt/30"
                                    : hasIssue
                                      ? previewMode === "edit"
                                        ? "border-amber-border bg-bg-primary/90 text-text-primary hover:border-dashed hover:border-blue-border hover:bg-bg-primary"
                                        : "border-amber-border bg-bg-primary/90 text-text-primary hover:bg-bg-primary"
                                      : previewMode === "edit"
                                        ? "border-border-gray bg-bg-primary/90 text-text-primary hover:border-dashed hover:border-blue-border hover:bg-bg-primary"
                                        : "border-border-gray bg-bg-primary/90 text-text-primary hover:bg-bg-primary",
                                  anyEditing && !isSelected && "opacity-60"
                                )}
                              >
                                <span className="min-w-0 truncate">
                                  {item.label || (isKm ? "ប៊ូតុង" : "Button")}
                                </span>
                              </button>
                            )

                            if (previewMode === "edit" && !isMobile) {
                              return (
                                <BotButtonEditorPopover
                                  key={
                                    menuKeys[index] ?? `inline-pop-${index}`
                                  }
                                  open={
                                    editingIndex === index &&
                                    editingAnchor === "inline"
                                  }
                                  onOpenChange={(nextOpen) =>
                                    handleEditorOpenChange(
                                      index,
                                      "inline",
                                      nextOpen
                                    )
                                  }
                                  item={item}
                                  index={index}
                                  totalCount={draft.persistentMenu.length}
                                  allItems={draft.persistentMenu}
                                  isKm={isKm}
                                  canUndo={canUndoEditing(index)}
                                  onUpdate={(patch) =>
                                    updateMenuItem(index, patch)
                                  }
                                  onChangeAction={(nextAction) =>
                                    changeMenuItemAction(index, nextAction)
                                  }
                                  onMove={(dir) => moveMenuItem(index, dir)}
                                  onDelete={() => removeMenuItem(index, true)}
                                  onRevert={handleRevertEditing}
                                  onDone={handleDoneEditing}
                                >
                                  {buttonNode}
                                </BotButtonEditorPopover>
                              )
                            }

                            return buttonNode
                          })}
                        </div>
                      )
                    )}

                    {previewMode === "edit" &&
                    draft.persistentMenu.length < 8 ? (
                      <button
                        type="button"
                        onClick={() => addMenuItem(true)}
                        className="flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-dashed border-border-gray bg-transparent px-2.5 py-1 text-body-mini-medium text-text-secondary transition-colors duration-150 ease-out motion-reduce:transition-none hover:border-blue-border hover:bg-bg-primary/60 hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cobalt"
                      >
                        <HugeiconsIcon
                          icon={Add01Icon}
                          strokeWidth={2}
                          aria-hidden="true"
                          className="size-3.5"
                        />
                        <span>{isKm ? "បន្ថែមប៊ូតុង" : "Add button"}</span>
                      </button>
                    ) : null}
                  </div>

                  {previewMode === "test" && simulatedMessage ? (
                    <div className="mt-2 flex flex-col gap-2">
                      <div className="self-end rounded-xl bg-blue-muted-fill px-3 py-1.5 text-body-mini-medium text-blue-emphasis">
                        {simulatedMessage.label}
                      </div>
                      <div className="flex flex-col gap-1 self-start rounded-xl border border-border-gray bg-bg-primary px-3.5 py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-body-mini-medium text-text-primary">
                            {simulatedMessage.title}
                          </span>
                          <button
                            type="button"
                            onClick={() => setSimulatedMessage(null)}
                            className="text-body-mini-regular text-text-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:underline"
                          >
                            {isKm ? "លុប" : "Clear"}
                          </button>
                        </div>
                        <p className="wrap-break-word whitespace-pre-line text-body-mini-regular text-text-secondary">
                          {simulatedMessage.body}
                        </p>
                        {simulatedMessage.meta ? (
                          <span className="font-mono text-body-mini-regular text-text-tertiary">
                            {simulatedMessage.meta}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {previewScreen === "support" ? (
                <div className="max-w-prose self-start whitespace-pre-line rounded-xl bg-bg-primary px-3.5 py-2.5 text-body-small-regular leading-relaxed text-text-primary">
                  {draft.supportText?.trim() ||
                    "Send a message here and the store will reply in this chat."}
                </div>
              ) : null}

              {previewScreen === "catalog" ? (
                <div className="flex flex-col gap-2 self-start rounded-xl bg-bg-primary p-3 text-body-small-regular text-text-primary">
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
                        <div className="flex aspect-video items-center justify-center rounded-md bg-bg-secondary text-body-mini-regular text-text-tertiary">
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
                <div className="flex flex-col gap-1 self-start rounded-xl bg-bg-primary p-3">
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
            <div className="flex flex-col gap-1.5 border-t border-border-gray bg-bg-secondary p-2">
              {layoutBotMenuRows(draft.persistentMenu).map((row, rowIndex) => (
                <div
                  key={`reply-row-${rowIndex}`}
                  className={cn(
                    "grid gap-1.5",
                    row.length === 2 ? "grid-cols-2" : "grid-cols-1"
                  )}
                >
                  {row.map(({ item, index }) => {
                    const isSelected = editingIndex === index
                    const buttonNode = (
                      <Button
                        key={
                          previewMode === "edit" && !isMobile
                            ? undefined
                            : (menuKeys[index] ?? `preview-menu-${index}`)
                        }
                        type="button"
                        mode="secondary"
                        aria-label={
                          previewMode === "edit"
                            ? `Edit reply button: ${item.label || `Button ${index + 1}`}`
                            : item.label || `Button ${index + 1}`
                        }
                        onClick={
                          previewMode === "edit"
                            ? isMobile
                              ? () => openButtonEditor(index, "reply")
                              : undefined
                            : () => simulateButtonTap(item)
                        }
                        className={cn(
                          "h-auto min-h-9 w-full min-w-0 justify-center whitespace-normal wrap-break-word py-2",
                          isSelected &&
                            "border-brand-cobalt bg-blue-muted-fill text-blue-emphasis ring-2 ring-brand-cobalt/30"
                        )}
                      >
                        <span className="truncate">
                          {item.label || (isKm ? "ប៊ូតុង" : "Button")}
                        </span>
                      </Button>
                    )

                    if (previewMode === "edit" && !isMobile) {
                      return (
                        <BotButtonEditorPopover
                          key={menuKeys[index] ?? `reply-pop-${index}`}
                          open={
                            editingIndex === index &&
                            editingAnchor === "reply"
                          }
                          onOpenChange={(nextOpen) =>
                            handleEditorOpenChange(index, "reply", nextOpen)
                          }
                          item={item}
                          index={index}
                          totalCount={draft.persistentMenu.length}
                          allItems={draft.persistentMenu}
                          isKm={isKm}
                          canUndo={canUndoEditing(index)}
                          onUpdate={(patch) => updateMenuItem(index, patch)}
                          onChangeAction={(nextAction) =>
                            changeMenuItemAction(index, nextAction)
                          }
                          onMove={(dir) => moveMenuItem(index, dir)}
                          onDelete={() => removeMenuItem(index, true)}
                          onRevert={handleRevertEditing}
                          onDone={handleDoneEditing}
                        >
                          {buttonNode}
                        </BotButtonEditorPopover>
                      )
                    }

                    return buttonNode
                  })}
                </div>
              ))}
              {draft.language === "both" &&
              !draft.persistentMenu.some(
                (item) => item.action === "language"
              ) ? (
                <p className="px-1 text-center text-body-mini-regular text-text-tertiary">
                  {isKm
                    ? "Telegram បន្ថែមប៊ូតុងភាសាដោយស្វ័យប្រវត្តិក្នុងរបៀបពីរភាសា"
                    : "Bilingual mode appends a Language button automatically"}
                </p>
              ) : null}
            </div>
          </div>
        </section>
      </div>

      {isMobile &&
      editingIndex !== null &&
      draft.persistentMenu[editingIndex] ? (
        <BotButtonEditorDrawer
          open
          onOpenChange={(nextOpen) =>
            handleEditorOpenChange(editingIndex, editingAnchor, nextOpen)
          }
          item={draft.persistentMenu[editingIndex]!}
          index={editingIndex}
          totalCount={draft.persistentMenu.length}
          allItems={draft.persistentMenu}
          isKm={isKm}
          canUndo={canUndoEditing(editingIndex)}
          onUpdate={(patch) => updateMenuItem(editingIndex, patch)}
          onChangeAction={(nextAction) =>
            changeMenuItemAction(editingIndex, nextAction)
          }
          onMove={(dir) => moveMenuItem(editingIndex, dir)}
          onDelete={() => removeMenuItem(editingIndex, true)}
          onRevert={handleRevertEditing}
          onDone={handleDoneEditing}
        />
      ) : null}
    </div>
  )
}
