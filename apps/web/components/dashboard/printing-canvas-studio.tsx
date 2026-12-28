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
  RiAddLine,
  RiAnticlockwiseLine,
  RiCloseLine,
  RiFullscreenLine,
  RiPrinterLine,
  RiSettings3Line,
  RiSubtractLine,
} from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Switch } from "@workspace/ui/components/base/switch/switch"
import { Radio, RadioGroup } from "@workspace/ui/components/base/radio/radio"
import { Input } from "@workspace/ui/components/base/input/input"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { cx } from "@workspace/ui/utils/cx"
import { CanvasDotGrid } from "@/components/dashboard/bot-canvas-primitives"
import {
  DOC_TYPE_LABELS,
  PAPER_SIZE_LABELS,
  PaperDocumentPreview,
  PaperFormatCard,
  type PrintPreviewZone,
  type PrintSampleScenarioId,
  type PrintStoreIdentity,
} from "@/components/dashboard/printing-paper-preview"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"
import type { Locale } from "@/lib/hangbong-types"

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
  /** Discards the changes that are not saved yet. */
  onReset: () => void
  locale?: Locale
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
  onReset,
  locale = "en",
}: PrintingCanvasStudioProps) {
  const isKm = locale === "km"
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
    const usableWidth = Math.max(320, rect.width - 32)
    // Room for the actions above and the controls below.
    const usableHeight = Math.max(320, rect.height - 152)
    const contentWidth = 1140
    const contentHeight = 620
    const nextZoom = clampZoom(
      Math.min(usableWidth / contentWidth, usableHeight / contentHeight, 1)
    )
    const nextX = Math.max(16, (rect.width - contentWidth * nextZoom) / 2)
    const nextY = Math.max(56, (usableHeight - contentHeight * nextZoom) / 2)
    setZoom(nextZoom)
    setPan({ x: nextX, y: nextY })
  }, [])

  // The inspector takes its width from the canvas, so fit again when it moves.
  React.useEffect(() => {
    fitAllArtboards()
  }, [fitAllArtboards, inspectorOpen])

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
        x:
          panDragRef.current.baseX +
          (event.clientX - panDragRef.current.startX),
        y:
          panDragRef.current.baseY +
          (event.clientY - panDragRef.current.startY),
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

  return (
    <div className="relative flex size-full overflow-hidden">
      <h1 className="sr-only">
        {isKm ? "ការបោះពុម្ព និងស្លាក" : "Printing & labels"}
      </h1>
      <div
        ref={viewportRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        className={cx(
          "relative flex min-h-0 min-w-0 flex-1 touch-none overflow-hidden bg-background-secondary-default select-none",
          isPanning || draggingBoard ? "cursor-grabbing" : "cursor-grab"
        )}
      >
        <CanvasDotGrid
          id="printing-canvas-dots"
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
                  className={cx(
                    "flex cursor-grab items-center justify-between gap-3 rounded-lg border px-2.5 py-1.5 active:cursor-grabbing",
                    isSelected
                      ? "border-transparent bg-background-full text-text-primary"
                      : "border-border-button-default bg-background-full/90 text-text-secondary hover:text-text-primary"
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-body-2-medium">
                      {DOC_TYPE_LABELS[board]}
                    </span>
                    <span className="font-mono text-caption-1-regular text-text-tertiary tabular-nums">
                      {PAPER_SIZE_LABELS[boardPaper]}
                    </span>
                    {isDefault ? (
                      <span className="rounded-full bg-status-blue-background px-1.5 py-0.5 text-caption-1-medium text-accent-600">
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
                    className="inline-flex size-6 cursor-pointer items-center justify-center rounded-sm text-text-secondary transition-colors duration-150 ease-out hover:bg-background-secondary-default hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none disabled:opacity-50 motion-reduce:transition-none"
                  >
                    <RiPrinterLine aria-hidden="true" className="size-3.5" />
                  </button>
                </div>

                <div
                  className={cx(
                    "rounded-xl p-1 transition-shadow duration-150 ease-out motion-reduce:transition-none",
                    isSelected
                      ? "ring-2 ring-border-focus-ring"
                      : "ring-1 ring-border-button-default hover:ring-text-tertiary"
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

        {/* Top overlay bar, laid out like the chat bot canvas */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-2 p-3 sm:p-4">
          <div data-canvas-ui className="pointer-events-auto">
            <SegmentedControl
              aria-label={isKm ? "ការបញ្ជាទិញគំរូ" : "Sample order"}
              selectedKeys={[scenario]}
              onSelectionChange={(keys) => {
                const next = [...keys][0]
                if (next) setScenario(next as PrintSampleScenarioId)
              }}
            >
              <SegmentedControlItem id="paid_khqr">
                {isKm ? "បង់រួច (KHQR)" : "Paid (KHQR)"}
              </SegmentedControlItem>
              <SegmentedControlItem id="cod_rider">
                {isKm ? "COD (អ្នកដឹក)" : "COD (Rider)"}
              </SegmentedControlItem>
            </SegmentedControl>
          </div>

          <div
            data-canvas-ui
            className="pointer-events-auto flex flex-wrap items-center justify-end gap-2"
          >
            {canEdit && isDirty ? (
              <Button
                variant="secondary"
                size="small"
                type="button"
                disabled={saving}
                onClick={onReset}
              >
                {isKm ? "បោះបង់" : "Reset"}
              </Button>
            ) : null}
            <LoadingButton
              variant="secondary"
              size="small"
              iconOnly
              leadingIcon={RiPrinterLine}
              isLoading={testingPrint}
              type="button"
              disabled={testingPrint}
              aria-label={
                isKm
                  ? "បោះពុម្ពសាកល្បង"
                  : `Test print ${DOC_TYPE_LABELS[selectedBoard]}`
              }
              onClick={() => onTestPrint(paperForBoard(selectedBoard))}
            />
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiSettings3Line}
              type="button"
              aria-pressed={inspectorOpen}
              onClick={() => setInspectorOpen((prev) => !prev)}
              className={cx(
                inspectorOpen &&
                  "border-transparent bg-status-blue-background text-accent-600"
              )}
            >
              {isKm ? "កំណត់" : "Options"}
            </Button>
            {canEdit ? (
              <LoadingButton
                size="small"
                isLoading={saving}
                type="button"
                disabled={!isDirty || saving}
                onClick={onSave}
              >
                {isKm ? "រក្សាទុក" : "Save changes"}
              </LoadingButton>
            ) : null}
          </div>
        </div>

        {/* Floating bottom controls */}
        <div
          data-canvas-ui
          role="group"
          aria-label={isKm ? "ឧបករណ៍ផ្ទាំងរចនា" : "Canvas controls"}
          className="absolute bottom-6 left-1/2 z-20 flex max-w-[calc(100%-1.5rem)] origin-bottom -translate-x-1/2 items-center gap-1.5 overflow-x-auto rounded-2xl border border-border-button-default bg-background-full/95 px-3 py-2 backdrop-blur-xs transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-opacity starting:opacity-0 motion-safe:starting:translate-y-2 motion-safe:starting:scale-[0.97]"
        >
          <span className="max-w-36 truncate ps-1.5 text-body-medium text-text-primary max-sm:hidden">
            {DOC_TYPE_LABELS[selectedBoard]}
          </span>
          <span
            aria-hidden="true"
            className="mx-1 h-6 w-px shrink-0 bg-separator-border max-sm:hidden"
          />
          <div className="flex items-center gap-1">
            <IconButton
              icon={RiSubtractLine}
              type="button"
              aria-label={isKm ? "បង្រួម" : "Zoom out"}
              disabled={zoom <= MIN_ZOOM}
              onClick={() => zoomAroundPoint(zoom - 0.12)}
            />
            <button
              type="button"
              aria-label={
                isKm
                  ? `${Math.round(zoom * 100)}%, កំណត់ពង្រីក 100%`
                  : `${Math.round(zoom * 100)}%, reset zoom to 100%`
              }
              onClick={() => zoomAroundPoint(1)}
              className="min-w-12 cursor-pointer rounded-md px-1.5 py-1.5 text-center font-mono text-body-medium text-text-primary tabular-nums hover:bg-background-secondary-default focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
            >
              {Math.round(zoom * 100)}%
            </button>
            <IconButton
              icon={RiAddLine}
              type="button"
              aria-label={isKm ? "ពង្រីក" : "Zoom in"}
              disabled={zoom >= MAX_ZOOM}
              onClick={() => zoomAroundPoint(zoom + 0.12)}
            />
            <IconButton
              icon={RiFullscreenLine}
              type="button"
              aria-label={isKm ? "សមល្មមផ្ទាំង" : "Fit all documents"}
              onClick={fitAllArtboards}
            />
            <IconButton
              icon={RiAnticlockwiseLine}
              type="button"
              aria-label={isKm ? "កំណត់ទីតាំងដើម" : "Reset document positions"}
              onClick={() => {
                setPositions(DEFAULT_POSITIONS)
                fitAllArtboards()
              }}
            />
          </div>
        </div>
      </div>

      {/* Right aside: the options of the selected document */}
      {inspectorOpen ? (
        <aside
          data-canvas-ui
          aria-label="Print options"
          className="flex w-80 max-w-full shrink-0 origin-right flex-col border-s border-border-button-default bg-background-full transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-opacity max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-40 lg:relative lg:z-20 starting:opacity-0 motion-safe:starting:translate-x-4"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border-button-default px-4 py-3">
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-body-medium text-text-primary">
                {DOC_TYPE_LABELS[selectedBoard]}
              </span>
              <span className="truncate font-mono text-caption-1-regular text-text-tertiary">
                {PAPER_SIZE_LABELS[paperForBoard(selectedBoard)]}
              </span>
            </div>
            <IconButton
              icon={RiCloseLine}
              type="button"
              aria-label={isKm ? "បិទ" : "Close print options"}
              onClick={() => setInspectorOpen(false)}
            />
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <span className="text-body-2-medium text-text-secondary">
                  Document
                </span>
                <SegmentedControl
                  aria-label="Document"
                  className="w-full"
                  selectedKeys={[selectedBoard]}
                  onSelectionChange={(keys) => {
                    const next = [...keys][0]
                    if (next) setSelectedBoard(next as ArtboardId)
                  }}
                >
                  {ARTBOARD_ORDER.map((board) => (
                    <SegmentedControlItem
                      key={board}
                      id={board}
                      className="flex-1"
                    >
                      {board === "parcel_label"
                        ? "Sticker"
                        : DOC_TYPE_LABELS[board]}
                    </SegmentedControlItem>
                  ))}
                </SegmentedControl>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-body-2-regular text-text-secondary">
                    Default view on print
                  </span>
                  <Switch
                    aria-label="Set as default document view"
                    isSelected={config.defaultDocumentType === selectedBoard}
                    onChange={(checked) => {
                      if (checked) {
                        onConfigChange({ defaultDocumentType: selectedBoard })
                      }
                    }}
                    isDisabled={!canEdit}
                  />
                </div>
              </div>

              <div
                role="separator"
                className="h-px w-full shrink-0 bg-separator-border"
              />

              <div className="flex flex-col gap-2">
                <span className="text-body-2-medium text-text-secondary">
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

              <div
                role="separator"
                className="h-px w-full shrink-0 bg-separator-border"
              />

              <div className="flex flex-col gap-2">
                <span className="text-body-2-medium text-text-secondary">
                  Document language
                </span>
                <RadioGroup
                  value={config.locale}
                  isDisabled={!canEdit}
                  aria-label="Document language"
                  orientation="horizontal"
                  onChange={(v) => onConfigChange({ locale: v as PrintLocale })}
                >
                  <Radio value="en">English</Radio>
                  <Radio value="km">Khmer</Radio>
                  <Radio value="both">Bilingual</Radio>
                </RadioGroup>
              </div>

              <div
                role="separator"
                className="h-px w-full shrink-0 bg-separator-border"
              />

              <div className="flex flex-col gap-3">
                <span className="text-body-2-medium text-text-secondary">
                  Elements &amp; privacy
                </span>
                <div
                  onMouseEnter={() => setHighlightZone("logo")}
                  onMouseLeave={() => setHighlightZone(null)}
                  className="flex items-center justify-between gap-3"
                >
                  <span className="text-body-regular text-text-primary">
                    Store logo
                  </span>
                  <Switch
                    aria-label="Show store logo on invoices and receipts"
                    isSelected={config.showStoreLogo}
                    onChange={(checked) =>
                      onConfigChange({ showStoreLogo: checked })
                    }
                    isDisabled={!canEdit}
                  />
                </div>
                <div
                  onMouseEnter={() => setHighlightZone("qr")}
                  onMouseLeave={() => setHighlightZone(null)}
                  className="flex items-center justify-between gap-3"
                >
                  <span className="text-body-regular text-text-primary">
                    Tracking QR code
                  </span>
                  <Switch
                    aria-label="Show order tracking QR code"
                    isSelected={config.showTrackingQr}
                    onChange={(checked) =>
                      onConfigChange({ showTrackingQr: checked })
                    }
                    isDisabled={!canEdit}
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
                  <span className="text-body-regular text-text-primary">
                    Hide prices on sticker
                  </span>
                  <Switch
                    aria-label="Hide item prices on parcel stickers by default"
                    isSelected={config.hidePricesOnParcelLabel}
                    onChange={(checked) => {
                      setSelectedBoard("parcel_label")
                      onConfigChange({ hidePricesOnParcelLabel: checked })
                    }}
                    isDisabled={!canEdit}
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-body-regular text-text-primary">
                    Auto-open on paid order
                  </span>
                  <Switch
                    aria-label="Auto-open print preview when an order is paid"
                    isSelected={config.autoPrint80mmOnPaid}
                    onChange={(checked) =>
                      onConfigChange({ autoPrint80mmOnPaid: checked })
                    }
                    isDisabled={!canEdit}
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-body-regular text-text-primary">
                    Auto-print on this browser
                  </span>
                  <Switch
                    aria-label="Enable auto-print on this browser"
                    isSelected={deviceAutoPrint}
                    onChange={onDeviceAutoPrintChange}
                  />
                </div>
              </div>

              <div
                role="separator"
                className="h-px w-full shrink-0 bg-separator-border"
              />

              <div className="flex flex-col gap-3">
                <span className="text-body-2-medium text-text-secondary">
                  Header &amp; footer copy
                </span>
                <Input
                  ref={headerInputRef}
                  label="Header line"
                  isDisabled={!canEdit}
                  value={config.headerText}
                  onFocus={() => setHighlightZone("header")}
                  onBlur={() => setHighlightZone(null)}
                  placeholder="Open daily 8:00 AM – 8:00 PM"
                  maxLength={240}
                  onChange={(value) => onConfigChange({ headerText: value })}
                />
                <Input
                  ref={footerInputRef}
                  label="English footer"
                  isDisabled={!canEdit}
                  value={config.footerTextEn}
                  onFocus={() => setHighlightZone("footer")}
                  onBlur={() => setHighlightZone(null)}
                  placeholder="Thank you for your order."
                  maxLength={400}
                  onChange={(value) => onConfigChange({ footerTextEn: value })}
                />
                <Input
                  label="Khmer footer"
                  isDisabled={!canEdit}
                  value={config.footerTextKm}
                  onFocus={() => setHighlightZone("footer")}
                  onBlur={() => setHighlightZone(null)}
                  placeholder="អរគុណសម្រាប់ការបញ្ជាទិញរបស់អ្នក។"
                  maxLength={400}
                  onChange={(value) => onConfigChange({ footerTextKm: value })}
                />
              </div>
            </div>
          </div>
        </aside>
      ) : null}
    </div>
  )
}
