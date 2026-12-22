import { AbsoluteFill } from "remotion"
import { HEIGHT, SAFE, WIDTH } from "./geometry.ts"

const shade = { position: "absolute", backgroundColor: "#ff2d2d55" } as const

/** Review overlay: red is covered by app buttons and text in a feed. */
export const SafeZones = () => {
  const middle = HEIGHT - SAFE.top - SAFE.bottom
  const columnTop = HEIGHT - SAFE.columnHeight
  return (
    <AbsoluteFill>
      <div style={{ ...shade, width: WIDTH, height: SAFE.top }} />
      <div
        style={{ ...shade, top: HEIGHT - SAFE.bottom, width: WIDTH, bottom: 0 }}
      />
      <div
        style={{ ...shade, top: SAFE.top, width: SAFE.side, height: middle }}
      />
      <div
        style={{
          ...shade,
          top: SAFE.top,
          right: 0,
          width: SAFE.side,
          height: middle,
        }}
      />
      <div
        style={{
          ...shade,
          top: columnTop,
          right: SAFE.side,
          width: SAFE.columnWidth - SAFE.side,
          height: HEIGHT - SAFE.bottom - columnTop,
        }}
      />
    </AbsoluteFill>
  )
}
