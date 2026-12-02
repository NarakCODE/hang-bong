"use client"

import * as React from "react"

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
import { cn } from "@/lib/utils"

export interface LightboxMediaItem {
  src: string
  alt?: string
  caption?: string
}

export interface LightboxImageProps {
  src: string
  alt: string
  width?: number
  height?: number
  fill?: boolean
  className?: string
  buttonClassName?: string
  gallery?: readonly LightboxMediaItem[]
  initialIndex?: number
  surface?: "neutral" | "light"
  overDrawer?: boolean
  onError?: () => void
}

export function LightboxImage({
  src,
  alt,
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
    () => (gallery && gallery.length > 0 ? gallery : [{ src, alt }]),
    [gallery, src, alt]
  )
  const safeInitialIndex = Math.max(0, Math.min(items.length - 1, initialIndex))

  return (
    <Lightbox>
      <LightboxTrigger
        itemId={String(safeInitialIndex)}
        onClick={(event) => event.stopPropagation()}
        aria-label={`Preview ${alt}`}
        className={cn(
          "group relative block overflow-hidden leading-none",
          buttonClassName
        )}
      >
        {({ imageRef }) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            ref={imageRef}
            src={src}
            alt={alt}
            width={width}
            height={height}
            onError={onError}
            className={cn(
              "block size-full transition-transform duration-150 ease-out group-hover:scale-[1.02] motion-reduce:transition-none",
              className
            )}
          />
        )}
      </LightboxTrigger>

      <LightboxContent aria-label={alt}>
        <LightboxSlides aria-label={alt} aria-roledescription="carousel">
          {items.map((item, idx) => (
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
                    width={1200}
                    height={900}
                    className={
                      surface === "light" ? "bg-text-white" : undefined
                    }
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.src}
                      alt={item.alt ?? alt}
                      draggable={false}
                      className="size-full object-contain"
                    />
                  </LightboxMedia>
                </LightboxZoom>
              </LightboxItem>
            </LightboxSlide>
          ))}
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
