"use client"

import * as React from "react"

import { Button } from "@workspace/ui/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  type DialogOverlayZIndex,
} from "@workspace/ui/components/ui/dialog"
import { Input } from "@workspace/ui/components/ui/input"

type BarcodeDetectorLike = {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>
}

type BarcodeDetectorConstructor = {
  new (opts?: { formats?: string[] }): BarcodeDetectorLike
  getSupportedFormats?: () => Promise<string[]>
}

declare global {
  interface Window {
    BarcodeDetector?: BarcodeDetectorConstructor
  }
}

type CameraStatus = "idle" | "scanning" | "unsupported" | "error"

const BARCODE_FORMATS = [
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "code_128",
  "code_39",
  "qr_code",
] as const

export function BarcodeScannerDialog({
  open,
  onOpenChange,
  onDetected,
  title = "Scan barcode",
  description = "Scan with your camera or a USB/Bluetooth scanner, or type a code below.",
  overlayZIndex = "dialog",
  disablePortal = false,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDetected: (code: string) => void
  title?: string
  description?: string
  overlayZIndex?: DialogOverlayZIndex
  disablePortal?: boolean
}) {
  const formId = React.useId()
  const videoRef = React.useRef<HTMLVideoElement | null>(null)
  const streamRef = React.useRef<MediaStream | null>(null)
  const manualInputRef = React.useRef<HTMLInputElement | null>(null)
  const onDetectedRef = React.useRef(onDetected)
  const onOpenChangeRef = React.useRef(onOpenChange)

  const [manualCode, setManualCode] = React.useState("")
  const [manualError, setManualError] = React.useState<string | null>(null)
  const [cameraStatus, setCameraStatus] = React.useState<CameraStatus>("idle")

  React.useEffect(() => {
    onDetectedRef.current = onDetected
    onOpenChangeRef.current = onOpenChange
  })

  const stopCameraStream = React.useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
  }, [])

  const attachVideoElement = React.useCallback(
    (node: HTMLVideoElement | null) => {
      videoRef.current = node
      if (node && streamRef.current) {
        node.srcObject = streamRef.current
        void node.play().catch(() => {})
      }
    },
    []
  )

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        stopCameraStream()
        setCameraStatus("idle")
        setManualCode("")
        setManualError(null)
      }
      onOpenChangeRef.current(nextOpen)
    },
    [stopCameraStream]
  )

  React.useEffect(() => {
    if (!open) return

    let cancelled = false
    let timerId: number | null = null

    async function startScanner() {
      const detectorCtor =
        typeof window !== "undefined" ? window.BarcodeDetector : undefined
      const canCapture =
        typeof navigator !== "undefined" &&
        Boolean(navigator.mediaDevices?.getUserMedia)

      if (!canCapture || typeof detectorCtor !== "function") {
        await Promise.resolve()
        if (!cancelled) {
          setCameraStatus("unsupported")
          manualInputRef.current?.focus()
        }
        return
      }

      let formats: string[] = [...BARCODE_FORMATS]
      if (typeof detectorCtor.getSupportedFormats === "function") {
        const available = await detectorCtor
          .getSupportedFormats()
          .catch((): string[] => [])
        formats = BARCODE_FORMATS.filter((fmt) => available.includes(fmt))
      }
      if (cancelled) return

      if (formats.length === 0) {
        setCameraStatus("unsupported")
        manualInputRef.current?.focus()
        return
      }

      try {
        const detector = new detectorCtor({ formats })
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream
        setCameraStatus("scanning")

        const scanLoop = async () => {
          const videoEl = videoRef.current
          if (cancelled || !videoEl) return
          try {
            if (videoEl.readyState >= 2) {
              const hits = await detector.detect(videoEl)
              const raw = hits[0]?.rawValue?.trim()
              if (raw) {
                stopCameraStream()
                onDetectedRef.current(raw)
                handleOpenChange(false)
                return
              }
            }
          } catch {
            // Ignore single-frame detection errors while camera focuses.
          }
          if (!cancelled) {
            timerId = window.setTimeout(scanLoop, 250)
          }
        }

        timerId = window.setTimeout(scanLoop, 300)
      } catch {
        if (!cancelled) {
          setCameraStatus("error")
          manualInputRef.current?.focus()
        }
      }
    }

    void startScanner()

    return () => {
      cancelled = true
      if (timerId !== null) window.clearTimeout(timerId)
      stopCameraStream()
    }
  }, [handleOpenChange, open, stopCameraStream])

  const submitManual = (event: React.FormEvent) => {
    event.preventDefault()
    event.stopPropagation()
    const clean = manualCode.trim()
    if (!clean) {
      setManualError("Enter or scan a barcode before applying.")
      manualInputRef.current?.focus()
      return
    }
    onDetectedRef.current(clean)
    handleOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        variant="structured"
        size="md"
        contentPadding="regions"
        overlayZIndex={overlayZIndex}
        disablePortal={disablePortal}
        hasAccessibleTitle
        hasAccessibleDescription
      >
        <DialogHeader
          divider
          className="flex-row items-start justify-between gap-3"
        >
          <div className="flex min-w-0 flex-col gap-1">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </div>
          <DialogCloseButton aria-label="Close barcode scanner" />
        </DialogHeader>

        <DialogBody scrollShadow className="flex min-w-0 flex-col gap-4">
          {cameraStatus === "scanning" ? (
            <div className="min-w-0 max-w-full shrink-0 overflow-hidden rounded-xl border border-border-gray bg-bg-secondary">
              <video
                ref={attachVideoElement}
                playsInline
                muted
                aria-label="Live camera barcode viewfinder"
                className="aspect-video max-h-[36dvh] w-full max-w-full object-cover"
              />
            </div>
          ) : cameraStatus === "unsupported" ? (
            <p className="rounded-xl bg-bg-secondary px-3.5 py-2.5 text-body-small-regular text-text-secondary">
              Camera barcode scanning is unavailable in this browser. Focus the
              field below for a hardware scanner or type the code directly.
            </p>
          ) : cameraStatus === "error" ? (
            <p
              role="alert"
              className="rounded-xl border border-amber-border bg-amber-muted-fill px-3.5 py-2.5 text-body-small-regular text-amber-emphasis"
            >
              Could not access the camera. Enter or scan the barcode manually
              below.
            </p>
          ) : null}

          <form id={formId} onSubmit={submitManual}>
            <Input
              ref={manualInputRef}
              label="Barcode"
              placeholder="8850123456789"
              maxLength={64}
              value={manualCode}
              inputClassName="font-mono"
              reserveFeedbackSpace
              error={Boolean(manualError)}
              errorMessage={manualError ?? undefined}
              onChange={(event) => {
                if (manualError) setManualError(null)
                setManualCode(event.target.value)
              }}
            />
          </form>
        </DialogBody>

        <DialogFooter divider className="flex-wrap gap-2">
          <Button
            type="button"
            mode="secondary"
            onClick={() => handleOpenChange(false)}
          >
            Cancel
          </Button>
          <Button type="submit" form={formId} mode="primary">
            Apply barcode
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
