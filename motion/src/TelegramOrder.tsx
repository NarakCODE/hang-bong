import { Audio } from "@remotion/media"
import type { ReactNode } from "react"
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  Sequence,
  staticFile,
  useCurrentFrame,
} from "remotion"
import { MOVE_EASING } from "./easing.ts"
import { HEIGHT, mix, WIDTH } from "./geometry.ts"
import { Lockup } from "./Lockup.tsx"
import { SafeZones } from "./SafeZones.tsx"
import { color, fontFamily } from "./theme.ts"

/** 24 seconds: ten bars of four beats, 18 frames a beat. */
export const TELEGRAM_ORDER_FRAMES = 720

const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const
const ENTER = Easing.bezier(0.16, 1, 0.3, 1)

// The recorded phone, in its own CSS pixels.
const PHONE = { width: 430, height: 900 }
const PANEL = { x: 60, y: 500, width: WIDTH - 120, radius: 44 }
const BASE = PANEL.width / PHONE.width
/** Height in the panel that stays clear of app buttons in a feed. */
const FOCUS_Y = 380

const MERCHANT_IN = 450
const END_CARD = 576

type Clip = { from: number; name: string; frames?: number; every?: number }

/** Recorded stills, played one per frame and then held. */
const CUSTOMER: Clip[] = [
  { from: 0, name: "shop" },
  { from: 72, name: "shop", frames: 18 },
  { from: 126, name: "product", frames: 3 },
  { from: 144, name: "added", frames: 3 },
  { from: 147, name: "cart" },
  { from: 198, name: "cart", frames: 18 },
  { from: 222, name: "checkout", frames: 10, every: 2 },
  { from: 246, name: "place" },
  { from: 274, name: "khqr" },
  { from: 330, name: "khqr-quiet" },
  { from: 382, name: "paid" },
]
const MERCHANT: Clip[] = [
  { from: 0, name: "merchant-pending" },
  { from: 504, name: "merchant-toast", frames: 14 },
]

const TAPS = [
  { frame: 72, x: 113, y: 352 },
  { frame: 126, x: 215, y: 863 },
  { frame: 144, x: 273, y: 863 },
  { frame: 198, x: 215, y: 807 },
  { frame: 270, x: 267, y: 863 },
  { frame: 378, x: 172, y: 543 },
]

/** The point of the phone held at the focus height, and the zoom there. */
type Shot = { frame: number; x: number; y: number; zoom: number }
const CUSTOMER_CAMERA: Shot[] = [
  { frame: 0, x: 215, y: 170, zoom: 1 },
  { frame: 34, x: 215, y: 182, zoom: 1 },
  { frame: 64, x: 170, y: 330, zoom: 1.12 },
  { frame: 76, x: 170, y: 330, zoom: 1.12 },
  { frame: 92, x: 215, y: 300, zoom: 1 },
  { frame: 98, x: 215, y: 310, zoom: 1 },
  { frame: 120, x: 215, y: 715, zoom: 1 },
  { frame: 146, x: 215, y: 715, zoom: 1 },
  { frame: 147, x: 215, y: 176, zoom: 1 },
  { frame: 176, x: 215, y: 184, zoom: 1 },
  { frame: 194, x: 215, y: 660, zoom: 1 },
  { frame: 200, x: 215, y: 660, zoom: 1 },
  { frame: 216, x: 215, y: 400, zoom: 1.06 },
  { frame: 222, x: 215, y: 420, zoom: 1.06 },
  { frame: 230, x: 215, y: 470, zoom: 1.06 },
  { frame: 244, x: 215, y: 480, zoom: 1.06 },
  { frame: 262, x: 215, y: 715, zoom: 1 },
  { frame: 273, x: 215, y: 715, zoom: 1 },
  { frame: 274, x: 215, y: 250, zoom: 1.1 },
  { frame: 300, x: 215, y: 282, zoom: 1.42 },
  { frame: 346, x: 215, y: 284, zoom: 1.45 },
  { frame: 368, x: 215, y: 470, zoom: 1.04 },
  { frame: 383, x: 215, y: 470, zoom: 1.04 },
  { frame: 406, x: 215, y: 205, zoom: 1.06 },
  { frame: 450, x: 215, y: 200, zoom: 1.06 },
]
const MERCHANT_CAMERA: Shot[] = [
  { frame: MERCHANT_IN, x: 215, y: 560, zoom: 1 },
  { frame: 490, x: 215, y: 580, zoom: 1 },
  { frame: 522, x: 215, y: 612, zoom: 1 },
]

