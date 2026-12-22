import { z } from "zod"

const percent = z.number().min(0).max(100)
/** Centre and size, all as a percentage of the recording. */
const area = z.object({
  x: percent,
  y: percent,
  width: percent,
  height: percent,
})
const view = z.object({ x: percent, y: percent, scale: z.number().min(0.5) })

export const productDemoSchema = z.object({
  /** Path inside public/. */
  source: z.string(),
  sourceSize: z.object({ width: z.number(), height: z.number() }),
  sourceSeconds: z.number(),
  /** Second at which the control visibly changes state. */
  actionAt: z.number().min(0),
  /** First second at which the finished result is readable. */
  resultAt: z.number().min(0),
  control: area,
  tapFrame: z.number().int().min(31),
  zoomScale: z.number().min(1),
  holdFrames: z.number().int().min(1),
  /** Hard cuts to other moments, between the tap and the transition. */
  cuts: z.array(
    z.object({ frame: z.number().int(), sourceAt: z.number().min(0), view })
  ),
  transitionFrame: z.number().int(),
  /**
   * The element carried across the transition: where it sits in the last shot
   * (at second fromAt) and the area it grows into. Corner radii are in pixels
   * of the recording. Null gives a clean cut.
   */
  anchor: z
    .object({
      from: area,
      fromAt: z.number().min(0),
      fromRadius: z.number().min(0),
      to: area,
      toRadius: z.number().min(0),
    })
    .nullable(),
  /** Framing of the final hold. */
  resultView: view,
  /** The key text of the result, which captions must not cover. */
  resultArea: area,
  background: z.enum(["light", "ink", "blue"]),
  clickSfx: z.string().nullable(),
  clickVolume: z.number().min(0).max(1),
  /** Use the recording's own sound. Set clickSfx to null with it. */
  sourceAudio: z.boolean(),
  voice: z.string().nullable(),
  captions: z.array(
    z.object({
      text: z.string(),
      startMs: z.number(),
      endMs: z.number(),
      timestampMs: z.number().nullable(),
      confidence: z.number().nullable(),
    })
  ),
  showSafeZones: z.boolean(),
})

export type ProductDemoProps = z.infer<typeof productDemoSchema>
