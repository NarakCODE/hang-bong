"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import {
  RiFileExcel2Line,
  RiFileImageLine,
  RiFileTextLine,
  RiUploadCloud2Line,
} from "@remixicon/react"

import { useTemplateCopy } from "@workspace/ui/components/foundations/template-copy/template-copy"
import { cx } from "@workspace/ui/utils/cx"

/**
 * Figma sources: Board UI → "Upload file" (node 4105:25269),
 * "Upload in progress" (node 4107:27192), and the complete state
 * (node 4107:30456).
 *
 * Interactive drag-and-drop file upload with validation, a perimeter progress
 * indicator, animated content transitions, and either a simulated single-file
 * callback (`onUploadComplete`) or a real async upload handler (`onUpload`).
 */

const DEFAULT_MAX_BYTES = 8 * 1024 * 1024
const DEFAULT_EXTENSIONS = ["pdf", "jpg", "jpeg", "png", "xlsx"] as const

type UploadPhase = "idle" | "uploading" | "complete"
type StaggerState = "shown" | "hiding" | "hidden"

export interface FileUploadProps {
  /** Called after the progress and success states finish (simulated mode). */
  onUploadComplete?: (file: File) => void
  /** Real upload handler; drives progress from real callbacks and only shows success when returning true. */
  onUpload?: (
    files: File[],
    helpers: { onProgress: (percent: number) => void }
  ) => Promise<boolean>
  /** Accepted filename extensions without dots. */
  allowedExtensions?: readonly string[]
  /** Maximum accepted file size in bytes. */
  maxBytes?: number
  /** Allow selecting or dropping multiple files (for `onUpload`). */
  multiple?: boolean
  /** Cap shown in helper text and applied before calling `onUpload`. */
  maxFiles?: number
  disabled?: boolean
  /** Overrides the icon shown while a file uploads. */
  renderFileIcon?: (file: File) => ReactNode
  className?: string
}

