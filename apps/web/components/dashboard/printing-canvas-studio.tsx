"use client"

import * as React from "react"
import type {
  OrderDocumentType,
  ParcelLabelSize,
  PrintLocale,
  PrintPaperSize,
  StorePrintConfig,
} from "@hangbong/contracts"
import {
  Maximize2Icon,
  MinusIcon,
  PanelRightCloseIcon,
  PanelRightOpenIcon,
  PlusIcon,
  PrinterIcon,
  RotateCcwIcon,
  XIcon,
} from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import { Input } from "@workspace/ui/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@workspace/ui/components/ui/radio-group"
import { ScrollArea } from "@workspace/ui/components/ui/scroll-area"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Switch } from "@workspace/ui/components/ui/switch"
import {
  DOC_TYPE_LABELS,
  PAPER_SIZE_LABELS,
  PaperDocumentPreview,
  PaperFormatCard,
  type PrintPreviewZone,
  type PrintSampleScenarioId,
  type PrintStoreIdentity,
} from "@/components/dashboard/printing-paper-preview"
import { cn } from "@/lib/utils"

type ArtboardId = OrderDocumentType

interface ArtboardPos {
  x: number
  y: number
}

const DEFAULT_POSITIONS: Record<ArtboardId, ArtboardPos> = {
  receipt: { x: 48, y: 84 },
  parcel_label: { x: 372, y: 84 },
  invoice: { x: 736, y: 84 },
}

const ARTBOARD_ORDER: readonly ArtboardId[] = [
  "receipt",
  "parcel_label",
  "invoice",
]

const MIN_ZOOM = 0.45
const MAX_ZOOM = 1.75
const GRID_STEP = 24

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value))
}

export interface PrintingCanvasStudioProps {
  store: PrintStoreIdentity
  config: StorePrintConfig
  deviceAutoPrint: boolean
  canEdit: boolean
  isDirty: boolean
  saving: boolean
  testingPrint: boolean
  onConfigChange: (patch: Partial<StorePrintConfig>) => void
  onDeviceAutoPrintChange: (checked: boolean) => void
  onTestPrint: (size: PrintPaperSize) => void
  onSave: () => void
}