const HEADLINES = [
  { from: 0, to: 90, lines: ["Your shop opens", "inside Telegram"] },
  { from: 90, to: 158, lines: ["Customers add", "to cart in a tap"] },
  { from: 158, to: 276, lines: ["They check out", "in the same place"] },
  { from: 276, to: 382, lines: ["Every order gets", "its own KHQR"] },
  { from: 382, to: 450, lines: ["Bakong confirms", "the payment"] },
  { from: 450, to: END_CARD, lines: ["You see the paid", "order right away"] },
]

const cameraAt = (shots: Shot[], frame: number): Shot => {
  const next = shots.findIndex((shot) => shot.frame > frame)
  const b = shots.at(next === -1 ? -1 : next)
  const a = next > 0 ? shots[next - 1] : b
  if (!a || !b || a === b) return b ?? shots[0]!
  const t = MOVE_EASING((frame - a.frame) / (b.frame - a.frame))
  return {
    frame,
    x: mix(a.x, b.x, t),
    y: mix(a.y, b.y, t),
    zoom: mix(a.zoom, b.zoom, t),
  }
}

const imageAt = (clips: Clip[], frame: number) => {
  const clip = clips.findLast((c) => c.from <= frame) ?? clips[0]!
  const played = Math.floor((frame - clip.from) / (clip.every ?? 1))
  const index = Math.min(played, (clip.frames ?? 1) - 1)
  return `recordings/telegram-order/${clip.name}-${String(index).padStart(4, "0")}.jpg`
}

const Phone = ({
  clips,
  shots,
  children,
}: {
  clips: Clip[]
  shots: Shot[]
  children?: ReactNode
}) => {
  const frame = useCurrentFrame()
  const shot = cameraAt(shots, frame)
  const scale = BASE * shot.zoom
  const x = Math.min(
    0,
    Math.max(
      PANEL.width - PHONE.width * scale,
      PANEL.width / 2 - shot.x * scale
    )
  )
  const y = Math.min(0, FOCUS_Y - shot.y * scale)
  return (
    <div
      style={{
        position: "absolute",
        width: PANEL.width,
        height: Math.min(HEIGHT - PANEL.y, y + PHONE.height * scale),
        borderRadius: PANEL.radius,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          width: PHONE.width,
          height: PHONE.height,
          transformOrigin: "0 0",
          transform: `translate(${x}px, ${y}px) scale(${scale})`,
        }}
      >
        <Img
          src={staticFile(imageAt(clips, frame))}
          style={{ width: "100%", height: "100%" }}
        />
        {children}
      </div>
    </div>
  )
}

const Tap = ({ at, x, y }: { at: number; x: number; y: number }) => {
  const frame = useCurrentFrame() - at
  if (frame < -8 || frame > 10) return null
  const size = 46
  return (
    <div
      style={{
        position: "absolute",
        left: x - size / 2,
        top: y - size / 2,
        width: size,
        height: size,
        borderRadius: size,
        backgroundColor: `${color.ink}59`,
        border: `2px solid ${color.white}`,
        opacity: interpolate(frame, [-8, -3, 2, 10], [0, 1, 1, 0], clamp),
        scale: interpolate(frame, [-8, -2, 0, 10], [1.5, 1, 0.8, 1.25], clamp),
      }}
    />
  )
}

const Headline = ({
  from,
  to,
  lines,
}: {
  from: number
  to: number
  lines: string[]
}) => {
  const frame = useCurrentFrame()
  if (frame < from || frame >= to) return null
  // The first headline is readable from the first frame, for the feed preview.
  const enter =
    from === 0
      ? 1
      : interpolate(frame, [from, from + 14], [0, 1], {
          ...clamp,
          easing: ENTER,
        })
  const leave = interpolate(frame, [to - 5, to], [1, 0], clamp)
  return (
    <div
      style={{
        position: "absolute",
        top: 248,
        width: WIDTH,
        textAlign: "center",
        fontFamily,
        fontWeight: 500,
        fontSize: 92,
        lineHeight: "104px",
        letterSpacing: "-0.025em",
        color: color.white,
        opacity: Math.min(enter, leave),
        translate: `0px ${mix(28, 0, enter)}px`,
      }}
    >
      {lines.map((line) => (
        <div key={line}>{line}</div>
      ))}
    </div>
  )
}

