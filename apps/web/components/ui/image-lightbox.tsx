"use client"

import * as React from "react"
import { RiImageLine } from "@remixicon/react"

import { cx } from "@workspace/ui/utils/cx"
import {
  Lightbox,
  LightboxCaption,
  LightboxClose,
  LightboxContent,
  LightboxCounter,
  LightboxFooter,
  LightboxHeader,
  LightboxItem,
  LightboxMedia,
  LightboxNext,
  LightboxPrevious,
  LightboxSlide,
  LightboxSlides,
  LightboxThumbnail,
  LightboxThumbnailGroup,
  LightboxThumbnailStrip,
  LightboxThumbnailStripTrack,
  LightboxTrigger,
  LightboxZoom,
  LightboxZoomIn,
  LightboxZoomOut,
} from "@/components/lightbox"
import {
  resolveNaturalImageDimensions,
  type ImageDimensions,
} from "@/lib/lightbox-sizing"

export interface LightboxMediaItem {
  src: string
  alt?: string
  caption?: string
}

export interface LightboxImageProps {
  src: string
  alt: string
  caption?: string
  width?: number
  height?: number
  fill?: boolean
  className?: string
  buttonClassName?: string
  gallery?: readonly LightboxMediaItem[]
  initialIndex?: number
  surface?: "neutral" | "light"
  onError?: () => void
}

export function LightboxImage({
  src,
  alt,
  caption,
  width,
  height,
  className,
  buttonClassName,
  gallery,
  initialIndex = 0,
  surface = "neutral",
  onError,
}: LightboxImageProps) {
  const items = React.useMemo<readonly LightboxMediaItem[]>(
    () => (gallery && gallery.length > 0 ? gallery : [{ src, alt, caption }]),
    [gallery, src, alt, caption]
  )
  const safeInitialIndex = Math.max(0, Math.min(items.length - 1, initialIndex))
  const [dimsBySrc, setDimsBySrc] = React.useState<
    Record<string, ImageDimensions>
  >({})
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null)
  const imgNodeRef = React.useRef<HTMLImageElement | null>(null)
  const isBroken = failedSrc === src

  React.useEffect(() => {
    const node = imgNodeRef.current
    if (node && node.complete && node.naturalWidth === 0) {
      setFailedSrc(src)
      onError?.()
    }
  }, [onError, src])

  const recordNaturalDims = React.useCallback(
    (url: string, naturalWidth: number, naturalHeight: number) => {
      const dims = resolveNaturalImageDimensions(naturalWidth, naturalHeight)
      if (!dims) return
      setDimsBySrc((prev) => {
        const existing = prev[url]
        if (
          existing &&
          existing.width === dims.width &&
          existing.height === dims.height
        ) {
          return prev
        }
        return { ...prev, [url]: dims }
      })
    },
    []
  )

  if (isBroken) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={cx(
          "flex size-full flex-col items-center justify-center gap-1 bg-background-secondary-default p-2 text-center text-text-tertiary",
          buttonClassName
        )}
      >
        <RiImageLine aria-hidden="true" className="size-5 shrink-0" />
        <span className="max-w-full truncate text-caption-1-regular">
          Image unavailable
        </span>
      </div>
    )
  }

  return (
    <Lightbox>
      <LightboxTrigger
        itemId={String(safeInitialIndex)}
        onClick={(event) => event.stopPropagation()}
        aria-label={`Preview ${alt}`}
        className={cx(
          "group relative block overflow-hidden leading-none",
          buttonClassName
        )}
      >
        {({ imageRef }) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            ref={(node) => {
              imgNodeRef.current = node
              imageRef(node)
              if (node && node.complete && node.naturalWidth > 0) {
                recordNaturalDims(src, node.naturalWidth, node.naturalHeight)
              }
            }}
            src={src}
            alt={alt}
            width={width}
            height={height}
            referrerPolicy={/^https:\/\//i.test(src) ? "no-referrer" : undefined}
            onLoad={(event) =>
              recordNaturalDims(
                src,
                event.currentTarget.naturalWidth,
                event.currentTarget.naturalHeight
              )
            }
            onError={() => {
              setFailedSrc(src)
              onError?.()
            }}
            className={cx(
              "block size-full transition-transform duration-150 ease-out motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-[1.02]",
              className
            )}
          />
        )}
      </LightboxTrigger>

      <LightboxContent aria-label={alt}>
        <LightboxSlides aria-label={alt} aria-roledescription="carousel">
          {items.map((item, idx) => {
            const dims = dimsBySrc[item.src]
            return (
              <LightboxSlide key={`${item.src}-${idx}`}>
                <LightboxItem
                  itemId={String(idx)}
                  index={idx}
                  caption={item.caption ?? item.alt}
                  aria-roledescription="slide"
                  aria-label={`${idx + 1} of ${items.length}`}
                >
                  <LightboxZoom>
                    <LightboxMedia
                      width={dims?.width}
                      height={dims?.height}
                      className={cx(
                        !dims && "max-h-full max-w-full",
                        surface === "light" ? "bg-white" : undefined
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.src}
                        alt={item.alt ?? alt}
                        draggable={false}
                        referrerPolicy={
                          /^https:\/\//i.test(item.src)
                            ? "no-referrer"
                            : undefined
                        }
                        onLoad={(event) =>
                          recordNaturalDims(
                            item.src,
                            event.currentTarget.naturalWidth,
                            event.currentTarget.naturalHeight
                          )
                        }
                        className={cx(
                          "object-contain",
                          dims ? "size-full" : "size-auto max-h-full max-w-full"
                        )}
                      />
                    </LightboxMedia>
                  </LightboxZoom>
                </LightboxItem>
              </LightboxSlide>
            )
          })}
        </LightboxSlides>

        <LightboxHeader>
          <LightboxZoomOut />
          <LightboxZoomIn />
          <LightboxClose />
        </LightboxHeader>

        {items.length > 1 ? (
          <>
            <LightboxPrevious />
            <LightboxNext />
          </>
        ) : null}

        <LightboxFooter>
          <div className="flex flex-col items-center gap-0.5">
            <LightboxCaption />
            {items.length > 1 ? (
              <LightboxCounter>
                {({ current, total }) => `${current} of ${total}`}
              </LightboxCounter>
            ) : null}
          </div>

          {items.length > 1 ? (
            <LightboxThumbnailGroup>
              <LightboxThumbnailStrip>
                <LightboxThumbnailStripTrack>
                  {items.map((item, idx) => (
                    <LightboxThumbnail
                      key={`${item.src}-thumb-${idx}`}
                      index={idx}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.src}
                        alt={item.alt ?? alt}
                        width={56}
                        height={56}
                        referrerPolicy={
                          /^https:\/\//i.test(item.src)
                            ? "no-referrer"
                            : undefined
                        }
                        className="size-full object-cover"
                      />
                    </LightboxThumbnail>
                  ))}
                </LightboxThumbnailStripTrack>
              </LightboxThumbnailStrip>
            </LightboxThumbnailGroup>
          ) : null}
        </LightboxFooter>
      </LightboxContent>
    </Lightbox>
  )
}