export function PrintingCanvasStudio({
  store,
  config,
  deviceAutoPrint,
  canEdit,
  isDirty,
  saving,
  testingPrint,
  onConfigChange,
  onDeviceAutoPrintChange,
  onTestPrint,
  onSave,
}: PrintingCanvasStudioProps) {
  const viewportRef = React.useRef<HTMLDivElement | null>(null)
  const headerInputRef = React.useRef<HTMLInputElement | null>(null)
  const footerInputRef = React.useRef<HTMLInputElement | null>(null)

  const [pan, setPan] = React.useState<{ x: number; y: number }>({
    x: 24,
    y: 16,
  })
  const [zoom, setZoom] = React.useState<number>(0.88)
  const [selectedBoard, setSelectedBoard] = React.useState<ArtboardId>(
    config.defaultDocumentType
  )
  const [positions, setPositions] =
    React.useState<Record<ArtboardId, ArtboardPos>>(DEFAULT_POSITIONS)
  const [scenario, setScenario] =
    React.useState<PrintSampleScenarioId>("paid_khqr")
  const [highlightZone, setHighlightZone] =
    React.useState<PrintPreviewZone>(null)
  const [inspectorOpen, setInspectorOpen] = React.useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  )
  const [isPanning, setIsPanning] = React.useState(false)
  const [draggingBoard, setDraggingBoard] = React.useState<ArtboardId | null>(
    null
  )

  const panDragRef = React.useRef<{
    pointerId: number | null
    startX: number
    startY: number
    baseX: number
    baseY: number
  }>({ pointerId: null, startX: 0, startY: 0, baseX: 0, baseY: 0 })

  const boardDragRef = React.useRef<{
    board: ArtboardId | null
    pointerId: number | null
    startX: number
    startY: number
    baseX: number
    baseY: number
  }>({ board: null, pointerId: null, startX: 0, startY: 0, baseX: 0, baseY: 0 })

  const zoomRef = React.useRef(zoom)
  const panRef = React.useRef(pan)
  React.useEffect(() => {
    zoomRef.current = zoom
    panRef.current = pan
  }, [pan, zoom])

  const zoomAroundPoint = React.useCallback(
    (nextZoomRaw: number, clientX?: number, clientY?: number) => {
      const el = viewportRef.current
      const prevZoom = zoomRef.current
      const nextZoom = clampZoom(nextZoomRaw)
      if (!el || Math.abs(nextZoom - prevZoom) < 0.001) {
        setZoom(nextZoom)
        return
      }
      const rect = el.getBoundingClientRect()
      const anchorX =
        clientX !== undefined ? clientX - rect.left : rect.width / 2
      const anchorY =
        clientY !== undefined ? clientY - rect.top : rect.height / 2
      const worldX = (anchorX - panRef.current.x) / prevZoom
      const worldY = (anchorY - panRef.current.y) / prevZoom
      setZoom(nextZoom)
      setPan({
        x: anchorX - worldX * nextZoom,
        y: anchorY - worldY * nextZoom,
      })
    },
    []
  )

  const fitAllArtboards = React.useCallback(() => {
    const el = viewportRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const usableWidth = Math.max(
      320,
      rect.width - (inspectorOpen && rect.width >= 1024 ? 336 : 32)
    )
    const usableHeight = Math.max(320, rect.height - 120)
    const contentWidth = 1140
    const contentHeight = 620
    const nextZoom = clampZoom(
      Math.min(usableWidth / contentWidth, usableHeight / contentHeight, 1)
    )
    const nextX = Math.max(16, (usableWidth - contentWidth * nextZoom) / 2)
    const nextY = Math.max(56, (usableHeight - contentHeight * nextZoom) / 2)
    setZoom(nextZoom)
    setPan({ x: nextX, y: nextY })
  }, [inspectorOpen])

  React.useEffect(() => {
    fitAllArtboards()
  }, [fitAllArtboards])

  React.useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const onWheel = (event: WheelEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest("[data-canvas-ui]")) return
      event.preventDefault()
      if (event.ctrlKey || event.metaKey) {
        const factor = Math.exp(-event.deltaY * 0.004)
        zoomAroundPoint(zoomRef.current * factor, event.clientX, event.clientY)
      } else {
        setPan((prev) => ({
          x: prev.x - event.deltaX,
          y: prev.y - event.deltaY,
        }))
      }
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [zoomAroundPoint])

  const handleCanvasPointerDown = (
    event: React.PointerEvent<HTMLDivElement>
  ) => {
    if (event.button !== 0 && event.button !== 1) return
    const target = event.target as HTMLElement | null
    if (
      target?.closest("[data-canvas-ui]") ||
      target?.closest("[data-artboard]")
    ) {
      return
    }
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

  const handleCanvasPointerMove = (
    event: React.PointerEvent<HTMLDivElement>
  ) => {
    if (panDragRef.current.pointerId === event.pointerId) {
      setPan({
        x: panDragRef.current.baseX + (event.clientX - panDragRef.current.startX),
        y: panDragRef.current.baseY + (event.clientY - panDragRef.current.startY),
      })
      return
    }
    if (
      boardDragRef.current.pointerId === event.pointerId &&
      boardDragRef.current.board
    ) {
      const board = boardDragRef.current.board
      const dx = (event.clientX - boardDragRef.current.startX) / zoomRef.current
      const dy = (event.clientY - boardDragRef.current.startY) / zoomRef.current
      setPositions((prev) => ({
        ...prev,
        [board]: {
          x: Math.round(boardDragRef.current.baseX + dx),
          y: Math.round(boardDragRef.current.baseY + dy),
        },
      }))
    }
  }

  const handleCanvasPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (panDragRef.current.pointerId === event.pointerId) {
      panDragRef.current.pointerId = null
      setIsPanning(false)
    }
    if (boardDragRef.current.pointerId === event.pointerId) {
      boardDragRef.current.pointerId = null
      boardDragRef.current.board = null
      setDraggingBoard(null)
    }
  }

  const startBoardDrag = (
    board: ArtboardId,
    event: React.PointerEvent<HTMLDivElement>
  ) => {
    if (event.button !== 0) return
    event.stopPropagation()
    setSelectedBoard(board)
    viewportRef.current?.setPointerCapture(event.pointerId)
    boardDragRef.current = {
      board,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      baseX: positions[board].x,
      baseY: positions[board].y,
    }
    setDraggingBoard(board)
  }

  const handleZoneClick = (
    board: ArtboardId,
    zone: Exclude<PrintPreviewZone, null>
  ) => {
    setSelectedBoard(board)
    setHighlightZone(zone)
    setInspectorOpen(true)
    if (!canEdit) return
    if (zone === "logo") {
      onConfigChange({ showStoreLogo: !config.showStoreLogo })
      return
    }
    if (zone === "qr") {
      onConfigChange({ showTrackingQr: !config.showTrackingQr })
      return
    }
    if (zone === "prices") {
      onConfigChange({
        hidePricesOnParcelLabel: !config.hidePricesOnParcelLabel,
      })
      return
    }
    if (zone === "header") {
      requestAnimationFrame(() => headerInputRef.current?.focus())
      return
    }
    if (zone === "footer") {
      requestAnimationFrame(() => footerInputRef.current?.focus())
    }
  }

  const paperForBoard = (board: ArtboardId): PrintPaperSize => {
    if (board === "parcel_label") return config.defaultParcelLabelSize
    if (board === "invoice") {
      return config.defaultPaperSize === "58mm"
        ? "80mm"
        : config.defaultPaperSize
    }
    return config.defaultPaperSize
  }

  const patternStep = GRID_STEP * zoom
  const patternOffsetX = ((pan.x % patternStep) + patternStep) % patternStep
  const patternOffsetY = ((pan.y % patternStep) + patternStep) % patternStep

  return (
    <div
      ref={viewportRef}
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handleCanvasPointerMove}
      onPointerUp={handleCanvasPointerUp}
      onPointerCancel={handleCanvasPointerUp}
      className={cn(
        "relative flex size-full touch-none overflow-hidden bg-bg-secondary select-none",
        isPanning || draggingBoard ? "cursor-grabbing" : "cursor-grab"
      )}
    >
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 size-full text-border-gray"
      >
        <defs>
          <pattern
            id="printing-canvas-dots"
            width={patternStep}
            height={patternStep}
            patternUnits="userSpaceOnUse"
            x={patternOffsetX}
            y={patternOffsetY}
          >
            <circle cx={1.5} cy={1.5} r={1.15} fill="currentColor" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#printing-canvas-dots)" />
      </svg>

      <div
        style={{
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          transformOrigin: "0 0",
        }}
        className="absolute top-0 left-0 will-change-transform"
      >
        {ARTBOARD_ORDER.map((board) => {
          const pos = positions[board]
          const isSelected = selectedBoard === board
          const boardPaper = paperForBoard(board)
          const isDefault = config.defaultDocumentType === board

          return (
            <div
              key={board}
              data-artboard={board}
              style={{
                transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
              }}
              onPointerDown={() => setSelectedBoard(board)}
              className="absolute top-0 left-0 flex flex-col gap-2"
            >
              <div
                onPointerDown={(event) => startBoardDrag(board, event)}
                className={cn(
                  "flex cursor-grab items-center justify-between gap-3 rounded-lg border px-2.5 py-1.5 active:cursor-grabbing",
                  isSelected
                    ? "border-blue-border bg-bg-primary text-text-primary"
                    : "border-border-gray bg-bg-primary/90 text-text-secondary hover:text-text-primary"
                )}
              >
                <div className="flex items-center gap-2">
                  <span className="text-body-mini-medium">
                    {DOC_TYPE_LABELS[board]}
                  </span>
                  <span className="font-mono text-body-micro-regular text-text-tertiary tabular-nums">
                    {PAPER_SIZE_LABELS[boardPaper]}
                  </span>
                  {isDefault ? (
                    <span className="rounded-full bg-blue-muted-fill px-1.5 py-0.5 text-body-micro-medium text-blue-emphasis">
                      Default
                    </span>
                  ) : null}
                </div>

                <button
                  type="button"
                  disabled={testingPrint}
                  aria-label={`Test print ${DOC_TYPE_LABELS[board]}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => onTestPrint(boardPaper)}
                  className="inline-flex size-6 cursor-pointer items-center justify-center rounded-sm text-text-secondary transition-colors duration-150 ease-out hover:bg-control-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 motion-reduce:transition-none"
                >
                  <PrinterIcon aria-hidden="true" className="size-3.5" />
                </button>
              </div>

              <div
                className={cn(
                  "rounded-xl p-1 transition-shadow duration-150 ease-out motion-reduce:transition-none",
                  isSelected
                    ? "ring-2 ring-blue-base"
                    : "ring-1 ring-border-gray hover:ring-text-tertiary"
                )}
              >
                <div
                  className={
                    boardPaper === "58mm"
                      ? "w-56"
                      : boardPaper === "80mm"
                        ? "w-72"
                        : boardPaper === "100x150"
                          ? "w-80"
                          : "w-96"
                  }
                >
                  <PaperDocumentPreview
                    config={config}
                    store={store}
                    docType={board}
                    paperSize={boardPaper}
                    scenario={scenario}
                    highlightZone={isSelected ? highlightZone : null}
                    onSelectZone={(zone) => handleZoneClick(board, zone)}
                  />
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Top-left floating bar */}
      <div
        data-canvas-ui
        className="absolute top-3 left-3 z-20 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-2 rounded-xl border border-border-gray bg-bg-primary/95 px-3 py-2 backdrop-blur-xs"
      >
        <div className="flex items-center gap-2 pe-1">
          <h1 className="text-body-small-medium text-text-primary">
            Printing &amp; labels
          </h1>
          <span className="hidden text-body-micro-regular text-text-tertiary xl:inline">
            Drag board to pan · Click paper zones to edit
          </span>
        </div>

        <span
          aria-hidden="true"
          className="hidden h-4 w-px bg-border-gray sm:block"
        />

        <div className="flex items-center gap-1">
          {(["paid_khqr", "cod_rider"] as const).map((id) => {
            const active = scenario === id
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => setScenario(id)}
                className={cn(
                  "cursor-pointer rounded-md px-2 py-1 text-body-mini-medium transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                  active
                    ? "bg-control-selected text-text-primary"
                    : "text-text-secondary hover:bg-control-hover hover:text-text-primary"
                )}
              >
                {id === "paid_khqr" ? "Paid (KHQR)" : "COD (Rider)"}
              </button>
            )
          })}
        </div>

        {canEdit ? (
          <Button
            type="button"
            mode="primary"
            size="small"
            disabled={!isDirty || saving}
            loading={{ isLoading: saving }}
            onClick={onSave}
          >
            Save changes
          </Button>
        ) : null}

        <Button
          type="button"
          mode="ghost"
          size="small"
          aria-label={inspectorOpen ? "Hide inspector" : "Show inspector"}
          iconStart={
            inspectorOpen ? (
              <PanelRightCloseIcon aria-hidden="true" className="size-4" />
            ) : (
              <PanelRightOpenIcon aria-hidden="true" className="size-4" />
            )
          }
          onClick={() => setInspectorOpen((prev) => !prev)}
        />
      </div>

      {/* Bottom-left floating zoom & fit controls */}
      <div
        data-canvas-ui
        className="absolute bottom-3 left-3 z-20 flex items-center gap-1 rounded-xl border border-border-gray bg-bg-primary/95 p-1 backdrop-blur-xs"
      >
        <Button
          type="button"
          mode="ghost"
          size="icon-xs"
          aria-label="Zoom out"
          disabled={zoom <= MIN_ZOOM}
          onClick={() => zoomAroundPoint(zoom - 0.12)}
        >
          <MinusIcon aria-hidden="true" className="size-3.5" />
        </Button>
        <button
          type="button"
          onClick={() => zoomAroundPoint(1)}
          className="min-w-12 cursor-pointer rounded-sm px-1.5 py-1 text-center font-mono text-body-micro-medium text-text-primary tabular-nums hover:bg-control-hover"
        >
          {Math.round(zoom * 100)}%
        </button>
        <Button
          type="button"
          mode="ghost"
          size="icon-xs"
          aria-label="Zoom in"
          disabled={zoom >= MAX_ZOOM}
          onClick={() => zoomAroundPoint(zoom + 0.12)}
        >
          <PlusIcon aria-hidden="true" className="size-3.5" />
        </Button>
        <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-border-gray" />
        <Button
          type="button"
          mode="ghost"
          size="icon-xs"
          aria-label="Fit all artboards"
          onClick={fitAllArtboards}
        >
          <Maximize2Icon aria-hidden="true" className="size-3.5" />
        </Button>
        <Button
          type="button"
          mode="ghost"
          size="icon-xs"
          aria-label="Reset artboard positions"
          onClick={() => {
            setPositions(DEFAULT_POSITIONS)
            fitAllArtboards()
          }}
        >
          <RotateCcwIcon aria-hidden="true" className="size-3.5" />
        </Button>
      </div>

      {/* Right floating Inspector */}
      {inspectorOpen ? (
        <aside
          data-canvas-ui
          aria-label="Print template inspector"
          className="absolute top-3 right-3 bottom-3 z-30 flex w-80 max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-xl border border-border-gray bg-bg-primary"
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border-gray px-4 py-3">
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-body-small-medium text-text-primary">
                {DOC_TYPE_LABELS[selectedBoard]} inspector
              </span>
              <span className="truncate font-mono text-body-micro-regular text-text-tertiary">
                {PAPER_SIZE_LABELS[paperForBoard(selectedBoard)]}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                type="button"
                mode="secondary"
                size="micro"
                disabled={testingPrint}
                loading={{ isLoading: testingPrint }}
                iconStart={<PrinterIcon aria-hidden="true" />}
                onClick={() => onTestPrint(paperForBoard(selectedBoard))}
              >
                Test print
              </Button>
              <Button
                type="button"
                mode="ghost"
                size="icon-xs"
                aria-label="Close inspector"
                onClick={() => setInspectorOpen(false)}
              >
                <XIcon aria-hidden="true" className="size-3.5" />
              </Button>
            </div>
          </div>

          <ScrollArea
            className="min-h-0 flex-1"
            viewportClassName="overscroll-contain p-4"
          >
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <span className="text-body-mini-medium text-text-secondary">
                  Artboard
                </span>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-bg-secondary p-1">
                  {ARTBOARD_ORDER.map((board) => {
                    const active = selectedBoard === board
                    return (
                      <button
                        key={board}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedBoard(board)}
                        className={cn(
                          "cursor-pointer truncate rounded-md px-2 py-1 text-body-micro-medium transition-colors duration-150 ease-out motion-reduce:transition-none",
                          active
                            ? "bg-bg-primary text-text-primary"
                            : "text-text-secondary hover:text-text-primary"
                        )}
                      >
                        {board === "parcel_label"
                          ? "Sticker"
                          : DOC_TYPE_LABELS[board]}
                      </button>
                    )
                  })}
                </div>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-body-mini-regular text-text-secondary">
                    Default view on print
                  </span>
                  <Switch
                    checked={config.defaultDocumentType === selectedBoard}
                    disabled={!canEdit}
                    onCheckedChange={(checked) => {
                      if (checked) {
                        onConfigChange({ defaultDocumentType: selectedBoard })
                      }
                    }}
                    aria-label="Set as default document view"
                  />
                </div>
              </div>

              <Separator />

              <div className="flex flex-col gap-2">
                <span className="text-body-mini-medium text-text-secondary">
                  {selectedBoard === "parcel_label"
                    ? "Parcel sticker size"
                    : "Receipt & invoice paper"}
                </span>
                {selectedBoard === "parcel_label" ? (
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { size: "100x150", label: "100×150", meta: "Sticker" },
                        { size: "80mm", label: "80mm", meta: "Roll" },
                        { size: "a4_4up", label: "4-up", meta: "A4" },
                      ] as const
                    ).map((item) => (
                      <PaperFormatCard
                        key={item.size}
                        size={item.size}
                        label={item.label}
                        meta={item.meta}
                        disabled={!canEdit}
                        selected={config.defaultParcelLabelSize === item.size}
                        onClick={() =>
                          onConfigChange({
                            defaultParcelLabelSize:
                              item.size as ParcelLabelSize,
                          })
                        }
                      />
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { size: "80mm", label: "80mm", meta: "Thermal" },
                        { size: "58mm", label: "58mm", meta: "Compact" },
                        { size: "a4", label: "A4", meta: "Sheet" },
                      ] as const
                    ).map((item) => (
                      <PaperFormatCard
                        key={item.size}
                        size={item.size}
                        label={item.label}
                        meta={item.meta}
                        disabled={!canEdit}
                        selected={config.defaultPaperSize === item.size}
                        onClick={() =>
                          onConfigChange({ defaultPaperSize: item.size })
                        }
                      />
                    ))}
                  </div>
                )}
              </div>

              <Separator />

              <div className="flex flex-col gap-2">
                <span className="text-body-mini-medium text-text-secondary">
                  Document language
                </span>
                <RadioGroup
                  value={config.locale}
                  disabled={!canEdit}
                  onValueChange={(v) =>
                    onConfigChange({ locale: v as PrintLocale })
                  }
                  className="flex flex-wrap items-center gap-3"
                >
                  <RadioGroupItem value="en">English</RadioGroupItem>
                  <RadioGroupItem value="km">Khmer</RadioGroupItem>
                  <RadioGroupItem value="both">Bilingual</RadioGroupItem>
                </RadioGroup>
              </div>

              <Separator />

              <div className="flex flex-col gap-3">
                <span className="text-body-mini-medium text-text-secondary">
                  Elements &amp; privacy
                </span>
                <div
                  onMouseEnter={() => setHighlightZone("logo")}
                  onMouseLeave={() => setHighlightZone(null)}
                  className="flex items-center justify-between gap-3"
                >
                  <span className="text-body-small-regular text-text-primary">
                    Store logo
                  </span>
                  <Switch
                    checked={config.showStoreLogo}
                    disabled={!canEdit}
                    onCheckedChange={(checked) =>
                      onConfigChange({ showStoreLogo: checked })
                    }
                    aria-label="Show store logo on invoices and receipts"
                  />
                </div>
                <div
                  onMouseEnter={() => setHighlightZone("qr")}
                  onMouseLeave={() => setHighlightZone(null)}
                  className="flex items-center justify-between gap-3"
                >
                  <span className="text-body-small-regular text-text-primary">
                    Tracking QR code
                  </span>
                  <Switch
                    checked={config.showTrackingQr}
                    disabled={!canEdit}
                    onCheckedChange={(checked) =>
                      onConfigChange({ showTrackingQr: checked })
                    }
                    aria-label="Show order tracking QR code"
                  />
                </div>
                <div
                  onMouseEnter={() => {
                    setSelectedBoard("parcel_label")
                    setHighlightZone("prices")
                  }}
                  onMouseLeave={() => setHighlightZone(null)}
                  className="flex items-center justify-between gap-3"
                >
                  <span className="text-body-small-regular text-text-primary">
                    Hide prices on sticker
                  </span>
                  <Switch
                    checked={config.hidePricesOnParcelLabel}
                    disabled={!canEdit}
                    onCheckedChange={(checked) => {
                      setSelectedBoard("parcel_label")
                      onConfigChange({ hidePricesOnParcelLabel: checked })
                    }}
                    aria-label="Hide item prices on parcel stickers by default"
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-body-small-regular text-text-primary">
                    Auto-open on paid order
                  </span>
                  <Switch
                    checked={config.autoPrint80mmOnPaid}
                    disabled={!canEdit}
                    onCheckedChange={(checked) =>
                      onConfigChange({ autoPrint80mmOnPaid: checked })
                    }
                    aria-label="Auto-open print preview when an order is paid"
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-body-small-regular text-text-primary">
                    Auto-print on this browser
                  </span>
                  <Switch
                    checked={deviceAutoPrint}
                    onCheckedChange={onDeviceAutoPrintChange}
                    aria-label="Enable auto-print on this browser"
                  />
                </div>
              </div>

              <Separator />

              <div className="flex flex-col gap-3">
                <span className="text-body-mini-medium text-text-secondary">
                  Header &amp; footer copy
                </span>
                <Input
                  ref={headerInputRef}
                  label="Header line"
                  disabled={!canEdit}
                  value={config.headerText}
                  onFocus={() => setHighlightZone("header")}
                  onBlur={() => setHighlightZone(null)}
                  onChange={(e) =>
                    onConfigChange({ headerText: e.target.value })
                  }
                  placeholder="Open daily 8:00 AM – 8:00 PM"
                  maxLength={240}
                />
                <Input
                  ref={footerInputRef}
                  label="English footer"
                  disabled={!canEdit}
                  value={config.footerTextEn}
                  onFocus={() => setHighlightZone("footer")}
                  onBlur={() => setHighlightZone(null)}
                  onChange={(e) =>
                    onConfigChange({ footerTextEn: e.target.value })
                  }
                  placeholder="Thank you for your order."
                  maxLength={400}
                />
                <Input
                  label="Khmer footer"
                  disabled={!canEdit}
                  value={config.footerTextKm}
                  onFocus={() => setHighlightZone("footer")}
                  onBlur={() => setHighlightZone(null)}
                  onChange={(e) =>
                    onConfigChange({ footerTextKm: e.target.value })
                  }
                  placeholder="អរគុណសម្រាប់ការបញ្ជាទិញរបស់អ្នក។"
                  maxLength={400}
                />
              </div>
            </div>
          </ScrollArea>
        </aside>
      ) : null}
    </div>
  )
}
