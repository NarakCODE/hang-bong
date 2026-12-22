// Pure layout maths, shared by the composition and the scripts in scripts/.
export const WIDTH = 1080
export const HEIGHT = 1920
export const FPS = 30
export const DURATION = 360

/** Space around the recording when the camera is fully zoomed out. */
export const FRAME_MARGIN = 48
/** Minimum space beside the control's label once zoomed in. */
export const LABEL_PADDING = 48

/**
 * The strictest vertical-ad margins we found (TikTok in-feed ads), so one cut
 * also clears Reels and Shorts. The lower right button column is wider.
 */
export const SAFE = {
  top: 240,
  bottom: 660,
  side: 120,
  columnWidth: 180,
  columnHeight: 1080,
}

export const CAPTION_HEIGHT = 200

export type Size = { width: number; height: number }
export type Rect = { x: number; y: number; width: number; height: number }
/** Point of the recording (percent) held at the centre of the frame. */
export type View = { x: number; y: number; scale: number }

export const mix = (a: number, b: number, progress: number) =>
  a + (b - a) * progress

export const FULL_VIEW: View = { x: 50, y: 50, scale: 1 }

export const fitSource = (source: Size): Size => {
  const ratio = Math.min(
    (WIDTH - FRAME_MARGIN * 2) / source.width,
    (HEIGHT - FRAME_MARGIN * 2) / source.height
  )
  return { width: source.width * ratio, height: source.height * ratio }
}

/** Where a percent rect (x and y are its centre) lands on the canvas. */
export const toCanvas = (area: Rect, view: View, source: Size): Rect => {
  const fit = fitSource(source)
  const width = (area.width / 100) * fit.width * view.scale
  const height = (area.height / 100) * fit.height * view.scale
  const centreX = WIDTH / 2 + ((area.x - view.x) / 100) * fit.width * view.scale
  const centreY =
    HEIGHT / 2 + ((area.y - view.y) / 100) * fit.height * view.scale
  return { x: centreX - width / 2, y: centreY - height / 2, width, height }
}

export const controlView = (control: Rect, scale: number): View => ({
  x: control.x,
  y: control.y,
  scale,
})

export const labelPadding = (control: Rect, scale: number, source: Size) =>
  (WIDTH - toCanvas(control, controlView(control, scale), source).width) / 2

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height

/**
 * One fixed caption slot for the whole video, inside the safe zone and clear
 * of every area passed in. Returns null when neither slot is free.
 */
export const captionSlot = (avoid: Rect[]): Rect | null => {
  const slot = (y: number): Rect => ({
    x: SAFE.columnWidth,
    y,
    width: WIDTH - SAFE.columnWidth * 2,
    height: CAPTION_HEIGHT,
  })
  const lower = slot(HEIGHT - SAFE.bottom - CAPTION_HEIGHT)
  const upper = slot(SAFE.top)
  return (
    [lower, upper].find((s) => !avoid.some((area) => overlaps(s, area))) ?? null
  )
}

export const clearsTopAndBottom = (area: Rect) =>
  area.y >= SAFE.top && area.y + area.height <= HEIGHT - SAFE.bottom

export const isInSafeZone = (area: Rect) =>
  clearsTopAndBottom(area) &&
  area.x >= SAFE.side &&
  area.x + area.width <= WIDTH - SAFE.side &&
  !overlaps(area, {
    x: WIDTH - SAFE.columnWidth,
    y: HEIGHT - SAFE.columnHeight,
    width: SAFE.columnWidth,
    height: SAFE.columnHeight,
  })
