import { run } from "./lib.mjs"

const RATE = 48000

/** Seconds until the first sample at half of the loudest level or above. */
export const firstPeak = (file, { from = 0, seconds = 60 } = {}) => {
  const raw = run("ffmpeg", [
    "-v",
    "error",
    "-i",
    file,
    "-map",
    "0:a:0",
    "-af",
    `atrim=start=${from}:duration=${seconds},asetpts=PTS-STARTPTS`,
    "-ac",
    "1",
    "-ar",
    String(RATE),
    "-f",
    "f32le",
    "-",
  ])
  const samples = new Float32Array(
    raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)
  )
  let loudest = 0
  for (const sample of samples) loudest = Math.max(loudest, Math.abs(sample))
  if (loudest < 0.001) throw new Error(`${file} is silent there`)
  const index = samples.findIndex((s) => Math.abs(s) >= loudest / 2)
  return from + index / RATE
}
