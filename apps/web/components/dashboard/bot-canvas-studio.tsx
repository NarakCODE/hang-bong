"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  botUiConfigSchema,
  layoutBotMenuRows,
  sanitizeBotUiConfig,
  type BotMenuAction,
  type BotMenuSpan,
  type BotUiConfig,
  type CatalogViewMode,
} from "@hangbong/contracts"
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowUpIcon,
  CheckIcon,
  CopyIcon,
  Maximize2Icon,
  MinusIcon,
  PencilIcon,
  PlugIcon,
  PlusIcon,
  RotateCcwIcon,
  SendIcon,
  SlidersHorizontalIcon,
  SmartphoneIcon,
  SparklesIcon,
  SquareTerminalIcon,
  TerminalIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Input } from "@workspace/ui/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@workspace/ui/components/ui/radio-group"
import { ScrollArea } from "@workspace/ui/components/ui/scroll-area"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { StoreLogo } from "@/components/brand/store-logo"
import {
  buildHorizontalBezier,
  createNewMenuItem,
  describeActionPreview,
  formatWelcomeMessage,
  getCommandIssues,
  type SelectedNodeTarget,
} from "@/components/dashboard/bot-canvas-helpers"
import {
  ActionIcon,
  actionTone,
  CanvasDotGrid,
  NodeValidationPill,
  SimulatedBotReplyBubble,
} from "@/components/dashboard/bot-canvas-primitives"
import {
  BOT_MENU_ACTION_GROUPS,
  BOT_MENU_ACTION_META,
  containsKhmer,
  getEffectiveSpan,
  getMenuItemIssues,
  sanitizeMenuItemForAction,
} from "@/components/dashboard/bot-menu-editor-helpers"
import {
  DashboardCardsSkeleton,
  DashboardQueryError,
} from "@/components/dashboard/dashboard-skeletons"
import { GrowthRulesPanel } from "@/components/dashboard/growth-rules-panel"
import { WaiterCheckoutPanel } from "@/components/dashboard/waiter-checkout-panel"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { hasStorePermission } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

const COL1_X = 48
const COL1_W = 344
const TRIGGER_START_Y = 48
const COL1_GAP = 16
const TRIGGER_DEFAULT_H = 196
const COMMANDS_DEFAULT_H = 156

const KEYBOARD_POS = { x: 476, y: 48, w: 344 }
const ACTION_BASE_X = 908
const ACTION_W = 376
const ACTION_START_Y = 48
const ACTION_DEFAULT_H = 112
const ACTION_GAP = 16
const BUTTON_LIST_TOP = 56
const BUTTON_ROW_PITCH = 52
const BUTTON_ROW_HALF = 22

const MIN_ZOOM = 0.5
const MAX_ZOOM = 1.65

function clampZoom(v: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v))
}

export interface BotCanvasStudioProps {
  isKm?: boolean
  onConnectBot?: () => void
  botLinkAction?: {
    copied: boolean
    onCopy: () => void
  }
}

export function BotCanvasStudio({
  isKm = false,
  onConnectBot,
  botLinkAction,
}: BotCanvasStudioProps) {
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
        title={isKm ? "មិនអាចផ្ទុកឆាតបូតបានទេ" : "Could not load Chat bot"}
        message={storeStatus.error}
        onRetry={() => void storeStatus.retry()}
        retrying={storeStatus.refreshing}
      />
    )
  }

  return (
    <BotCanvasStudioInner
      key={activeStore.id}
      botUiConfig={cleanBotUiConfig}
      serializedConfig={serializedConfig}
      isKm={isKm}
      onConnectBot={onConnectBot}
      botLinkAction={botLinkAction}
    />
  )
}

