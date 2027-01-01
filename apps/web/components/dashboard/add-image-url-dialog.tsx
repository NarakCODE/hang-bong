"use client"

import * as React from "react"
import { RiCloseLine, RiErrorWarningLine, RiImageLine } from "@remixicon/react"

import { Chip, type ChipColor } from "@workspace/ui/components/base/badges/chip"
import { Button } from "@workspace/ui/components/base/buttons/button"
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { Spinner } from "@workspace/ui/components/base/spinner/spinner"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { cx } from "@workspace/ui/utils/cx"
import type { Locale } from "@/lib/hangbong-types"
import {
  parseProductImageUrlBatch,
  removeUrlBatchLine,
  type ProductImageUrlStatus,
} from "@/lib/image-url-input"

const PREVIEW_TIMEOUT_MS = 12_000

export interface AddImageUrlModalContentProps {
  locale: Locale
  storeId: string
  existingUrls: readonly string[]
  maxAdd: number
  onClose: () => void
  onAdd: (urls: string[]) => void
}

type PreviewRowStatus =
  | Exclude<ProductImageUrlStatus, "valid">
  | "loading"
  | "loaded"
  | "failed"

function getStatusMeta(
  status: PreviewRowStatus,
  isKm: boolean
): { label: string; color: ChipColor; detail?: string } {
  switch (status) {
    case "loaded":
      return {
        label: isKm ? "រួចរាល់" : "Loaded",
        color: "lime",
      }
    case "loading":
      return {
        label: isKm ? "កំពុងពិនិត្យ" : "Checking",
        color: "neutral",
      }
    case "failed":
      return {
        label: isKm ? "មិនអាចផ្ទុក" : "Failed",
        color: "rose",
        detail: isKm
          ? "សូមប្រើតំណភ្ជាប់រូបភាព https:// ផ្ទាល់ មិនមែនគេហទំព័រ ឬតំណ Drive ទេ។"
          : "Use a direct https:// image link, not a webpage or Drive view link.",
      }
    case "insecure_protocol":
      return {
        label: isKm ? "ត្រូវការ HTTPS" : "HTTPS only",
        color: "rose",
        detail: isKm
          ? "សូមប្រើតំណភ្ជាប់ដែលចាប់ផ្ដើមដោយ https://"
          : "Only direct https:// URLs are supported.",
      }
    case "forbidden_url":
      return {
        label: isKm ? "មិនអនុញ្ញាត" : "Blocked",
        color: "rose",
        detail: isKm
          ? "តំណភ្ជាប់នេះមិនត្រូវបានអនុញ្ញាតសម្រាប់ហាងនេះទេ។"
          : "This URL cannot be attached to this store.",
      }
    case "duplicate":
      return {
        label: isKm ? "ស្ទួន" : "Duplicate",
        color: "yellow",
        detail: isKm
          ? "រូបភាពនេះមានរួចហើយ ឬត្រូវបានបិទភ្ជាប់ស្ទួន។"
          : "Already added or repeated above.",
      }
    case "over_limit":
      return {
        label: isKm ? "លើសកំណត់" : "Over limit",
        color: "yellow",
        detail: isKm
          ? "លើសចំនួនរូបភាពអតិបរមា ១០ សន្លឹក។"
          : "Exceeds the 10-photo limit.",
      }
    case "invalid_url":
      return {
        label: isKm ? "មិនត្រឹមត្រូវ" : "Invalid URL",
        color: "rose",
        detail: isKm
          ? "សូមបញ្ចូលតំណភ្ជាប់ URL ដែលត្រឹមត្រូវ។"
          : "Enter a valid https:// URL.",
      }
  }
}

