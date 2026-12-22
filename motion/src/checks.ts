import {
  captionSlot,
  clearsTopAndBottom,
  controlView,
  DURATION,
  FPS,
  isInSafeZone,
  LABEL_PADDING,
  labelPadding,
  toCanvas,
} from "./geometry.ts"
import type { ProductDemoProps } from "./schema.ts"

/** Frames for the old screen to fade, the anchor to move, the new to fade in. */
export const CHROME_FADE = 6
export const ANCHOR_MOVE = 12
export const TRANSITION = CHROME_FADE + ANCHOR_MOVE + CHROME_FADE

export const placeCaptions = (p: ProductDemoProps) =>
  captionSlot([
    toCanvas(p.control, controlView(p.control, p.zoomScale), p.sourceSize),
    toCanvas(p.resultArea, p.resultView, p.sourceSize),
  ])

/** Mistakes that would break the timeline. These stop the render. */
export const timelineErrors = (p: ProductDemoProps): string[] => {
  const errors: string[] = []
  const holdStart = DURATION - p.holdFrames
  const settle = p.anchor ? TRANSITION : 0
  if (p.transitionFrame <= p.tapFrame) {
    errors.push("transitionFrame must come after tapFrame")
  }
  if (p.transitionFrame + settle > holdStart) {
    errors.push(`the transition must finish before the hold at ${holdStart}`)
  }
  if (p.resultAt <= p.actionAt) {
    errors.push("resultAt must come after actionAt")
  }
  const lastFrame = p.sourceSeconds - 1 / FPS
  const moments = [
    p.actionAt,
    p.resultAt,
    ...p.cuts.map((c) => c.sourceAt),
    ...(p.anchor ? [p.anchor.fromAt] : []),
  ]
  for (const at of moments) {
    if (at > lastFrame) errors.push(`${at}s is past the end of the recording`)
  }
  let previous = p.tapFrame
  for (const cut of p.cuts) {
    if (cut.frame <= previous || cut.frame >= p.transitionFrame) {
      errors.push(`cut at frame ${cut.frame} is out of order`)
    }
    previous = cut.frame
  }
  if (p.captions.length > 0 && !placeCaptions(p)) {
    errors.push(
      "captions would cover the control or resultArea. Narrow resultArea to the key text, or move resultView"
    )
  }
  return errors
}

/** Framing problems worth looking at. These do not stop the render. */
export const framingWarnings = (p: ProductDemoProps): string[] => {
  const warnings: string[] = []
  const padding = labelPadding(p.control, p.zoomScale, p.sourceSize)
  if (padding < LABEL_PADDING) {
    warnings.push(`label has ${Math.round(padding)}px beside it, needs 48px`)
  }
  const tap = toCanvas(
    p.control,
    controlView(p.control, p.zoomScale),
    p.sourceSize
  )
  if (!clearsTopAndBottom(tap)) {
    warnings.push("app text would cover the control at the tap")
  }
  if (!isInSafeZone(toCanvas(p.resultArea, p.resultView, p.sourceSize))) {
    warnings.push("the result reaches outside the ad safe zone in the hold")
  }
  if (p.sourceAudio && p.clickSfx) {
    warnings.push("sourceAudio and clickSfx are both on, clicks may double")
  }
  return warnings
}
