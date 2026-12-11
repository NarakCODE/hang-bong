"use client"

import * as React from "react"
import { ScanBarcodeIcon } from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { Input } from "@workspace/ui/components/ui/input"

type BarcodeDetectorLike = {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>
}

declare global {
  interface Window {
    BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike
  }
}

export function BarcodeScannerDialog({
  open,
  onOpenChange,
  onDetected,
  title = "Scan barcode",
  description = "Point your camera at a product barcode or enter the code manually.",
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDetected: (code: string) => void
  title?: string
  description?: string
}) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null)
  const [manualCode, setManualCode] = React.useState("")
  const [cameraError, setCameraError] = React.useState<string | null>(null)
  const [supportsDetector, setSupportsDetector] = React.useState(false)

  React.useEffect(() => {
    if (!open) return
    setCameraError(null)
    const hasDetector =
      typeof window !== "undefined" && typeof window.BarcodeDetector === "function"
    setSupportsDetector(hasDetector)

    let stream: MediaStream | null = null
    let cancelled = false
    let timerId: number | null = null

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Camera access is not supported in this browser.")
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play().catch(() => {})
        }
        if (hasDetector && window.BarcodeDetector) {
          const detector = new window.BarcodeDetector({
            formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code"],
          })
          const scanLoop = async () => {
            if (cancelled || !videoRef.current) return
            try {
              if (videoRef.current.readyState >= 2) {
                const hits = await detector.detect(videoRef.current)
                const raw = hits[0]?.rawValue?.trim()
                if (raw) {
                  onDetected(raw)
                  onOpenChange(false)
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
        }
      } catch {
        setCameraError("Could not start camera. Enter the barcode manually below.")
      }
    }

    void start()
    return () => {
      cancelled = true
      if (timerId !== null) window.clearTimeout(timerId)
      if (stream) {
        stream.getTracks().forEach((t) => t.stop())
      }
    }
  }, [onDetected, onOpenChange, open])

  const submitManual = (e: React.FormEvent) => {
    e.preventDefault()
    const clean = manualCode.trim()
    if (!clean) return
    onDetected(clean)
    setManualCode("")
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanBarcodeIcon className="size-4 text-text-secondary" aria-hidden="true" />
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {!cameraError ? (
            <div className="overflow-hidden rounded-lg border border-border-gray bg-bg-secondary">
              <video
                ref={videoRef}
                playsInline
                muted
                className="aspect-video w-full object-cover"
              />
            </div>
          ) : (
            <div className="rounded-lg border border-border-gray bg-bg-secondary p-4 text-body-s text-text-secondary">
              {cameraError}
            </div>
          )}

          {!supportsDetector && !cameraError ? (
            <p className="text-body-xs text-text-secondary">
              Automatic barcode detection is unavailable on this device. Type or paste the barcode below.
            </p>
          ) : null}

          <form onSubmit={submitManual} className="flex items-end gap-2">
            <div className="flex-1">
              <Input
                label="Manual barcode"
                placeholder="8850123456789"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
              />
            </div>
            <Button type="submit" mode="primary" disabled={!manualCode.trim()}>
              Apply
            </Button>
          </form>
        </DialogBody>
        <DialogFooter>
          <Button type="button" mode="secondary" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