export function AddImageUrlModalContent({
  locale,
  storeId,
  existingUrls,
  maxAdd,
  onClose,
  onAdd,
}: AddImageUrlModalContentProps) {
  const isKm = locale === "km"
  const formId = React.useId()
  const [text, setText] = React.useState("")
  const [previewStates, setPreviewStates] = React.useState<
    Partial<Record<string, "loaded" | "failed">>
  >({})
  const imgRefs = React.useRef<Record<string, HTMLImageElement | null>>({})

  const items = React.useMemo(
    () =>
      parseProductImageUrlBatch({
        text,
        existingUrls,
        maxAdd,
        storeId,
      }),
    [text, existingUrls, maxAdd, storeId]
  )

  const validUrls = React.useMemo(
    () => items.filter((item) => item.status === "valid").map((item) => item.url),
    [items]
  )
  const validUrlsKey = validUrls.join("\n")

  React.useEffect(() => {
    if (!validUrlsKey) return
    const urls = validUrlsKey.split("\n")
    const timers: number[] = []

    for (const url of urls) {
      if (previewStates[url]) continue
      const node = imgRefs.current[url]
      if (node && node.complete) {
        const settled = node.naturalWidth > 0 ? "loaded" : "failed"
        timers.push(
          window.setTimeout(() => {
            setPreviewStates((prev) =>
              prev[url] ? prev : { ...prev, [url]: settled }
            )
          }, 0)
        )
        continue
      }
      timers.push(
        window.setTimeout(() => {
          setPreviewStates((prev) =>
            prev[url] ? prev : { ...prev, [url]: "failed" }
          )
        }, PREVIEW_TIMEOUT_MS)
      )
    }

    return () => {
      for (const timer of timers) {
        window.clearTimeout(timer)
      }
    }
  }, [validUrlsKey, previewStates])

  const blockingIssueCount = items.filter(
    (item) => item.status !== "valid"
  ).length
  const failedPreviewCount = validUrls.filter(
    (url) => previewStates[url] === "failed"
  ).length
  const loadingPreviewCount = validUrls.filter(
    (url) => !previewStates[url]
  ).length
  const loadedCount = validUrls.filter(
    (url) => previewStates[url] === "loaded"
  ).length

  const canSubmit =
    validUrls.length > 0 &&
    blockingIssueCount === 0 &&
    failedPreviewCount === 0 &&
    loadingPreviewCount === 0

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canSubmit) return
    onAdd(validUrls)
    onClose()
  }

  const handleRemoveLine = (lineIndex: number) => {
    setText((prev) => removeUrlBatchLine(prev, lineIndex))
  }

  const submitLabel = isKm
    ? loadedCount > 1
      ? `បន្ថែម ${loadedCount} រូបភាព`
      : "បន្ថែមរូបភាព"
    : loadedCount > 1
      ? `Add ${loadedCount} photos`
      : "Add photo"

  return (
    <>
      <ModalHeader
        title={isKm ? "បន្ថែមរូបភាពពី URL" : "Add photos from URL"}
        description={
          isKm
            ? `បិទភ្ជាប់តំណភ្ជាប់រូបភាព https:// ផ្ទាល់មួយក្នុងមួយជួរ។ អាចបន្ថែមបាន ${maxAdd} សន្លឹកទៀត។`
            : `Paste one direct https:// image URL per line. Up to ${maxAdd} more ${maxAdd === 1 ? "photo" : "photos"} allowed.`
        }
      />

      <ModalBody>
        <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Textarea
            label={isKm ? "តំណភ្ជាប់រូបភាព (URL)" : "Image URLs"}
            placeholder={
              "https://example.com/product-1.jpg\nhttps://example.com/product-2.jpg"
            }
            rows={3}
            autoResize
            maxRows={6}
            validationBehavior="aria"
            value={text}
            onChange={setText}
            hint={
              isKm
                ? `នៅសល់ ${maxAdd} កន្លែង · ប្រើតែតំណ https:// ផ្ទាល់`
                : `${maxAdd} ${maxAdd === 1 ? "slot" : "slots"} left · Direct https:// links only`
            }
            className={cx(isKm && "leading-relaxed")}
          />

          {items.length > 0 ? (
            <div className="flex flex-col gap-2">
              {items.map((item) => {
                const isValidSyntax = item.status === "valid"
                const previewState: PreviewRowStatus =
                  item.status === "valid"
                    ? (previewStates[item.url] ?? "loading")
                    : item.status
                const meta = getStatusMeta(previewState, isKm)

                return (
                  <div
                    key={`${item.lineIndex}-${item.url}`}
                    className="flex items-start gap-3 rounded-xl bg-background-secondary-default p-2.5"
                  >
                    <div className="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-background-tertiary-default ring-1 ring-border-button-default ring-inset">
                      {isValidSyntax && previewState !== "failed" ? (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            ref={(node) => {
                              imgRefs.current[item.url] = node
                            }}
                            src={item.url}
                            alt=""
                            referrerPolicy="no-referrer"
                            onLoad={(event) => {
                              const ok = event.currentTarget.naturalWidth > 0
                              setPreviewStates((prev) => ({
                                ...prev,
                                [item.url]: ok ? "loaded" : "failed",
                              }))
                            }}
                            onError={() => {
                              setPreviewStates((prev) => ({
                                ...prev,
                                [item.url]: "failed",
                              }))
                            }}
                            className={cx(
                              "size-full object-cover",
                              previewState === "loading" && "opacity-0"
                            )}
                          />
                          {previewState === "loading" ? (
                            <Spinner
                              size="sm"
                              aria-hidden
                              className="absolute"
                            />
                          ) : null}
                        </>
                      ) : previewState === "failed" ? (
                        <RiImageLine
                          aria-hidden="true"
                          className="size-4.5 text-foreground-icon-tertiary"
                        />
                      ) : (
                        <RiErrorWarningLine
                          aria-hidden="true"
                          className="size-4.5 text-foreground-icon-tertiary"
                        />
                      )}
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={cx(
                            "min-w-0 flex-1 truncate text-body-2-medium",
                            isValidSyntax && previewState !== "failed"
                              ? "text-text-primary"
                              : "text-text-secondary"
                          )}
                          title={item.url}
                        >
                          {item.url}
                        </span>
                        <Chip
                          variant="caption"
                          color={meta.color}
                          className="shrink-0"
                        >
                          {meta.label}
                        </Chip>
                      </div>
                      {meta.detail ? (
                        <p
                          className={cx(
                            "text-caption-1-regular text-text-secondary",
                            isKm && "leading-relaxed"
                          )}
                        >
                          {meta.detail}
                        </p>
                      ) : null}
                    </div>

                    <Button
                      variant="ghost"
                      size="small"
                      iconOnly
                      type="button"
                      leadingIcon={RiCloseLine}
                      aria-label={
                        isKm ? "លុបតំណភ្ជាប់នេះ" : "Remove URL"
                      }
                      onClick={() => handleRemoveLine(item.lineIndex)}
                    />
                  </div>
                )
              })}
            </div>
          ) : null}

          {blockingIssueCount > 0 || failedPreviewCount > 0 ? (
            <p
              role="alert"
              className={cx(
                "text-caption-1-medium text-text-error-primary",
                isKm && "leading-relaxed"
              )}
            >
              {isKm
                ? "សូមកែតម្រូវ ឬលុបតំណភ្ជាប់ដែលមានបញ្ហាមុនពេលបន្ថែម។"
                : "Fix or remove failed or invalid URLs before adding."}
            </p>
          ) : null}
        </form>
      </ModalBody>

      <ModalFooter>
        <Button variant="secondary" type="button" onClick={onClose}>
          {isKm ? "បោះបង់" : "Cancel"}
        </Button>
        <Button type="submit" form={formId} disabled={!canSubmit}>
          {submitLabel}
        </Button>
      </ModalFooter>
    </>
  )
}
