import { Video } from "@remotion/media"
import type { ReactNode } from "react"
import { Freeze, staticFile } from "remotion"
import { fitSource, FPS, HEIGHT, type View, WIDTH } from "./geometry.ts"
import type { ProductDemoProps } from "./schema.ts"

const SCREEN_RADIUS = 36

/** Places the untouched recording on the canvas for a camera view. */
export const Screen = ({
  view,
  props,
  children,
}: {
  view: View
  props: ProductDemoProps
  children: ReactNode
}) => {
  const fit = fitSource(props.sourceSize)
  const left = WIDTH / 2 - (view.x / 100) * fit.width * view.scale
  const top = HEIGHT / 2 - (view.y / 100) * fit.height * view.scale
  return (
    <div
      style={{
        position: "absolute",
        width: fit.width,
        height: fit.height,
        transformOrigin: "0 0",
        transform: `translate(${left}px, ${top}px) scale(${view.scale})`,
        borderRadius: SCREEN_RADIUS,
        overflow: "hidden",
      }}
    >
      {children}
    </div>
  )
}

export const fill = { width: "100%", height: "100%" } as const

/** One frozen moment of the recording. */
export const StillFrame = ({
  props,
  at,
}: {
  props: ProductDemoProps
  at: number
}) => (
  <Freeze frame={0}>
    <Video
      src={staticFile(props.source)}
      trimBefore={Math.round(at * FPS)}
      muted
      style={fill}
    />
  </Freeze>
)