const EndCard = () => {
  const frame = useCurrentFrame()
  const rise = (delay: number) => {
    const t = interpolate(frame, [delay, delay + 20], [0, 1], {
      ...clamp,
      easing: ENTER,
    })
    return { opacity: t, translate: `0px ${mix(36, 0, t)}px` }
  }
  return (
    <AbsoluteFill
      style={{
        backgroundColor: color.ink,
        opacity: interpolate(frame, [0, 8], [0, 1], clamp),
        alignItems: "center",
        fontFamily,
        fontWeight: 500,
        color: color.white,
        textAlign: "center",
      }}
    >
      <div style={{ position: "absolute", top: 500, ...rise(4) }}>
        <Lockup size={150} />
      </div>
      <div
        style={{
          position: "absolute",
          top: 760,
          fontSize: 92,
          lineHeight: "104px",
          letterSpacing: "-0.025em",
          ...rise(10),
        }}
      >
        Sell on Telegram,
        <br />
        get paid by KHQR
      </div>
      <div
        style={{
          position: "absolute",
          top: 1020,
          fontSize: 42,
          lineHeight: "60px",
          color: color.muted,
          ...rise(16),
        }}
      >
        Shop, payments and orders in one app
      </div>
    </AbsoluteFill>
  )
}

export const TelegramOrder = ({
  showSafeZones,
}: {
  showSafeZones: boolean
}) => {
  const frame = useCurrentFrame()
  const arrive = interpolate(frame, [0, 26], [150, 0], {
    ...clamp,
    easing: ENTER,
  })
  const swap = interpolate(frame, [MERCHANT_IN, MERCHANT_IN + 18], [0, 1], {
    ...clamp,
    easing: MOVE_EASING,
  })
  const panel = (offset: number, y = 0) => ({
    left: PANEL.x + offset * WIDTH,
    top: PANEL.y + y,
  })
  return (
    <AbsoluteFill style={{ backgroundColor: color.ink }}>
      <Sequence
        name="Customer"
        durationInFrames={MERCHANT_IN + 18}
        style={panel(-swap, arrive)}
      >
        <Phone clips={CUSTOMER} shots={CUSTOMER_CAMERA}>
          {TAPS.map((tap) => (
            <Tap key={tap.frame} at={tap.frame} x={tap.x} y={tap.y} />
          ))}
        </Phone>
      </Sequence>
      {frame >= MERCHANT_IN ? (
        <AbsoluteFill style={panel(1 - swap)}>
          <Phone clips={MERCHANT} shots={MERCHANT_CAMERA} />
        </AbsoluteFill>
      ) : null}

      {HEADLINES.map((headline) => (
        <Headline key={headline.from} {...headline} />
      ))}

      <Sequence name="End card" from={END_CARD}>
        <EndCard />
      </Sequence>

      <Audio
        name="Music"
        src={staticFile("sfx/telegram-order-music.wav")}
        volume={0.55}
      />
      {TAPS.map((tap) => (
        <Audio
          key={tap.frame}
          name="Click"
          from={tap.frame}
          src={staticFile("sfx/click.wav")}
          volume={0.7}
        />
      ))}
      <Audio
        name="Whoosh"
        from={MERCHANT_IN - 1}
        src={staticFile("sfx/whoosh.wav")}
        volume={0.3}
      />
      <Audio
        name="Paid"
        from={382}
        src={staticFile("sfx/chime.wav")}
        volume={0.35}
      />
      <Audio
        name="Order arrives"
        from={504}
        src={staticFile("sfx/chime.wav")}
        volume={0.5}
      />
      {showSafeZones ? <SafeZones /> : null}
    </AbsoluteFill>
  )
}