function BotCanvasStudioInner({
  botUiConfig,
  serializedConfig,
  isKm,
  onConnectBot,
  botLinkAction,
}: {
  botUiConfig: BotUiConfig
  serializedConfig: string
  isKm: boolean
  onConnectBot?: () => void
  botLinkAction?: {
    copied: boolean
    onCopy: () => void
  }
}) {
  const router = useRouter()
  const {
    activeStore,
    role,
    currency,
    products,
    updateStoreBotUiConfig,
  } = useHangBong()

  const canManageBot = hasStorePermission(role, "settings:bot")
  const [config, setConfig] = React.useState<BotUiConfig>(botUiConfig)
  const [saving, setSaving] = React.useState(false)
  const latestDraftRef = React.useRef<BotUiConfig>(botUiConfig)
  const lastSyncedRef = React.useRef(serializedConfig)
  const mountedRef = React.useRef(true)

  React.useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  React.useEffect(() => {
    if (serializedConfig === lastSyncedRef.current) return
    const prevSynced = lastSyncedRef.current
    lastSyncedRef.current = serializedConfig
    if (JSON.stringify(latestDraftRef.current) === prevSynced) {
      latestDraftRef.current = botUiConfig
      setConfig(botUiConfig)
    }
  }, [botUiConfig, serializedConfig])

  const applyConfig = React.useCallback(
    (next: BotUiConfig) => {
      if (!canManageBot) return
      latestDraftRef.current = next
      setConfig(next)
    },
    [canManageBot]
  )

  const parsed = React.useMemo(
    () => botUiConfigSchema.safeParse(config),
    [config]
  )
  const isDirty = React.useMemo(
    () => JSON.stringify(config) !== serializedConfig,
    [config, serializedConfig]
  )
  const isValid = parsed.success
  const issueCount = parsed.success ? 0 : parsed.error.issues.length

  const handleSave = React.useCallback(async () => {
    if (!canManageBot || saving) return
    const check = botUiConfigSchema.safeParse(latestDraftRef.current)
    if (!check.success) return
    setSaving(true)
    try {
      const ok = await updateStoreBotUiConfig(check.data)
      if (ok && mountedRef.current) {
        const sanitized = sanitizeBotUiConfig(check.data)
        lastSyncedRef.current = JSON.stringify(sanitized)
        latestDraftRef.current = sanitized
        setConfig(sanitized)
      }
    } finally {
      if (mountedRef.current) setSaving(false)
    }
  }, [canManageBot, saving, updateStoreBotUiConfig])

  const handleReset = React.useCallback(() => {
    latestDraftRef.current = botUiConfig
    setConfig(botUiConfig)
  }, [botUiConfig])

  const viewportRef = React.useRef<HTMLDivElement | null>(null)
  const [pan, setPan] = React.useState({ x: 24, y: 56 })
  const [zoom, setZoom] = React.useState(1)
  const [selected, setSelected] = React.useState<SelectedNodeTarget>({
    kind: "item",
    index: 0,
  })
  const [editing, setEditing] = React.useState<SelectedNodeTarget | null>(null)
  const [triggerInlineFocus, setTriggerInlineFocus] = React.useState<
    "en" | "km" | null
  >(null)
  const [rightPanel, setRightPanel] = React.useState<
    "preview" | "rules" | null
  >(null)
  const [previewCommandsOpen, setPreviewCommandsOpen] = React.useState(false)
  const [previewTappedIdx, setPreviewTappedIdx] = React.useState<number | null>(
    null
  )
  const [offsets, setOffsets] = React.useState<
    Record<number, { dx: number; dy: number }>
  >({})
  const [nodeHeights, setNodeHeights] = React.useState<Record<number, number>>(
    {}
  )
  const [col1Heights, setCol1Heights] = React.useState<{
    trigger: number
    commands: number
  }>({ trigger: TRIGGER_DEFAULT_H, commands: COMMANDS_DEFAULT_H })
  const [isPanning, setIsPanning] = React.useState(false)
  const [draggingIdx, setDraggingIdx] = React.useState<number | null>(null)

  const zoomRef = React.useRef(zoom)
  const panRef = React.useRef(pan)
  const actionRefs = React.useRef<Record<number, HTMLDivElement | null>>({})
  const triggerCardRef = React.useRef<HTMLDivElement | null>(null)
  const commandsCardRef = React.useRef<HTMLDivElement | null>(null)
  const welcomeEnRef = React.useRef<HTMLTextAreaElement | null>(null)
  const welcomeKmRef = React.useRef<HTMLTextAreaElement | null>(null)

  const previewOpen = rightPanel === "preview"
  const rulesOpen = rightPanel === "rules"

  React.useEffect(() => {
    zoomRef.current = zoom
    panRef.current = pan
  }, [pan, zoom])

  React.useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      setNodeHeights((prev) => {
        let changed = false
        const next = { ...prev }
        for (const entry of entries) {
          const el = entry.target as HTMLElement
          const rawIdx = el.dataset.actionIdx
          if (rawIdx === undefined) continue
          const idx = Number.parseInt(rawIdx, 10)
          const h = Math.round(
            entry.borderBoxSize?.[0]?.blockSize ?? el.offsetHeight
          )
          if (h > 0 && next[idx] !== h) {
            next[idx] = h
            changed = true
          }
        }
        return changed ? next : prev
      })
      setCol1Heights((prev) => {
        let nextTrigger = prev.trigger
        let nextCommands = prev.commands
        for (const entry of entries) {
          const el = entry.target as HTMLElement
          const h = Math.round(
            entry.borderBoxSize?.[0]?.blockSize ?? el.offsetHeight
          )
          if (h <= 0) continue
          if (el.dataset.col1 === "trigger") nextTrigger = h
          if (el.dataset.col1 === "commands") nextCommands = h
        }
        if (nextTrigger !== prev.trigger || nextCommands !== prev.commands) {
          return { trigger: nextTrigger, commands: nextCommands }
        }
        return prev
      })
    })
    if (triggerCardRef.current) observer.observe(triggerCardRef.current)
    if (commandsCardRef.current) observer.observe(commandsCardRef.current)
    for (const el of Object.values(actionRefs.current)) {
      if (el) observer.observe(el)
    }
    return () => observer.disconnect()
  }, [config.persistentMenu.length])

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && editing !== null) {
        setEditing(null)
        setTriggerInlineFocus(null)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [editing])

  React.useEffect(() => {
    if (editing?.kind === "trigger" && triggerInlineFocus) {
      const target =
        triggerInlineFocus === "km" ? welcomeKmRef.current : welcomeEnRef.current
      if (target) {
        target.focus()
        target.setSelectionRange(target.value.length, target.value.length)
      }
    }
  }, [editing, triggerInlineFocus])

  const panDragRef = React.useRef<{
    pointerId: number | null
    startX: number
    startY: number
    baseX: number
    baseY: number
  }>({ pointerId: null, startX: 0, startY: 0, baseX: 0, baseY: 0 })

  const nodeDragRef = React.useRef<{
    index: number | null
    pointerId: number | null
    startX: number
    startY: number
    baseDx: number
    baseDy: number
  }>({ index: null, pointerId: null, startX: 0, startY: 0, baseDx: 0, baseDy: 0 })

  const commandsY = TRIGGER_START_Y + col1Heights.trigger + COL1_GAP
  const defaultsY = commandsY + col1Heights.commands + COL1_GAP

  const actionBaseYs = React.useMemo(() => {
    const ys: number[] = []
    let cursor = ACTION_START_Y
    for (let i = 0; i < config.persistentMenu.length; i++) {
      ys.push(cursor)
      cursor += (nodeHeights[i] ?? ACTION_DEFAULT_H) + ACTION_GAP
    }
    return ys
  }, [config.persistentMenu.length, nodeHeights])

  const totalCanvasHeight = React.useMemo(() => {
    const len = config.persistentMenu.length
    const col3H =
      len === 0
        ? 320
        : (actionBaseYs[len - 1] ?? ACTION_START_Y) +
          (nodeHeights[len - 1] ?? ACTION_DEFAULT_H) +
          80
    const col1H = defaultsY + 220
    return Math.max(col3H, col1H, 540)
  }, [actionBaseYs, config.persistentMenu.length, defaultsY, nodeHeights])

  const zoomAround = React.useCallback(
    (nextZoomRaw: number, clientX?: number, clientY?: number) => {
      const el = viewportRef.current
      const prev = zoomRef.current
      const next = clampZoom(nextZoomRaw)
      if (!el || Math.abs(next - prev) < 0.001) {
        setZoom(next)
        return
      }
      const rect = el.getBoundingClientRect()
      const ax = clientX !== undefined ? clientX - rect.left : rect.width / 2
      const ay = clientY !== undefined ? clientY - rect.top : rect.height / 2
      const wx = (ax - panRef.current.x) / prev
      const wy = (ay - panRef.current.y) / prev
      setZoom(next)
      setPan({ x: ax - wx * next, y: ay - wy * next })
    },
    []
  )

  const fitView = React.useCallback(() => {
    const el = viewportRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const usableW = Math.max(360, rect.width - 48)
    const usableH = Math.max(360, rect.height - 140)
    const graphW = ACTION_BASE_X + ACTION_W + 48
    const nextZoom = clampZoom(
      Math.min(usableW / graphW, usableH / totalCanvasHeight, 1)
    )
    setZoom(nextZoom)
    setPan({
      x: Math.max(20, (rect.width - graphW * nextZoom) / 2),
      y: Math.max(24, (usableH - totalCanvasHeight * nextZoom) / 2),
    })
  }, [totalCanvasHeight])

  React.useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const onWheel = (event: WheelEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest("[data-canvas-ui]")) return
      if (target?.closest("textarea, [data-inplace-scroll]")) return
      event.preventDefault()
      if (event.ctrlKey || event.metaKey) {
        zoomAround(
          zoomRef.current * Math.exp(-event.deltaY * 0.004),
          event.clientX,
          event.clientY
        )
      } else {
        setPan((prev) => ({
          x: prev.x - event.deltaX,
          y: prev.y - event.deltaY,
        }))
      }
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [zoomAround])

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.button !== 1) return
    const target = event.target as HTMLElement | null
    if (target?.closest("[data-canvas-ui]") || target?.closest("[data-node]")) {
      return
    }
    setEditing(null)
    setTriggerInlineFocus(null)
    event.currentTarget.setPointerCapture(event.pointerId)
    panDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      baseX: pan.x,
      baseY: pan.y,
    }
    setIsPanning(true)
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (panDragRef.current.pointerId === event.pointerId) {
      setPan({
        x: panDragRef.current.baseX + (event.clientX - panDragRef.current.startX),
        y: panDragRef.current.baseY + (event.clientY - panDragRef.current.startY),
      })
      return
    }
    if (
      nodeDragRef.current.pointerId === event.pointerId &&
      nodeDragRef.current.index !== null
    ) {
      const idx = nodeDragRef.current.index
      const dx = (event.clientX - nodeDragRef.current.startX) / zoomRef.current
      const dy = (event.clientY - nodeDragRef.current.startY) / zoomRef.current
      setOffsets((prev) => ({
        ...prev,
        [idx]: {
          dx: Math.round(nodeDragRef.current.baseDx + dx),
          dy: Math.round(nodeDragRef.current.baseDy + dy),
        },
      }))
    }
  }

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (panDragRef.current.pointerId === event.pointerId) {
      panDragRef.current.pointerId = null
      setIsPanning(false)
    }
    if (nodeDragRef.current.pointerId === event.pointerId) {
      nodeDragRef.current.pointerId = null
      nodeDragRef.current.index = null
      setDraggingIdx(null)
    }
  }

  const startActionNodeDrag = (
    idx: number,
    event: React.PointerEvent<HTMLDivElement>
  ) => {
    if (event.button !== 0) return
    event.stopPropagation()
    setSelected({ kind: "item", index: idx })
    viewportRef.current?.setPointerCapture(event.pointerId)
    const cur = offsets[idx] ?? { dx: 0, dy: 0 }
    nodeDragRef.current = {
      index: idx,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      baseDx: cur.dx,
      baseDy: cur.dy,
    }
    setDraggingIdx(idx)
  }

  const actionNodePos = (idx: number) => {
    const off = offsets[idx] ?? { dx: 0, dy: 0 }
    return {
      x: ACTION_BASE_X + off.dx,
      y:
        (actionBaseYs[idx] ??
          ACTION_START_Y + idx * (ACTION_DEFAULT_H + ACTION_GAP)) + off.dy,
    }
  }

  const panNodeIntoView = React.useCallback(
    (worldX: number, worldY: number, nodeW: number) => {
      const el = viewportRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const z = zoomRef.current
      const curPan = panRef.current
      const screenLeft = curPan.x + worldX * z
      const screenRight = screenLeft + nodeW * z
      const screenTop = curPan.y + worldY * z
      let nextX = curPan.x
      let nextY = curPan.y
      if (screenRight > rect.width - 28) {
        nextX -= screenRight - (rect.width - 28)
      } else if (screenLeft < 24) {
        nextX += 24 - screenLeft
      }
      if (screenTop < 24) {
        nextY += 24 - screenTop
      } else if (screenTop > rect.height - 320) {
        nextY -= screenTop - Math.max(48, rect.height - 360)
      }
      if (nextX !== curPan.x || nextY !== curPan.y) {
        setPan({ x: Math.round(nextX), y: Math.round(nextY) })
      }
    },
    []
  )

  const updateItem = (
    index: number,
    updater: (
      prev: BotUiConfig["persistentMenu"][number]
    ) => BotUiConfig["persistentMenu"][number]
  ) => {
    applyConfig({
      ...config,
      persistentMenu: config.persistentMenu.map((entry, idx) =>
        idx === index ? updater(entry) : entry
      ),
    })
  }

  const moveItem = (index: number, direction: -1 | 1) => {
    if (!canManageBot) return
    const target = index + direction
    if (target < 0 || target >= config.persistentMenu.length) return
    const next = [...config.persistentMenu]
    const [picked] = next.splice(index, 1)
    if (!picked) return
    next.splice(target, 0, picked)
    applyConfig({ ...config, persistentMenu: next })
    setSelected({ kind: "item", index: target })
    if (editing?.kind === "item" && editing.index === index) {
      setEditing({ kind: "item", index: target })
    }
  }

  const removeItem = (index: number) => {
    if (!canManageBot || config.persistentMenu.length <= 1) return
    const next = config.persistentMenu.filter((_, idx) => idx !== index)
    applyConfig({ ...config, persistentMenu: next })
    const nextIdx = Math.max(0, index - 1)
    setSelected({ kind: "item", index: nextIdx })
    setEditing(null)
    if (previewTappedIdx !== null) {
      setPreviewTappedIdx(Math.min(previewTappedIdx, next.length - 1))
    }
  }

  const addQuickButton = () => {
    if (!canManageBot || config.persistentMenu.length >= 8) return
    const idx = config.persistentMenu.length
    applyConfig({
      ...config,
      persistentMenu: [...config.persistentMenu, createNewMenuItem("reply", idx)],
    })
    setSelected({ kind: "item", index: idx })
    setEditing({ kind: "item", index: idx })
    const approxY =
      (actionBaseYs[idx - 1] ?? ACTION_START_Y) + ACTION_DEFAULT_H + ACTION_GAP
    panNodeIntoView(ACTION_BASE_X, approxY, ACTION_W)
  }

  const updateCommand = (
    index: number,
    patch: Partial<BotUiConfig["commands"][number]>
  ) => {
    applyConfig({
      ...config,
      commands: config.commands.map((entry, idx) =>
        idx === index ? { ...entry, ...patch } : entry
      ),
    })
  }

  const addCommand = () => {
    if (!canManageBot || config.commands.length >= 20) return
    const nextNum = config.commands.length + 1
    applyConfig({
      ...config,
      commands: [
        ...config.commands,
        { command: `cmd_${nextNum}`, description: "Open shortcut" },
      ],
    })
  }

  const removeCommand = (index: number) => {
    if (!canManageBot || config.commands.length <= 1) return
    applyConfig({
      ...config,
      commands: config.commands.filter((_, idx) => idx !== index),
    })
  }

  const isEditingNode = (target: SelectedNodeTarget): boolean => {
    if (!canManageBot || !editing || editing.kind !== target.kind) return false
    if (editing.kind === "item" && target.kind === "item") {
      return editing.index === target.index
    }
    return true
  }

  const openInPlaceEdit = (target: SelectedNodeTarget) => {
    setSelected(target)
    if (canManageBot) {
      setEditing(target)
    }
    if (target.kind !== "trigger") {
      setTriggerInlineFocus(null)
    }
    if (target.kind === "item") {
      const pos = actionNodePos(target.index)
      panNodeIntoView(pos.x, pos.y, ACTION_W)
    } else if (target.kind === "trigger") {
      panNodeIntoView(COL1_X, TRIGGER_START_Y, COL1_W)
    } else if (target.kind === "commands") {
      panNodeIntoView(COL1_X, commandsY, COL1_W)
    } else if (target.kind === "defaults") {
      panNodeIntoView(COL1_X, defaultsY, COL1_W)
    } else {
      panNodeIntoView(KEYBOARD_POS.x, KEYBOARD_POS.y, KEYBOARD_POS.w)
    }
  }

  const selectedItem =
    selected.kind === "item"
      ? config.persistentMenu[selected.index]
      : undefined

  const activeItemIdx =
    previewOpen && previewTappedIdx !== null
      ? previewTappedIdx
      : selected.kind === "item"
        ? selected.index
        : null

  const dockTargetTitle =
    selected.kind === "trigger"
      ? "Trigger · /start"
      : selected.kind === "commands"
        ? isKm
          ? "ពាក្យបញ្ជាជជែក"
          : "Slash commands"
        : selected.kind === "defaults"
          ? isKm
            ? "កាតាឡុក និងជំនួយ"
            : "Catalog & support"
          : selected.kind === "keyboard"
            ? isKm
              ? "ក្តារចុចប៊ូតុង"
              : "Reply keyboard"
            : selectedItem?.label.trim() || `Button ${selected.index + 1}`

  const previewRows = React.useMemo(
    () => layoutBotMenuRows(config.persistentMenu),
    [config.persistentMenu]
  )

  const resolvedPreviewIdx =
    previewTappedIdx !== null
      ? Math.min(previewTappedIdx, Math.max(0, config.persistentMenu.length - 1))
      : selected.kind === "item"
        ? Math.min(selected.index, Math.max(0, config.persistentMenu.length - 1))
        : 0
  const previewTappedItem = config.persistentMenu[resolvedPreviewIdx]

  const effectiveWelcome = React.useMemo(
    () => formatWelcomeMessage(config),
    [config]
  )

  const welcomeEnError =
    config.welcomeText.trim().length === 0
      ? isKm
        ? "សូមបញ្ចូលសារស្វាគមន៍"
        : "Enter a welcome message"
      : undefined
  const menuButtonTextError =
    config.menuButtonText.trim().length === 0
      ? isKm
        ? "សូមបញ្ចូលអក្សរប៊ូតុងម៉ឺនុយ"
        : "Enter a menu button label"
      : undefined
  const inputPlaceholderError =
    config.inputPlaceholder.trim().length === 0
      ? isKm
        ? "សូមបញ្ចូលអក្សរណែនាំក្នុងប្រអប់សារ"
        : "Enter a message box placeholder"
      : undefined
  const commandHasError = config.commands.some((cmd, idx) => {
    const issue = getCommandIssues(cmd, idx, config.commands)
    return Boolean(issue.commandError || issue.descriptionError)
  })
  const triggerHasError = Boolean(welcomeEnError || menuButtonTextError)

  const botUsername = activeStore.botUsername.trim()
    ? activeStore.botUsername.startsWith("@")
      ? activeStore.botUsername
      : `@${activeStore.botUsername}`
    : "@telegram_bot"

  const storeName = activeStore.name || "Your store"

  return (
    <div className="relative flex size-full min-h-0 overflow-hidden bg-bg-base">
      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={cn(
          "relative flex min-h-0 min-w-0 flex-1 touch-none overflow-hidden bg-bg-secondary select-none",
          isPanning || draggingIdx !== null ? "cursor-grabbing" : "cursor-grab"
        )}
      >
        <CanvasDotGrid
          id="bot-flow-dots"
          panX={pan.x}
          panY={pan.y}
          zoom={zoom}
        />

        <div
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transformOrigin: "0 0",
          }}
          className="absolute top-0 left-0 will-change-transform"
        >
          <svg
            aria-hidden="true"
            width={2400}
            height={Math.max(1600, totalCanvasHeight + 400)}
            className="pointer-events-none absolute top-0 left-0 overflow-visible"
          >
            <path
              d={buildHorizontalBezier(
                COL1_X + COL1_W,
                TRIGGER_START_Y + 46,
                KEYBOARD_POS.x,
                KEYBOARD_POS.y + 46
              )}
              fill="none"
              className={cn(
                "transition-colors duration-150 motion-reduce:transition-none",
                selected.kind === "trigger" ||
                  selected.kind === "keyboard" ||
                  previewOpen
                  ? "stroke-blue-base"
                  : "stroke-border-gray"
              )}
              strokeWidth={
                selected.kind === "trigger" || previewOpen ? 2.25 : 1.75
              }
            />

            {config.persistentMenu.map((_, idx) => {
              const portY =
                KEYBOARD_POS.y +
                BUTTON_LIST_TOP +
                idx * BUTTON_ROW_PITCH +
                BUTTON_ROW_HALF
              const target = actionNodePos(idx)
              const isHighlighted = activeItemIdx === idx
              return (
                <path
                  key={idx}
                  d={buildHorizontalBezier(
                    KEYBOARD_POS.x + KEYBOARD_POS.w,
                    portY,
                    target.x,
                    target.y + 28
                  )}
                  fill="none"
                  className={cn(
                    "transition-colors duration-150 motion-reduce:transition-none",
                    isHighlighted ? "stroke-blue-base" : "stroke-border-gray"
                  )}
                  strokeWidth={isHighlighted ? 2.4 : 1.6}
                />
              )
            })}
          </svg>

          {/* Column 1, Node A: /start Trigger */}
          <div
            ref={triggerCardRef}
            data-node="trigger"
            data-col1="trigger"
            style={{
              transform: `translate3d(${COL1_X}px, ${TRIGGER_START_Y}px, 0)`,
              width: COL1_W,
            }}
            onClick={() => {
              setSelected({ kind: "trigger" })
              if (editing?.kind !== "trigger") {
                setEditing(null)
              }
            }}
            className={cn(
              "group absolute top-0 left-0 cursor-pointer rounded-xl border bg-bg-primary p-4 transition-[transform,border-color,box-shadow] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
              selected.kind === "trigger"
                ? "border-blue-base ring-2 ring-blue-base/25"
                : triggerHasError
                  ? "border-red-border"
                  : "border-border-gray hover:border-text-tertiary"
            )}
          >
            <div className="flex items-center justify-between gap-2 pb-2.5">
              <span className="flex items-center gap-2 text-body-small-medium text-green-emphasis">
                <SendIcon aria-hidden="true" className="size-4 shrink-0" />
                {isKm ? "ចាប់ផ្តើម · /start" : "Trigger · /start"}
              </span>
              <div className="flex items-center gap-1.5">
                {triggerHasError ? (
                  <Badge
                    title={isKm ? "ត្រូវការកែ" : "Needs fix"}
                    type="red"
                  />
                ) : null}
                {canManageBot && !isEditingNode({ kind: "trigger" }) ? (
                  <button
                    type="button"
                    aria-label="Edit welcome message"
                    onClick={(e) => {
                      e.stopPropagation()
                      setTriggerInlineFocus(
                        config.language === "km" ? "km" : "en"
                      )
                      openInPlaceEdit({ kind: "trigger" })
                    }}
                    className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-tertiary transition-colors duration-150 hover:bg-control-hover hover:text-text-primary motion-reduce:transition-none"
                  >
                    <PencilIcon aria-hidden="true" className="size-3.5" />
                  </button>
                ) : null}
              </div>
            </div>

            {isEditingNode({ kind: "trigger" }) ? (
              <div
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                className="mt-1 flex origin-top cursor-default flex-col gap-4 border-t border-border-gray pt-3.5 transition-[opacity,transform] duration-180 ease-[cubic-bezier(0.23,1,0.32,1)] select-text starting:-translate-y-1 starting:scale-[0.98] starting:opacity-0 motion-reduce:transition-none"
              >
                <div className="flex flex-col gap-2">
                  <span className="text-body-small-medium text-text-secondary">
                    {isKm ? "ភាសាឆាតបូត" : "Bot language"}
                  </span>
                  <RadioGroup
                    value={config.language}
                    onValueChange={(v) =>
                      applyConfig({
                        ...config,
                        language: v as BotUiConfig["language"],
                      })
                    }
                    className="flex flex-wrap items-center gap-4"
                  >
                    <RadioGroupItem value="en">English</RadioGroupItem>
                    <RadioGroupItem value="km">ភាសាខ្មែរ</RadioGroupItem>
                    <RadioGroupItem value="both">
                      {isKm ? "ទាំងពីរ" : "Bilingual"}
                    </RadioGroupItem>
                  </RadioGroup>
                </div>

                {config.language !== "km" ? (
                  <Textarea
                    ref={welcomeEnRef}
                    label={
                      config.language === "both"
                        ? isKm
                          ? "សារស្វាគមន៍ (អង់គ្លេស)"
                          : "Welcome message (English)"
                        : isKm
                          ? "សារស្វាគមន៍"
                          : "Welcome message"
                    }
                    maxLength={1000}
                    rows={3}
                    error={Boolean(welcomeEnError)}
                    errorMessage={welcomeEnError}
                    endLabel={
                      <span className="tabular-nums">
                        {config.welcomeText.length} / 1000
                      </span>
                    }
                    value={config.welcomeText}
                    onChange={(e) =>
                      applyConfig({ ...config, welcomeText: e.target.value })
                    }
                  />
                ) : null}

                {config.language !== "en" ? (
                  <Textarea
                    ref={welcomeKmRef}
                    label={
                      config.language === "both"
                        ? isKm
                          ? "សារស្វាគមន៍ (ភាសាខ្មែរ)"
                          : "Welcome message (Khmer)"
                        : isKm
                          ? "សារស្វាគមន៍"
                          : "Welcome message"
                    }
                    maxLength={1000}
                    rows={3}
                    contentClassName="leading-relaxed"
                    endLabel={
                      <span className="tabular-nums">
                        {(config.welcomeTextKm ?? "").length} / 1000
                      </span>
                    }
                    value={config.welcomeTextKm ?? ""}
                    onChange={(e) =>
                      applyConfig({ ...config, welcomeTextKm: e.target.value })
                    }
                  />
                ) : null}

                <Input
                  label={isKm ? "អក្សរប៊ូតុង Mini App" : "Mini App menu button"}
                  maxLength={30}
                  error={Boolean(menuButtonTextError)}
                  errorMessage={menuButtonTextError}
                  endLabel={
                    <span className="tabular-nums">
                      {config.menuButtonText.length} / 30
                    </span>
                  }
                  value={config.menuButtonText}
                  onChange={(e) =>
                    applyConfig({ ...config, menuButtonText: e.target.value })
                  }
                />
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {config.language !== "km" ? (
                  <p
                    onDoubleClick={(e) => {
                      if (!canManageBot) return
                      e.stopPropagation()
                      setTriggerInlineFocus("en")
                      openInPlaceEdit({ kind: "trigger" })
                    }}
                    title={
                      canManageBot
                        ? isKm
                          ? "ចុចពីរដងដើម្បីកែ"
                          : "Double-click to edit"
                        : undefined
                    }
                    className="line-clamp-3 cursor-text text-body-small-regular text-text-secondary"
                  >
                    {config.welcomeText || "Enter English welcome message..."}
                  </p>
                ) : null}

                {config.language !== "en" ? (
                  <p
                    onDoubleClick={(e) => {
                      if (!canManageBot) return
                      e.stopPropagation()
                      setTriggerInlineFocus("km")
                      openInPlaceEdit({ kind: "trigger" })
                    }}
                    title={
                      canManageBot
                        ? isKm
                          ? "ចុចពីរដងដើម្បីកែ"
                          : "Double-click to edit"
                        : undefined
                    }
                    className={cn(
                      "line-clamp-3 cursor-text text-body-small-regular leading-relaxed text-text-secondary",
                      config.language === "both" &&
                        "border-t border-border-gray pt-2.5"
                    )}
                  >
                    {config.welcomeTextKm?.trim() ||
                      "បញ្ចូលសារស្វាគមន៍ជាភាសាខ្មែរ..."}
                  </p>
                ) : null}
              </div>
            )}

            <span
              aria-hidden="true"
              className="absolute top-10 -right-1.5 size-3 rounded-full border-2 border-bg-primary bg-green-base"
            />
          </div>

          {/* Column 1, Node B: Slash commands */}
          <div
            ref={commandsCardRef}
            data-node="commands"
            data-col1="commands"
            style={{
              transform: `translate3d(${COL1_X}px, ${commandsY}px, 0)`,
              width: COL1_W,
            }}
            onClick={() => {
              if (!isEditingNode({ kind: "commands" })) {
                openInPlaceEdit({ kind: "commands" })
              }
            }}
            className={cn(
              "absolute top-0 left-0 cursor-pointer rounded-xl border bg-bg-primary p-4 transition-[transform,border-color,box-shadow] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
              selected.kind === "commands"
                ? "border-blue-base ring-2 ring-blue-base/25"
                : commandHasError
                  ? "border-red-border"
                  : "border-border-gray hover:border-text-tertiary"
            )}
          >
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-body-small-medium text-purple-emphasis">
                <TerminalIcon aria-hidden="true" className="size-4 shrink-0" />
                {isKm ? "ពាក្យបញ្ជាជជែក" : "Slash commands"}
              </span>
              <div className="flex items-center gap-2">
                {commandHasError ? (
                  <Badge
                    title={isKm ? "ត្រូវការកែ" : "Needs fix"}
                    type="red"
                  />
                ) : null}
                <span className="font-mono text-body-mini-regular text-text-tertiary tabular-nums">
                  {config.commands.length} / 20
                </span>
              </div>
            </div>

            {isEditingNode({ kind: "commands" }) ? (
              <div
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                className="flex origin-top cursor-default flex-col gap-3 border-t border-border-gray pt-3 transition-[opacity,transform] duration-180 ease-[cubic-bezier(0.23,1,0.32,1)] select-text starting:-translate-y-1 starting:scale-[0.98] starting:opacity-0 motion-reduce:transition-none"
              >
                {config.commands.map((cmd, idx) => {
                  const issue = getCommandIssues(cmd, idx, config.commands)
                  return (
                    <div
                      key={idx}
                      className="flex flex-col gap-2 rounded-lg border border-border-gray bg-bg-secondary/40 p-2.5"
                    >
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <Input
                            aria-label={`Command ${idx + 1}`}
                            maxLength={32}
                            prefix="/"
                            value={cmd.command}
                            error={Boolean(issue.commandError)}
                            errorMessage={issue.commandError}
                            onChange={(e) =>
                              updateCommand(idx, {
                                command: e.target.value
                                  .toLowerCase()
                                  .replace(/[^a-z0-9_]/g, ""),
                              })
                            }
                          />
                        </div>
                        <Button
                          type="button"
                          mode="ghost"
                          size="icon"
                          className="text-red-emphasis"
                          disabled={config.commands.length <= 1}
                          aria-label={`Remove /${cmd.command || idx + 1}`}
                          onClick={() => removeCommand(idx)}
                        >
                          <Trash2Icon aria-hidden="true" className="size-4" />
                        </Button>
                      </div>
                      <Input
                        aria-label={`Command ${idx + 1} description`}
                        maxLength={256}
                        placeholder={
                          isKm ? "ការពិពណ៌នាពាក្យបញ្ជា" : "Command description"
                        }
                        value={cmd.description}
                        error={Boolean(issue.descriptionError)}
                        errorMessage={issue.descriptionError}
                        onChange={(e) =>
                          updateCommand(idx, { description: e.target.value })
                        }
                      />
                    </div>
                  )
                })}

                <Button
                  type="button"
                  mode="dashed"
                  className="w-full"
                  disabled={config.commands.length >= 20}
                  iconStart={<PlusIcon aria-hidden="true" className="size-4" />}
                  onClick={addCommand}
                >
                  {isKm ? "បន្ថែមពាក្យបញ្ជា" : "Add command"}
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                {config.commands.slice(0, 5).map((cmd, idx) => (
                  <div
                    key={idx}
                    className="flex items-baseline justify-between gap-2 text-body-small-regular"
                  >
                    <span className="shrink-0 font-mono text-text-primary">
                      /{cmd.command || "cmd"}
                    </span>
                    <span className="truncate text-text-secondary">
                      {cmd.description}
                    </span>
                  </div>
                ))}
                {config.commands.length > 5 ? (
                  <span className="text-body-mini-regular text-text-tertiary">
                    +{config.commands.length - 5} more commands
                  </span>
                ) : null}
              </div>
            )}
          </div>

          {/* Column 1, Node C: Catalog & support defaults */}
          <div
            data-node="defaults"
            style={{
              transform: `translate3d(${COL1_X}px, ${defaultsY}px, 0)`,
              width: COL1_W,
            }}
            onClick={() => {
              if (!isEditingNode({ kind: "defaults" })) {
                openInPlaceEdit({ kind: "defaults" })
              }
            }}
            className={cn(
              "absolute top-0 left-0 cursor-pointer rounded-xl border bg-bg-primary p-4 transition-[transform,border-color,box-shadow] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
              selected.kind === "defaults"
                ? "border-blue-base ring-2 ring-blue-base/25"
                : "border-border-gray hover:border-text-tertiary"
            )}
          >
            <div className="mb-2 flex items-center gap-2 text-body-small-medium text-cyan-emphasis">
              <SlidersHorizontalIcon
                aria-hidden="true"
                className="size-4 shrink-0"
              />
              {isKm ? "កាតាឡុក និងជំនួយ" : "Catalog & support"}
            </div>

            {isEditingNode({ kind: "defaults" }) ? (
              <div
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                className="mt-2 flex origin-top cursor-default flex-col gap-4 border-t border-border-gray pt-3.5 transition-[opacity,transform] duration-180 ease-[cubic-bezier(0.23,1,0.32,1)] select-text starting:-translate-y-1 starting:scale-[0.98] starting:opacity-0 motion-reduce:transition-none"
              >
                <div className="flex flex-col gap-2">
                  <span className="text-body-small-medium text-text-secondary">
                    {isKm ? "ទម្រង់កាតាឡុក" : "Catalog layout"}
                  </span>
                  <RadioGroup
                    value={config.catalogView ?? "list"}
                    onValueChange={(v) =>
                      applyConfig({
                        ...config,
                        catalogView: v as CatalogViewMode,
                      })
                    }
                    className="flex items-center gap-4"
                  >
                    <RadioGroupItem value="image">
                      {isKm ? "កាតរូបភាព" : "Photo cards"}
                    </RadioGroupItem>
                    <RadioGroupItem value="list">
                      {isKm ? "បញ្ជីខ្លី" : "Compact list"}
                    </RadioGroupItem>
                  </RadioGroup>
                </div>

                <Input
                  label={isKm ? "ទំនិញក្នុងមួយទំព័រ" : "Items per page"}
                  type="number"
                  min={1}
                  max={20}
                  value={String(config.catalogPageSize)}
                  onChange={(e) => {
                    const n = Math.min(
                      20,
                      Math.max(1, Number.parseInt(e.target.value, 10) || 1)
                    )
                    applyConfig({ ...config, catalogPageSize: n })
                  }}
                />

                <Textarea
                  label={isKm ? "សារឆ្លើយតបជំនួយ" : "Support auto-reply"}
                  maxLength={500}
                  rows={3}
                  value={config.supportText ?? ""}
                  endLabel={
                    <span className="tabular-nums">
                      {(config.supportText ?? "").length} / 500
                    </span>
                  }
                  onChange={(e) =>
                    applyConfig({ ...config, supportText: e.target.value })
                  }
                />
              </div>
            ) : (
              <div className="flex flex-col gap-1.5 text-body-small-regular text-text-secondary">
                <span>
                  {config.catalogPageSize} items ·{" "}
                  {config.catalogView === "image"
                    ? "Photo cards"
                    : "Compact list"}
                </span>
                <p
                  className={cn(
                    "line-clamp-2 text-text-tertiary",
                    containsKhmer(config.supportText ?? "") && "leading-relaxed"
                  )}
                >
                  {config.supportText?.trim() || "Default support reply"}
                </p>
              </div>
            )}
          </div>

          {/* Column 2: Reply keyboard */}
          <div
            data-node="keyboard"
            style={{
              transform: `translate3d(${KEYBOARD_POS.x}px, ${KEYBOARD_POS.y}px, 0)`,
              width: KEYBOARD_POS.w,
            }}
            onClick={() => openInPlaceEdit({ kind: "keyboard" })}
            className={cn(
              "absolute top-0 left-0 rounded-xl border bg-bg-primary p-4 transition-[transform,border-color,box-shadow] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
              selected.kind === "keyboard"
                ? "border-blue-base ring-2 ring-blue-base/25"
                : inputPlaceholderError
                  ? "border-red-border"
                  : "border-border-gray"
            )}
          >
            <span
              aria-hidden="true"
              className="absolute top-10 -left-1.5 size-3 rounded-full border-2 border-bg-primary bg-blue-base"
            />

            <div className="mb-3 flex h-7 items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-body-small-medium text-text-primary">
                <SquareTerminalIcon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-blue-emphasis"
                />
                {isKm ? "ក្តារចុចប៊ូតុង" : "Reply keyboard"}
              </span>
              <span className="font-mono text-body-mini-regular text-text-tertiary tabular-nums">
                {config.persistentMenu.length} / 8
              </span>
            </div>

            <div className="flex flex-col gap-2">
              {config.persistentMenu.map((item, idx) => {
                const isSelected =
                  selected.kind === "item" && selected.index === idx
                const isSim = previewOpen && resolvedPreviewIdx === idx
                const tone = actionTone(item.action)
                return (
                  <div
                    key={`${item.action}-${idx}`}
                    className={cn(
                      "group relative flex h-11 w-full items-center justify-between gap-1.5 rounded-lg border ps-3 pe-1.5 transition-colors duration-150 motion-reduce:transition-none",
                      isSelected || isSim
                        ? "border-blue-border bg-blue-muted-fill text-text-primary"
                        : "border-border-gray bg-bg-secondary/50 text-text-primary hover:bg-control-hover"
                    )}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        openInPlaceEdit({ kind: "item", index: idx })
                        if (previewOpen) {
                          setPreviewTappedIdx(idx)
                        }
                      }}
                      className="flex h-full min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 text-start"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <ActionIcon
                          action={item.action}
                          className={cn("size-4 shrink-0", tone.accentClass)}
                        />
                        <span
                          className={cn(
                            "truncate text-body-small-medium",
                            containsKhmer(item.label) && "leading-relaxed"
                          )}
                        >
                          {item.label || "Untitled"}
                        </span>
                      </span>
                      {getEffectiveSpan(item, idx) === "full" ? (
                        <span className="shrink-0 text-body-mini-regular text-text-tertiary">
                          Full
                        </span>
                      ) : null}
                    </button>

                    {canManageBot ? (
                      <button
                        type="button"
                        disabled={config.persistentMenu.length <= 1}
                        aria-label={`Remove ${item.label || `button ${idx + 1}`}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          removeItem(idx)
                        }}
                        className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-tertiary transition-colors duration-150 hover:bg-bg-primary hover:text-red-emphasis disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none"
                      >
                        <Trash2Icon aria-hidden="true" className="size-4" />
                      </button>
                    ) : null}

                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute top-1/2 -right-5.5 size-3 -translate-y-1/2 rounded-full border-2 border-bg-primary",
                        isSelected || isSim ? "bg-blue-base" : tone.dotClass
                      )}
                    />
                  </div>
                )
              })}
            </div>

            {(isEditingNode({ kind: "keyboard" }) || inputPlaceholderError) &&
            canManageBot ? (
              <div
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                className="mt-3 flex origin-top cursor-default flex-col gap-3 border-t border-border-gray pt-3 transition-[opacity,transform] duration-180 ease-[cubic-bezier(0.23,1,0.32,1)] select-text starting:-translate-y-1 starting:scale-[0.98] starting:opacity-0 motion-reduce:transition-none"
              >
                <Input
                  label={
                    isKm
                      ? "អក្សរណែនាំក្នុងប្រអប់សារ"
                      : "Chat input placeholder"
                  }
                  maxLength={64}
                  error={Boolean(inputPlaceholderError)}
                  errorMessage={inputPlaceholderError}
                  value={config.inputPlaceholder}
                  onChange={(e) =>
                    applyConfig({ ...config, inputPlaceholder: e.target.value })
                  }
                />
              </div>
            ) : null}

            {canManageBot ? (
              <Button
                type="button"
                mode="dashed"
                className="mt-3 w-full"
                disabled={config.persistentMenu.length >= 8}
                iconStart={<PlusIcon aria-hidden="true" className="size-4" />}
                onClick={(e) => {
                  e.stopPropagation()
                  addQuickButton()
                }}
              >
                {isKm ? "បន្ថែមប៊ូតុង" : "Add menu button"}
              </Button>
            ) : null}
          </div>

          {/* Column 3: Draggable Action outcome cards */}
          {config.persistentMenu.map((item, idx) => {
            const pos = actionNodePos(idx)
            const isSelected =
              selected.kind === "item" && selected.index === idx
            const isEditingThis = isEditingNode({ kind: "item", index: idx })
            const isSim = previewOpen && resolvedPreviewIdx === idx
            const tone = actionTone(item.action)
            const meta = BOT_MENU_ACTION_META[item.action]
            const itemIssues = isEditingThis
              ? getMenuItemIssues(item, idx, config.persistentMenu)
              : null

            return (
              <div
                key={`action-node-${idx}`}
                ref={(el) => {
                  actionRefs.current[idx] = el
                }}
                data-node={`action-${idx}`}
                data-action-idx={idx}
                style={{
                  transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
                  width: ACTION_W,
                }}
                onClick={() => {
                  if (!isEditingThis) {
                    openInPlaceEdit({ kind: "item", index: idx })
                  }
                }}
                className={cn(
                  "absolute top-0 left-0 rounded-xl border bg-bg-primary motion-reduce:transition-none",
                  draggingIdx === idx
                    ? "transition-[border-color,box-shadow] duration-150"
                    : "transition-[transform,border-color,box-shadow] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]",
                  isEditingThis && "z-10",
                  isSelected || isSim
                    ? "border-blue-base ring-2 ring-blue-base/25"
                    : "border-border-gray hover:border-text-tertiary"
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute top-5.5 -left-1.5 size-3 rounded-full border-2 border-bg-primary",
                    isSelected || isSim ? "bg-blue-base" : tone.dotClass
                  )}
                />

                <div className="flex min-h-14 items-center justify-between gap-2 border-b border-border-gray px-4 py-2.5">
                  <div
                    onPointerDown={(e) => startActionNodeDrag(idx, e)}
                    className="flex min-w-0 flex-1 cursor-grab items-center gap-2 active:cursor-grabbing"
                  >
                    <ActionIcon
                      action={item.action}
                      className={cn("size-4 shrink-0", tone.accentClass)}
                    />
                    <span className="truncate text-body-small-medium text-text-primary">
                      {meta.label}
                    </span>
                  </div>

                  <NodeValidationPill
                    item={item}
                    index={idx}
                    items={config.persistentMenu}
                  />
                </div>

                {isEditingThis ? (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="flex origin-top cursor-default flex-col gap-4 p-4 transition-[opacity,transform] duration-180 ease-[cubic-bezier(0.23,1,0.32,1)] select-text starting:-translate-y-1 starting:scale-[0.98] starting:opacity-0 motion-reduce:transition-none"
                  >
                    <Input
                      label={isKm ? "ឈ្មោះប៊ូតុង" : "Button label"}
                      maxLength={32}
                      value={item.label}
                      error={Boolean(itemIssues?.labelError)}
                      errorMessage={itemIssues?.labelError}
                      endLabel={
                        <span className="tabular-nums">
                          {item.label.length} / 32
                        </span>
                      }
                      onChange={(e) =>
                        updateItem(idx, (prev) => ({
                          ...prev,
                          label: e.target.value,
                        }))
                      }
                    />

                    <div className="flex flex-col gap-1.5">
                      <span className="text-body-small-medium text-text-secondary">
                        {isKm ? "សកម្មភាព" : "Action"}
                      </span>
                      <Dropdown.Root>
                        <Dropdown.Trigger
                          buttonWithChevron
                          mode="secondary"
                          className="w-full justify-between"
                        >
                          {meta.label}
                        </Dropdown.Trigger>
                        <Dropdown.Content align="start" size={280}>
                          {BOT_MENU_ACTION_GROUPS.map((group, gIdx) => (
                            <React.Fragment key={group.id}>
                              {gIdx > 0 ? <Dropdown.Separator /> : null}
                              <Dropdown.Label>{group.label}</Dropdown.Label>
                              <Dropdown.RadioGroup
                                value={item.action}
                                onValueChange={(v) =>
                                  updateItem(idx, (prev) =>
                                    sanitizeMenuItemForAction(
                                      prev,
                                      v as BotMenuAction
                                    )
                                  )
                                }
                              >
                                {group.actions.map((act) => (
                                  <Dropdown.RadioItem key={act} value={act}>
                                    {BOT_MENU_ACTION_META[act].label}
                                  </Dropdown.RadioItem>
                                ))}
                              </Dropdown.RadioGroup>
                            </React.Fragment>
                          ))}
                        </Dropdown.Content>
                      </Dropdown.Root>
                    </div>

                    {item.action === "reply" ? (
                      <Textarea
                        label={isKm ? "សារឆ្លើយតប" : "Reply message"}
                        maxLength={500}
                        rows={3}
                        value={item.replyText ?? ""}
                        error={Boolean(itemIssues?.replyError)}
                        errorMessage={itemIssues?.replyError}
                        endLabel={
                          <span className="tabular-nums">
                            {(item.replyText ?? "").length} / 500
                          </span>
                        }
                        onChange={(e) =>
                          updateItem(idx, (prev) => ({
                            ...prev,
                            replyText: e.target.value,
                          }))
                        }
                        placeholder="Type what the bot replies when shoppers tap this button..."
                      />
                    ) : item.action === "url" ? (
                      <Input
                        label={isKm ? "តំណភ្ជាប់ URL" : "Destination URL"}
                        maxLength={500}
                        placeholder="https://example.com"
                        value={item.url ?? ""}
                        error={Boolean(itemIssues?.urlError)}
                        errorMessage={itemIssues?.urlError}
                        onChange={(e) =>
                          updateItem(idx, (prev) => ({
                            ...prev,
                            url: e.target.value,
                          }))
                        }
                      />
                    ) : item.action === "catalog" ? (
                      <div className="flex flex-col gap-3.5">
                        <div className="flex flex-col gap-2">
                          <span className="text-body-small-medium text-text-secondary">
                            {isKm ? "ទម្រង់កាតាឡុក" : "Catalog layout"}
                          </span>
                          <RadioGroup
                            value={config.catalogView ?? "list"}
                            onValueChange={(v) =>
                              applyConfig({
                                ...config,
                                catalogView: v as CatalogViewMode,
                              })
                            }
                            className="flex items-center gap-4"
                          >
                            <RadioGroupItem value="image">
                              {isKm ? "កាតរូបភាព" : "Photo cards"}
                            </RadioGroupItem>
                            <RadioGroupItem value="list">
                              {isKm ? "បញ្ជីខ្លី" : "Compact list"}
                            </RadioGroupItem>
                          </RadioGroup>
                        </div>
                        <Input
                          label={isKm ? "ទំនិញក្នុងមួយទំព័រ" : "Items per page"}
                          type="number"
                          min={1}
                          max={20}
                          value={String(config.catalogPageSize)}
                          onChange={(e) => {
                            const n = Math.min(
                              20,
                              Math.max(
                                1,
                                Number.parseInt(e.target.value, 10) || 1
                              )
                            )
                            applyConfig({ ...config, catalogPageSize: n })
                          }}
                        />
                      </div>
                    ) : item.action === "support" ? (
                      <Textarea
                        label={isKm ? "សារឆ្លើយតបជំនួយ" : "Support auto-reply"}
                        maxLength={500}
                        rows={3}
                        value={config.supportText ?? ""}
                        onChange={(e) =>
                          applyConfig({ ...config, supportText: e.target.value })
                        }
                      />
                    ) : null}

                    <RadioGroup
                      value={getEffectiveSpan(item, idx)}
                      onValueChange={(v) =>
                        updateItem(idx, (prev) => ({
                          ...prev,
                          span: v as BotMenuSpan,
                        }))
                      }
                      className="flex items-center gap-4"
                    >
                      <RadioGroupItem value="half">
                        {isKm ? "ពាក់កណ្តាលជួរ" : "Half row"}
                      </RadioGroupItem>
                      <RadioGroupItem value="full">
                        {isKm ? "ពេញមួយជួរ" : "Full row"}
                      </RadioGroupItem>
                    </RadioGroup>
                  </div>
                ) : (
                  <div className="cursor-pointer px-4 py-3">
                    <p
                      className={cn(
                        "line-clamp-2 text-body-small-regular text-text-secondary",
                        containsKhmer(describeActionPreview(item, config)) &&
                          "leading-relaxed"
                      )}
                    >
                      {describeActionPreview(item, config)}
                    </p>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* Top-left Back navigation button */}
        <div
          data-canvas-ui
          className="pointer-events-auto absolute top-4 left-4 z-20 flex items-center gap-2"
        >
          <Button
            type="button"
            mode="secondary"
            iconStart={<ArrowLeftIcon aria-hidden="true" className="size-4" />}
            onClick={() => {
              if (typeof window !== "undefined" && window.history.length > 1) {
                router.back()
              } else {
                router.push("/dashboard")
              }
            }}
          >
            {isKm ? "ត្រឡប់ក្រោយ" : "Back"}
          </Button>
          {!canManageBot ? (
            <Badge
              title={isKm ? "មើលបានតែប៉ុណ្ណោះ" : "View only"}
              type="gray"
            />
          ) : null}
        </div>

        {/* Top-right actions: validation + Connect + Copy link + Reset + Rules + Preview + Save */}
        <div
          data-canvas-ui
          className="pointer-events-auto absolute top-4 right-4 z-20 flex flex-wrap items-center justify-end gap-2"
        >
          {!isValid ? (
            <Badge
              title={
                isKm
                  ? `${issueCount} កំហុស`
                  : `${issueCount} ${issueCount === 1 ? "issue" : "issues"}`
              }
              type="red"
            />
          ) : null}
          {onConnectBot ? (
            <Button
              type="button"
              mode="secondary"
              size={activeStore.botUsername.trim() ? "icon" : "default"}
              aria-label={
                activeStore.botUsername.trim()
                  ? isKm
                    ? "ការតភ្ជាប់បូត Telegram"
                    : "Telegram bot connection"
                  : undefined
              }
              iconStart={
                activeStore.botUsername.trim() ? undefined : (
                  <PlugIcon aria-hidden="true" className="size-4" />
                )
              }
              onClick={onConnectBot}
            >
              {activeStore.botUsername.trim() ? (
                <PlugIcon aria-hidden="true" className="size-4" />
              ) : isKm ? (
                "ភ្ជាប់បូត"
              ) : (
                "Connect bot"
              )}
            </Button>
          ) : null}
          {botLinkAction ? (
            <Button
              type="button"
              mode="secondary"
              size="icon"
              aria-label={isKm ? "ចម្លងតំណបូត" : "Copy bot link"}
              onClick={botLinkAction.onCopy}
            >
              {botLinkAction.copied ? (
                <CheckIcon
                  aria-hidden="true"
                  className="size-4 text-green-emphasis"
                />
              ) : (
                <CopyIcon aria-hidden="true" className="size-4" />
              )}
            </Button>
          ) : null}
          {canManageBot && isDirty ? (
            <Button type="button" mode="ghost" onClick={handleReset}>
              {isKm ? "បោះបង់" : "Reset"}
            </Button>
          ) : null}
          <Button
            type="button"
            mode="secondary"
            aria-pressed={rulesOpen}
            className={cn(
              rulesOpen &&
                "border-blue-border bg-blue-muted-fill text-blue-emphasis"
            )}
            iconStart={<SparklesIcon aria-hidden="true" className="size-4" />}
            onClick={() =>
              setRightPanel((prev) => (prev === "rules" ? null : "rules"))
            }
          >
            {isKm ? "ច្បាប់ឆ្លើយតប" : "Rules"}
          </Button>
          <Button
            type="button"
            mode="secondary"
            aria-pressed={previewOpen}
            className={cn(
              previewOpen &&
                "border-blue-border bg-blue-muted-fill text-blue-emphasis"
            )}
            iconStart={<SmartphoneIcon aria-hidden="true" className="size-4" />}
            onClick={() =>
              setRightPanel((prev) => (prev === "preview" ? null : "preview"))
            }
          >
            {isKm ? "មើលជាមុន" : "Preview"}
          </Button>
          {canManageBot ? (
            <Button
              type="button"
              mode="primary"
              disabled={!isDirty || !isValid}
              loading={{ isLoading: saving }}
              onClick={() => void handleSave()}
            >
              {isKm ? "រក្សាទុក" : "Save bot"}
            </Button>
          ) : null}
        </div>

        {/* Floating Bottom Toolbar */}
        <div
          data-canvas-ui
          role="toolbar"
          aria-label="Workflow toolbar"
          className="absolute bottom-6 left-1/2 z-30 flex max-w-[calc(100vw-1.5rem)] -translate-x-1/2 origin-bottom items-center gap-1.5 overflow-x-auto rounded-2xl border border-border-gray bg-bg-primary/95 px-3 py-2 backdrop-blur-xs transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] starting:translate-y-2 starting:scale-[0.97] starting:opacity-0 motion-reduce:transition-none"
        >
          {canManageBot && selected.kind === "item" && selectedItem ? (
            <>
              <span className="max-w-36 truncate ps-1.5 text-body-small-medium text-text-primary">
                {dockTargetTitle}
              </span>
              <Button
                type="button"
                mode="ghost"
                size="icon"
                disabled={selected.index === 0}
                aria-label="Move button up"
                onClick={() => moveItem(selected.index, -1)}
              >
                <ArrowUpIcon aria-hidden="true" className="size-4" />
              </Button>
              <Button
                type="button"
                mode="ghost"
                size="icon"
                disabled={selected.index >= config.persistentMenu.length - 1}
                aria-label="Move button down"
                onClick={() => moveItem(selected.index, 1)}
              >
                <ArrowDownIcon aria-hidden="true" className="size-4" />
              </Button>
              <span
                aria-hidden="true"
                className="mx-1 h-6 w-px shrink-0 bg-border-gray"
              />
            </>
          ) : null}

          <div className="flex items-center gap-1">
            <Button
              type="button"
              mode="ghost"
              size="icon"
              aria-label="Zoom out"
              disabled={zoom <= MIN_ZOOM}
              onClick={() => zoomAround(zoom - 0.12)}
            >
              <MinusIcon aria-hidden="true" className="size-4" />
            </Button>
            <button
              type="button"
              onClick={() => zoomAround(1)}
              className="min-w-12 cursor-pointer rounded-md px-1.5 py-1.5 text-center font-mono text-body-small-medium text-text-primary tabular-nums hover:bg-control-hover"
            >
              {Math.round(zoom * 100)}%
            </button>
            <Button
              type="button"
              mode="ghost"
              size="icon"
              aria-label="Zoom in"
              disabled={zoom >= MAX_ZOOM}
              onClick={() => zoomAround(zoom + 0.12)}
            >
              <PlusIcon aria-hidden="true" className="size-4" />
            </Button>
            <Button
              type="button"
              mode="ghost"
              size="icon"
              aria-label="Fit workflow"
              onClick={fitView}
            >
              <Maximize2Icon aria-hidden="true" className="size-4" />
            </Button>
            <Button
              type="button"
              mode="ghost"
              size="icon"
              aria-label="Reset node positions"
              onClick={() => {
                setOffsets({})
                setZoom(1)
                setPan({ x: 24, y: 56 })
              }}
            >
              <RotateCcwIcon aria-hidden="true" className="size-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* Right Aside 1: Telegram Bot Screen Preview */}
      {previewOpen ? (
        <aside
          data-canvas-ui
          aria-label="Telegram bot preview"
          className="flex w-96 max-w-full shrink-0 origin-right flex-col border-s border-border-gray bg-bg-primary transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] starting:translate-x-4 starting:opacity-0 max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-40 lg:relative lg:z-20 motion-reduce:transition-none"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border-gray px-5 py-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <StoreLogo
                name={storeName}
                src={activeStore.logoUrl}
                size="md"
              />
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-body-medium text-text-primary">
                  {storeName}
                </span>
                <span className="truncate font-mono text-body-mini-regular text-text-tertiary">
                  {botUsername} · bot
                </span>
              </div>
            </div>

            <Button
              type="button"
              mode="ghost"
              size="icon"
              aria-label="Close Telegram preview"
              onClick={() => setRightPanel(null)}
            >
              <XIcon aria-hidden="true" className="size-4" />
            </Button>
          </div>

          <ScrollArea
            className="min-h-0 flex-1 bg-bg-secondary/50"
            viewportClassName="overscroll-contain p-4"
          >
            <div className="flex flex-col gap-3">
              <div className="self-center rounded-full border border-border-gray bg-bg-primary px-3 py-1 text-body-mini-regular text-text-tertiary">
                Today
              </div>

              <div className="self-end rounded-xl bg-brand-solid px-3.5 py-2 font-mono text-body-small-medium text-text-white">
                /start
              </div>

              <div className="flex flex-col gap-2.5 rounded-xl border border-border-gray bg-bg-primary p-4 text-body-small-regular text-text-primary">
                <p
                  className={cn(
                    "whitespace-pre-line",
                    containsKhmer(effectiveWelcome) && "leading-relaxed"
                  )}
                >
                  {effectiveWelcome}
                </p>
                {config.menuButtonText.trim() ? (
                  <span className="inline-flex w-fit items-center gap-2 rounded-lg bg-blue-muted-fill px-3 py-1.5 text-body-small-medium text-blue-emphasis">
                    <SmartphoneIcon aria-hidden="true" className="size-4" />
                    {config.menuButtonText}
                  </span>
                ) : null}
              </div>

              {previewTappedItem ? (
                <>
                  <div className="self-end rounded-xl bg-brand-solid px-3.5 py-2 text-body-small-medium text-text-white">
                    {previewTappedItem.label || "Untitled"}
                  </div>
                  <SimulatedBotReplyBubble
                    item={previewTappedItem}
                    config={config}
                    storeName={storeName}
                    products={products}
                    currency={currency}
                  />
                </>
              ) : null}
            </div>
          </ScrollArea>

          {previewCommandsOpen ? (
            <ScrollArea
              className="max-h-48 shrink-0 origin-bottom border-t border-border-gray bg-bg-primary"
              viewportClassName="overscroll-contain p-3"
            >
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between px-1 pb-1">
                  <span className="text-body-mini-medium text-text-secondary">
                    {isKm ? "ពាក្យបញ្ជាជជែក" : "Bot commands"}
                  </span>
                  {canManageBot ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewCommandsOpen(false)
                        openInPlaceEdit({ kind: "commands" })
                      }}
                      className="cursor-pointer text-body-mini-medium text-blue-emphasis hover:underline"
                    >
                      {isKm ? "កែសម្រួល" : "Edit"}
                    </button>
                  ) : null}
                </div>
                {config.commands.map((cmd, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setPreviewCommandsOpen(false)
                      openInPlaceEdit({ kind: "commands" })
                    }}
                    className="flex cursor-pointer items-baseline justify-between gap-2 rounded-lg px-2 py-1.5 text-start text-body-small-regular hover:bg-control-hover"
                  >
                    <span className="shrink-0 font-mono text-text-primary">
                      /{cmd.command || "cmd"}
                    </span>
                    <span className="truncate text-text-secondary">
                      {cmd.description}
                    </span>
                  </button>
                ))}
              </div>
            </ScrollArea>
          ) : null}

          <div className="flex shrink-0 flex-col gap-3 border-t border-border-gray bg-bg-primary p-4">
            <div className="flex items-center gap-2">
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-brand-solid px-3 py-2 text-body-mini-medium text-text-white">
                <SmartphoneIcon aria-hidden="true" className="size-3.5" />
                {config.menuButtonText.trim() || "Shop"}
              </span>
              <div className="min-w-0 flex-1 truncate rounded-lg border border-border-gray bg-bg-secondary px-3.5 py-2 text-body-small-regular text-text-tertiary">
                {config.inputPlaceholder || "Message"}
              </div>
              <Button
                type="button"
                mode="secondary"
                size="icon"
                aria-label="Toggle Telegram commands preview"
                aria-pressed={previewCommandsOpen}
                className={cn(
                  previewCommandsOpen &&
                    "border-blue-border bg-blue-muted-fill text-blue-emphasis"
                )}
                onClick={() => setPreviewCommandsOpen((prev) => !prev)}
              >
                <TerminalIcon aria-hidden="true" className="size-4" />
              </Button>
            </div>

            <div className="flex flex-col gap-2">
              {previewRows.map((row, rIdx) => (
                <div
                  key={rIdx}
                  className={cn(
                    "grid gap-2",
                    row.length === 1 ? "grid-cols-1" : "grid-cols-2"
                  )}
                >
                  {row.map(({ item, index }) => {
                    const isActive = resolvedPreviewIdx === index
                    return (
                      <button
                        key={index}
                        type="button"
                        onClick={() => {
                          setSelected({ kind: "item", index })
                          setPreviewTappedIdx(index)
                          setPreviewCommandsOpen(false)
                        }}
                        className={cn(
                          "flex h-11 cursor-pointer items-center justify-center rounded-lg border px-3 text-body-small-medium transition-colors duration-150 motion-reduce:transition-none",
                          isActive
                            ? "border-blue-border bg-blue-muted-fill text-blue-emphasis"
                            : "border-border-gray bg-control-bg text-text-primary hover:bg-control-hover"
                        )}
                      >
                        <span
                          className={cn(
                            "truncate",
                            containsKhmer(item.label) && "leading-relaxed"
                          )}
                        >
                          {item.label || "Untitled"}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        </aside>
      ) : null}

      {/* Right Aside 2: Growth & Keyword Automation Rules */}
      {rulesOpen ? (
        <aside
          data-canvas-ui
          aria-label="Bot automation rules"
          className="flex w-full max-w-lg shrink-0 origin-right flex-col border-s border-border-gray bg-bg-primary transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] starting:translate-x-4 starting:opacity-0 max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-40 lg:relative lg:z-20 motion-reduce:transition-none"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border-gray px-5 py-3.5">
            <span className="text-body-medium text-text-primary">
              {isKm ? "ច្បាប់ឆ្លើយតបស្វ័យប្រវត្តិ" : "Automation & keyword rules"}
            </span>
            <Button
              type="button"
              mode="ghost"
              size="icon"
              aria-label="Close rules panel"
              onClick={() => setRightPanel(null)}
            >
              <XIcon aria-hidden="true" className="size-4" />
            </Button>
          </div>
          <ScrollArea
            className="min-h-0 flex-1"
            viewportClassName="overscroll-contain p-5"
          >
            <WaiterCheckoutPanel isKm={isKm} />
            <GrowthRulesPanel isKm={isKm} />
          </ScrollArea>
        </aside>
      ) : null}
    </div>
  )
}
