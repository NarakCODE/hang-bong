import type { ReactNode } from "react"
import { interpolate, useCurrentFrame } from "remotion"
import { ANCHOR_MOVE, CHROME_FADE } from "./checks.ts"
import { MOVE_EASING } from "./easing.ts"
import {
  fitSource,
  FULL_VIEW,
  HEIGHT,
  mix,
  type Rect,
  toCanvas,
  type View,
  WIDTH,
} from "./geometry.ts"
import type { ProductDemoProps } from "./schema.ts"
import { Screen, StillFrame } from "./Screen.tsx"

const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const

/** Shows one area of the canvas, scaled so its width fills the mask. */
const Crop = ({
  area,
  mask,
  top,
  radius = 0,
  opacity = 1,
  children,
}: {
  area: Rect
  mask: Rect
  top: number
  radius?: number
  opacity?: number
  children: ReactNode
}) => (
  <div
    style={{
      position: "absolute",
      top,
      width: area.width,
      height: area.height,
      overflow: "hidden",
      borderRadius: radius,
      transformOrigin: "0 0",
      transform: `scale(${mask.width / area.width})`,
      opacity,
    }}
  >
    <div
      style={{
        position: "absolute",
        left: -area.x,
        top: -area.y,
        width: WIDTH,
        height: HEIGHT,
      }}
    >
      {children}
    </div>
  </div>
)

/**
 * Grows one element of the old screen into its place in the new one. Both
 * sides are crops of the recording, so no interface text is ever redrawn.
 */
export const Anchor = ({
  anchor,
  view,
  props,
}: {
  anchor: NonNullable<ProductDemoProps["anchor"]>
  view: View
  props: ProductDemoProps
}) => {
  const frame = useCurrentFrame()
  const progress = interpolate(
    frame,
    [CHROME_FADE, CHROME_FADE + ANCHOR_MOVE],
    [0, 1],
    { ...clamp, easing: MOVE_EASING }
  )
  const from = toCanvas(anchor.from, view, props.sourceSize)
  const to = toCanvas(anchor.to, FULL_VIEW, props.sourceSize)
  const mask: Rect = {
    x: mix(from.x, to.x, progress),
    y: mix(from.y, to.y, progress),
    width: mix(from.width, to.width, progress),
    height: mix(from.height, to.height, progress),
  }
  const pixel = fitSource(props.sourceSize).width / props.sourceSize.width
  const fromRadius = anchor.fromRadius * pixel * view.scale
  const oldHeight = from.height * (mask.width / from.width)

  return (
    <div
      style={{
        position: "absolute",
        left: mask.x,
        top: mask.y,
        width: mask.width,
        height: mask.height,
        overflow: "hidden",
        borderRadius: mix(fromRadius, anchor.toRadius * pixel, progress),
      }}
    >
      <Crop area={to} mask={mask} top={0}>
        <Screen view={FULL_VIEW} props={props}>
          <StillFrame props={props} at={props.resultAt} />
        </Screen>
      </Crop>
      <Crop
        area={from}
        mask={mask}
        top={(mask.height - oldHeight) / 2}
        radius={fromRadius}
        opacity={interpolate(progress, [0, 0.5], [1, 0], clamp)}
      >
        <Screen view={view} props={props}>
          <StillFrame props={props} at={anchor.fromAt} />
        </Screen>
      </Crop>
    </div>
  )
}
