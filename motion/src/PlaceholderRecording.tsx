import { AbsoluteFill, useCurrentFrame } from "remotion"
import { color, fontFamily } from "./theme.ts"

/**
 * Stands in for a screen recording so the pipeline can be tested. It is not
 * HangBong's interface and must never appear in a published video.
 */
export const PLACEHOLDER = { width: 1080, height: 2340, frames: 180 }
const PRESSED_AT = 75
const RESULT_AT = 120

const Bar = ({ width, height = 36 }: { width: number; height?: number }) => (
  <div
    style={{ width, height, borderRadius: 12, backgroundColor: "#dbe2ea" }}
  />
)

export const PlaceholderRecording = () => {
  const frame = useCurrentFrame()
  const pressed = frame >= PRESSED_AT
  return (
    <AbsoluteFill
      style={{
        backgroundColor: color.white,
        color: color.textPrimary,
        fontFamily,
        fontWeight: 500,
        fontSize: 52,
        padding: 72,
        gap: 48,
      }}
    >
      <div>Placeholder recording</div>
      {frame < RESULT_AT ? (
        <>
          <div
            style={{
              height: 900,
              borderRadius: 32,
              backgroundColor: "#e9eef4",
            }}
          />
          <Bar width={620} height={52} />
          <Bar width={860} />
          <Bar width={760} />
          <div
            style={{
              height: 160,
              borderRadius: 32,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: color.white,
              backgroundColor: pressed ? "#1442b5" : color.blue,
            }}
          >
            {pressed ? "Working" : "Test button"}
          </div>
        </>
      ) : (
        <>
          <div
            style={{
              height: 1100,
              borderRadius: 32,
              padding: 64,
              display: "flex",
              flexDirection: "column",
              gap: 48,
              color: color.white,
              backgroundColor: color.blue,
            }}
          >
            <div style={{ fontSize: 84 }}>Test result</div>
            <div>Line one of the result</div>
            <div>Line two of the result</div>
          </div>
          <Bar width={860} />
          <Bar width={700} />
        </>
      )}
    </AbsoluteFill>
  )
}
