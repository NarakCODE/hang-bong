export interface ImageDimensions {
  width: number
  height: number
}

export function resolveNaturalImageDimensions(
  naturalWidth: number | undefined | null,
  naturalHeight: number | undefined | null
): ImageDimensions | null {
  if (
    typeof naturalWidth !== "number" ||
    typeof naturalHeight !== "number" ||
    !Number.isFinite(naturalWidth) ||
    !Number.isFinite(naturalHeight) ||
    naturalWidth <= 0 ||
    naturalHeight <= 0
  ) {
    return null
  }
  return {
    width: Math.round(naturalWidth),
    height: Math.round(naturalHeight),
  }
}

export function isLightboxOutsideDismissTarget(
  target: EventTarget | null
): boolean {
  if (!target || typeof (target as Element).closest !== "function") {
    return false
  }
  const el = target as Element
  return !el.closest(
    '[data-slot="lightbox-media"], [data-slot="lightbox-header"], [data-slot="lightbox-footer"], [data-slot="lightbox-previous"], [data-slot="lightbox-next"], button, a'
  )
}