export function formatFileSize(bytes: number) {
  if (bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024)
    return `${mb >= 10 ? Math.round(mb) : Math.round(mb * 10) / 10} MB`
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function extensionFor(fileName: string) {
  return fileName.split(".").pop()?.toLowerCase() ?? ""
}

function DefaultFileIcon({ file }: { file: File }) {
  const extension = extensionFor(file.name)
  const Icon =
    extension === "xlsx"
      ? RiFileExcel2Line
      : ["jpg", "jpeg", "png", "webp", "gif", "avif"].includes(extension)
        ? RiFileImageLine
        : RiFileTextLine

  return (
    <Icon
      className="size-6 shrink-0 text-foreground-icon-secondary"
      aria-hidden="true"
    />
  )
}

/** Drives the text-reveal states defined in boardui/index.css. */
function useStaggerState(active: boolean): StaggerState {
  const [prevActive, setPrevActive] = useState(active)
  const [hiding, setHiding] = useState(false)

  if (prevActive !== active) {
    setPrevActive(active)
    setHiding(!active)
  }

  useEffect(() => {
    if (!hiding) return
    const timer = setTimeout(() => setHiding(false), 140)
    return () => clearTimeout(timer)
  }, [hiding])

  return active ? "shown" : hiding ? "hiding" : "hidden"
}

const staggerContainer = (state: StaggerState) =>
  cx(
    "t-stagger",
    state === "shown" && "is-shown",
    state === "hiding" && "is-hiding"
  )

const statusSwapLine = (state: StaggerState) =>
  cx(
    state === "shown" &&
      "translate-y-0 opacity-100 [transition:opacity_180ms_var(--stagger-ease),translate_180ms_var(--stagger-ease)]",
    state === "hiding" &&
      "translate-y-0 opacity-0 [transition:opacity_var(--stagger-exit-dur)_var(--stagger-ease)]",
    state === "hidden" && "translate-y-1 opacity-0 transition-none",
    "motion-reduce:translate-y-0 motion-reduce:[transition:opacity_var(--stagger-exit-dur)_var(--stagger-ease)]"
  )

/** Rounded-rect progress path beginning at top-center and running clockwise. */
function ringPath(
  width: number,
  height: number,
  inset: number,
  radius: number
) {
  const x0 = inset
  const y0 = inset
  const x1 = width - inset
  const y1 = height - inset
  const arc = (endX: number, endY: number) =>
    `A ${radius} ${radius} 0 0 1 ${endX} ${endY}`

  return [
    `M ${width / 2} ${y0}`,
    `H ${x1 - radius}`,
    arc(x1, y0 + radius),
    `V ${y1 - radius}`,
    arc(x1 - radius, y1),
    `H ${x0 + radius}`,
    arc(x0, y1 - radius),
    `V ${y0 + radius}`,
    arc(x0 + radius, y0),
    "Z",
  ].join(" ")
}

export function FileUpload({
  onUploadComplete,
  onUpload,
  allowedExtensions = DEFAULT_EXTENSIONS,
  maxBytes = DEFAULT_MAX_BYTES,
  multiple = false,
  maxFiles,
  disabled = false,
  renderFileIcon,
  className,
}: FileUploadProps) {
  const localize = useTemplateCopy()
  const [phase, setPhase] = useState<UploadPhase>("idle")
  const [progress, setProgress] = useState(0)
  const [file, setFile] = useState<File | null>(null)
  const [batchCount, setBatchCount] = useState(0)
  const [batchBytes, setBatchBytes] = useState(0)
  const [rejection, setRejection] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)

  const inputRef = useRef<HTMLInputElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const mountedRef = useRef(true)
  const [box, setBox] = useState({ width: 533, height: 164 })
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  useEffect(() => {
    const element = boxRef.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const { width, height } = entry.contentRect
      if (width > 0) setBox({ width, height })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    mountedRef.current = true
    const pending = timers.current
    return () => {
      mountedRef.current = false
      pending.forEach(clearTimeout)
    }
  }, [])

  const showRejection = (message: string) => {
    setRejection(message)
    timers.current.push(setTimeout(() => setRejection(null), 2600))
  }

  const startUpload = (incoming: File[]) => {
    if (incoming.length === 0 || disabled) return
    const normalized = allowedExtensions.map((value) => value.toLowerCase())
    const limited =
      multiple && maxFiles !== undefined ? incoming.slice(0, maxFiles) : multiple ? incoming : [incoming[0]!]
    const valid = limited.filter((item) => {
      const extension = extensionFor(item.name)
      return normalized.includes(extension) && item.size <= maxBytes
    })

    if (valid.length === 0) {
      const first = limited[0]!
      const extension = extensionFor(first.name)
      if (!normalized.includes(extension)) {
        showRejection(
          `Only ${allowedExtensions.map((value) => value.toUpperCase()).join(", ")} files are supported`
        )
      } else {
        showRejection(`That file is larger than ${formatFileSize(maxBytes)}`)
      }
      return
    }

    const firstFile = valid[0]!
    setFile(firstFile)
    setBatchCount(valid.length)
    setBatchBytes(valid.reduce((sum, item) => sum + item.size, 0))
    setProgress(0)
    setPhase("uploading")

    if (onUpload) {
      void (async () => {
        try {
          const ok = await onUpload(valid, {
            onProgress: (percent) => {
              if (!mountedRef.current) return
              setProgress(Math.max(0, Math.min(100, Math.round(percent))))
            },
          })
          if (!mountedRef.current) return
          if (!ok) {
            setPhase("idle")
            setFile(null)
            return
          }
          setProgress(100)
          setPhase("complete")
          timers.current.push(
            setTimeout(() => {
              if (!mountedRef.current) return
              setPhase("idle")
              setFile(null)
            }, 900)
          )
        } catch {
          if (!mountedRef.current) return
          setPhase("idle")
          setFile(null)
        }
      })()
      return
    }

    let value = 0
    const tick = () => {
      value = Math.min(100, value + 2 + Math.random() * 5)
      setProgress(Math.round(value))
      if (value < 100) {
        timers.current.push(setTimeout(tick, 90))
        return
      }

      setPhase("complete")
      timers.current.push(
        setTimeout(() => {
          onUploadComplete?.(firstFile)
          setPhase("idle")
          setFile(null)
        }, 1600)
      )
    }
    timers.current.push(setTimeout(tick, 250))
  }

  const busy = phase !== "idle"
  const interactive = !busy && !disabled
  const progressPath = ringPath(box.width, box.height, 1, 15)
  const idleReveal = useStaggerState(!busy)
  const busyReveal = useStaggerState(busy)
  const uploadingLine = useStaggerState(phase === "uploading")
  const completeLine = useStaggerState(phase === "complete")
  const allowedLabel = allowedExtensions
    .filter((extension) => extension.toLowerCase() !== "jpeg")
    .map((extension) => extension.toUpperCase())
    .join(", ")

  return localize(
    <div
      ref={boxRef}
      role="button"
      tabIndex={interactive ? 0 : -1}
      aria-disabled={disabled || undefined}
      aria-label={multiple ? "Upload files" : "Upload a file"}
      onClick={() => interactive && inputRef.current?.click()}
      onKeyDown={(event) => {
        if (interactive && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault()
          inputRef.current?.click()
        }
      }}
      onDragOver={(event) => {
        event.preventDefault()
        if (interactive) {
          event.dataTransfer.dropEffect = "copy"
          setDragOver(true)
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(event) => {
        event.preventDefault()
        event.stopPropagation()
        setDragOver(false)
        const droppedFiles = Array.from(event.dataTransfer.files ?? [])
        if (droppedFiles.length > 0 && interactive) startUpload(droppedFiles)
      }}
      className={cx(
        "group relative h-41 w-full shrink-0 rounded-2xl outline-none",
        "transition-colors duration-[220ms] ease-[var(--stagger-ease)] motion-reduce:transition-none",
        busy
          ? "bg-background-primary-default"
          : disabled
            ? "cursor-not-allowed bg-background-secondary-default opacity-60"
            : "cursor-pointer bg-background-secondary-default",
        "focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:ring-offset-2",
        className
      )}
    >
      <input
        ref={inputRef}
        type="file"
        multiple={multiple}
        aria-label={
          multiple ? "Choose files to upload" : "Choose a file to upload"
        }
        accept={allowedExtensions.map((extension) => `.${extension}`).join(",")}
        className="sr-only"
        tabIndex={-1}
        disabled={disabled || busy}
        onChange={(event) => {
          const selectedFiles = Array.from(event.target.files ?? [])
          event.target.value = ""
          if (selectedFiles.length > 0) startUpload(selectedFiles)
        }}
      />

      <div
        aria-hidden="true"
        className={cx(
          "pointer-events-none absolute inset-0 rounded-2xl border-2 border-dashed",
          dragOver
            ? "border-border-button-active"
            : "border-border-checkbox-default group-hover:border-border-button-active",
          "transition-[opacity,border-color] duration-[220ms] ease-[var(--stagger-ease)] motion-reduce:transition-opacity motion-reduce:duration-[140ms]",
          busy ? "opacity-0 duration-[140ms]" : "opacity-100"
        )}
      />

      <svg
        aria-hidden="true"
        viewBox={`0 0 ${box.width} ${box.height}`}
        preserveAspectRatio="none"
        className={cx(
          "pointer-events-none absolute inset-0 size-full transition-opacity duration-[220ms] ease-[var(--stagger-ease)] motion-reduce:duration-[140ms]",
          busy ? "opacity-100" : "opacity-0 duration-[140ms]"
        )}
      >
        <rect
          x={1}
          y={1}
          width={box.width - 2}
          height={box.height - 2}
          rx={15}
          fill="none"
          stroke="var(--color-border-button-default)"
          strokeWidth={2}
        />
        <path
          d={progressPath}
          fill="none"
          stroke="var(--color-accent-400)"
          strokeWidth={2}
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={`${busy ? (progress >= 100 ? 102 : progress) : 0} 200`}
          className="transition-[stroke-dasharray] duration-200 ease-linear motion-reduce:transition-none"
        />
      </svg>

      <div
        aria-hidden="true"
        className={cx(
          "absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-md bg-accent-400 px-1.5 py-0.5",
          "text-caption-1-medium whitespace-nowrap text-white tabular-nums",
          busy
            ? "translate-y-0 opacity-100 [transition:opacity_200ms_var(--stagger-ease),translate_220ms_var(--stagger-ease)]"
            : "-translate-y-1.5 opacity-0 [transition:opacity_var(--stagger-exit-dur)_var(--stagger-ease)]",
          "motion-reduce:translate-y-0 motion-reduce:[transition:opacity_var(--stagger-exit-dur)_var(--stagger-ease)]"
        )}
      >
        {progress}%
      </div>

      <div
        className={cx(
          "absolute inset-0 flex flex-col items-center justify-center gap-3.5 px-4",
          staggerContainer(idleReveal),
          busy && "pointer-events-none"
        )}
      >
        <span className="t-stagger-line t-stagger-line--1 flex size-10 items-center justify-center rounded-full bg-file-upload-icon-background p-2.5">
          <RiUploadCloud2Line
            className="size-6 shrink-0 text-file-upload-icon-foreground transition-colors duration-150 ease group-hover:text-file-upload-icon-foreground-hover"
            aria-hidden="true"
          />
        </span>
        <div className="flex flex-col items-center gap-2 text-center">
          <p
            className={cx(
              "t-stagger-line t-stagger-line--2 text-body-medium",
              rejection ? "text-text-error-primary" : "text-text-secondary"
            )}
          >
            {rejection ?? (
              <>
                Drag and drop to upload or{" "}
                <span className="text-accent-500">select</span>
              </>
            )}
          </p>
          <p className="t-stagger-line t-stagger-line--3 text-body-2-regular text-text-tertiary">
            {allowedLabel} (max {formatFileSize(maxBytes)}
            {maxFiles !== undefined ? ` · ${maxFiles} files` : ""})
          </p>
        </div>
      </div>

      <div
        className={cx(
          "absolute inset-0 flex flex-col items-center justify-center px-4",
          staggerContainer(busyReveal),
          !busy && "pointer-events-none"
        )}
      >
        <span className="t-stagger-line t-stagger-line--1 flex size-10 items-center justify-center rounded-full border border-border-button-default bg-background-primary-default p-2">
          {file &&
            (renderFileIcon ? (
              renderFileIcon(file)
            ) : (
              <DefaultFileIcon file={file} />
            ))}
        </span>
        <p className="t-stagger-line t-stagger-line--2 mt-3.5 max-w-[90%] truncate text-body-medium text-text-primary">
          {batchCount > 1 ? `${batchCount} files` : file?.name}
        </p>
        <div className="t-stagger-line t-stagger-line--3 relative mt-1 h-4.5 w-full">
          <p
            className={cx(
              "absolute inset-x-0 text-center text-body-2-regular text-text-secondary",
              statusSwapLine(uploadingLine)
            )}
          >
            Uploading {file ? formatFileSize(batchCount > 1 ? batchBytes : file.size) : ""}
            …
          </p>
          <p
            className={cx(
              "absolute inset-x-0 text-center text-body-2-regular text-text-secondary",
              statusSwapLine(completeLine)
            )}
          >
            Uploaded
          </p>
        </div>
      </div>
    </div>
  )
}
