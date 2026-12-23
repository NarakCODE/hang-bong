"use client"

import * as React from "react"
import { RiExternalLinkLine, RiImageLine } from "@remixicon/react"

import { cx } from "@workspace/ui/utils/cx"

/** A photo that says so when it cannot load, instead of a broken image. */
export function BroadcastPhoto({
  src,
  className,
  isKm = false,
  compact = false,
}: {
  src: string | null
  className?: string
  isKm?: boolean
  /** Icon only, for thumbnails. */
  compact?: boolean
}) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null)

  if (!src || failedSrc === src) {
    return (
      <div
        className={cx(
          "flex flex-col items-center justify-center gap-1 bg-background-tertiary-default text-center text-caption-1-regular text-text-secondary",
          isKm && "leading-relaxed",
          className
        )}
      >
        <RiImageLine
          aria-hidden="true"
          className="size-5 shrink-0 text-foreground-icon-secondary"
        />
        {compact ? null : (
          <span className="px-3">
            {isKm
              ? "មិនអាចបង្ហាញរូបភាពនេះនៅទីនេះបានទេ"
              : "This photo can't be shown here"}
          </span>
        )}
      </div>
    )
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      onError={() => setFailedSrc(src)}
      className={cx(
        "object-cover outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10",
        className
      )}
    />
  )
}

export function BroadcastPreview({
  message,
  hasPhoto,
  photoSrc,
  buttonLabel,
  isKm = false,
}: {
  message: string
  hasPhoto: boolean
  photoSrc: string | null
  /** Null when the message has no button. */
  buttonLabel: string | null
  isKm?: boolean
}) {
  const text = message.trim().replaceAll("{{first_name}}", "Sokha")
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl rounded-es-sm bg-background-secondary-default">
        {hasPhoto ? (
          <BroadcastPhoto
            src={photoSrc}
            isKm={isKm}
            className="h-44 w-full shrink-0"
          />
        ) : null}
        <p
          className={cx(
            "min-w-0 p-3.5 text-body-regular leading-relaxed wrap-break-word whitespace-pre-wrap",
            text ? "text-text-primary" : "text-text-tertiary"
          )}
        >
          {text ||
            (isKm ? "សាររបស់អ្នកនឹងបង្ហាញនៅទីនេះ។" : "Your message will show here.")}
        </p>
      </div>
      {buttonLabel ? (
        <div className="flex min-w-0 items-center justify-center gap-1.5 rounded-xl bg-background-secondary-default px-3 py-2 text-body-2-medium leading-relaxed text-text-primary">
          <span className="min-w-0 truncate">{buttonLabel}</span>
          <RiExternalLinkLine
            aria-hidden="true"
            className="size-3.5 shrink-0 text-foreground-icon-secondary"
          />
        </div>
      ) : null}
    </div>
  )
}
