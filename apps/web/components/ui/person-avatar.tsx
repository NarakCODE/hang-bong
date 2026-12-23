"use client"

import * as React from "react"

import {
  Avatar,
  type AvatarProps,
} from "@workspace/ui/components/base/avatar/avatar"

/** First letter of a name. Khmer vowel signs stay attached to their consonant. */
function initialOf(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) return "?"
  const first = new Intl.Segmenter(undefined, { granularity: "grapheme" })
    .segment(trimmed)
    [Symbol.iterator]()
    .next().value?.segment
  return (first ?? trimmed.charAt(0)).toLocaleUpperCase()
}

/**
 * Props for a BoardUI Avatar whose photo may fail to load. The check on mount
 * catches a photo that failed before React was listening.
 */
export function useAvatarPhoto(
  src: string | null | undefined,
  label: string
): Pick<
  AvatarProps,
  "ref" | "src" | "alt" | "onErrorCapture" | "role" | "aria-label"
> {
  const ref = React.useRef<HTMLSpanElement | null>(null)
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null)
  const photo = src && src !== failedSrc ? src : undefined

  React.useEffect(() => {
    const image = ref.current?.querySelector("img")
    if (src && image?.complete && image.naturalWidth === 0) setFailedSrc(src)
  }, [src])

  return {
    ref,
    src: photo,
    alt: label,
    onErrorCapture: () => setFailedSrc(src ?? null),
    ...(photo ? {} : { role: "img", "aria-label": label }),
  }
}

/** BoardUI's Avatar for a person: the photo, or the name's first letter when there is none or it fails to load. */
export function PersonAvatar({
  name,
  src,
  alt,
  ...props
}: Omit<AvatarProps, "initials" | "src" | "ref"> & {
  name: string
  src?: string | null
}) {
  const photo = useAvatarPhoto(src, alt ?? name)
  return <Avatar {...photo} initials={initialOf(name)} {...props} />
}
