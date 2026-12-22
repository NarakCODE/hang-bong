import { Audio, Video } from "@remotion/media"
import {
  AbsoluteFill,
  Easing,
  Freeze,
  interpolate,
  Sequence,
  staticFile,
  useCurrentFrame,
} from "remotion"
import { Anchor } from "./Anchor.tsx"
import { Captions } from "./Captions.tsx"
import { CHROME_FADE, placeCaptions, TRANSITION } from "./checks.ts"
import {
  controlView,
  DURATION,
  FPS,
  FULL_VIEW,
  mix,
  type View,
} from "./geometry.ts"
import { MOVE_EASING } from "./easing.ts"
import { SafeZones } from "./SafeZones.tsx"
import type { ProductDemoProps } from "./schema.ts"
import { fill, Screen, StillFrame } from "./Screen.tsx"
import { color } from "./theme.ts"

const OPENING_FRAMES = 30
const OPENING_PUSH = 0.05
const ZOOM_EASING = Easing.bezier(0.45, 0.1, 0.15, 1)

const BACKGROUND = {
  light: color.light,
  ink: color.ink,
  blue: color.blue,
} as const

const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const

/** The camera before and at the tap. It does not move after tapFrame. */
const openingView = (frame: number, props: ProductDemoProps): View => {
  const target = controlView(props.control, props.zoomScale)
  const push = interpolate(frame, [0, OPENING_FRAMES], [0, OPENING_PUSH], clamp)
  const zoom = interpolate(frame, [OPENING_FRAMES, props.tapFrame], [0, 1], {
    ...clamp,
    easing: ZOOM_EASING,
  })
  return {
    x: mix(FULL_VIEW.x, target.x, zoom),
    y: mix(FULL_VIEW.y, target.y, zoom),
    scale: mix(1 + push, target.scale, zoom),
  }
}

/** Plays the recording from a source frame. Negative waits on frame 0. */
const Clip = ({
  props,
  startFrom,
}: {
  props: ProductDemoProps
  startFrom: number
}) => {
  const frame = useCurrentFrame()
  const wait = Math.max(0, -startFrom)
  return (
    <Freeze frame={wait} active={frame < wait}>
      <Sequence from={wait} layout="none">
        <Video
          src={staticFile(props.source)}
          trimBefore={Math.max(0, startFrom)}
          muted={!props.sourceAudio}
          style={fill}
        />
      </Sequence>
    </Freeze>
  )
}

export const ProductDemo = (props: ProductDemoProps) => {
  const frame = useCurrentFrame()
  const { tapFrame, transitionFrame, cuts } = props
  const holdStart = DURATION - props.holdFrames

  const segments = [
    {
      frame: 0,
      startFrom: Math.round(props.actionAt * FPS) - tapFrame,
      view: openingView(frame, props),
    },
    ...cuts.map((cut) => ({
      frame: cut.frame,
      startFrom: Math.round(cut.sourceAt * FPS),
      view: cut.view,
    })),
  ]
  const outgoingEnd = transitionFrame + (props.anchor ? CHROME_FADE : 0)
  const settled = transitionFrame + (props.anchor ? TRANSITION : 0)
  const resultStart = settled - (props.anchor ? CHROME_FADE : 0)

  // Lands exactly on resultView when the hold starts, then stays there.
  const settle = interpolate(frame, [settled, holdStart], [0, 1], {
    ...clamp,
    easing: MOVE_EASING,
  })
  const resultView: View = {
    x: mix(FULL_VIEW.x, props.resultView.x, settle),
    y: mix(FULL_VIEW.y, props.resultView.y, settle),
    scale: mix(FULL_VIEW.scale, props.resultView.scale, settle),
  }

  const lastView =
    cuts.at(-1)?.view ?? controlView(props.control, props.zoomScale)
  const captionBox = placeCaptions(props)

  return (
    <AbsoluteFill style={{ backgroundColor: BACKGROUND[props.background] }}>
      {segments.map((segment, index) => {
        const end = segments[index + 1]?.frame ?? outgoingEnd
        return (
          <Sequence
            key={segment.frame}
            name={index === 0 ? "Open, zoom and tap" : `Cut ${index}`}
            from={segment.frame}
            durationInFrames={end - segment.frame}
            style={{
              opacity: props.anchor
                ? interpolate(
                    frame,
                    [transitionFrame, outgoingEnd],
                    [1, 0],
                    clamp
                  )
                : 1,
            }}
          >
            <Screen view={segment.view} props={props}>
              <Clip props={props} startFrom={segment.startFrom} />
            </Screen>
          </Sequence>
        )
      })}

      <Sequence
        name="Result"
        from={resultStart}
        style={{
          opacity: props.anchor
            ? interpolate(frame, [resultStart, settled], [0, 1], clamp)
            : 1,
        }}
      >
        <Screen view={resultView} props={props}>
          <StillFrame props={props} at={props.resultAt} />
        </Screen>
      </Sequence>

      {props.anchor ? (
        <Sequence
          name="Anchor (temporary)"
          from={transitionFrame}
          durationInFrames={TRANSITION}
        >
          <Anchor anchor={props.anchor} view={lastView} props={props} />
        </Sequence>
      ) : null}

      {props.clickSfx ? (
        <Audio
          name="Click"
          from={tapFrame}
          src={staticFile(props.clickSfx)}
          volume={props.clickVolume}
        />
      ) : null}
      {props.voice ? (
        <Audio name="Voiceover" src={staticFile(props.voice)} />
      ) : null}

      {captionBox && props.captions.length > 0 ? (
        <Captions captions={props.captions} slot={captionBox} />
      ) : null}
      {props.showSafeZones ? <SafeZones /> : null}
    </AbsoluteFill>
  )
}
