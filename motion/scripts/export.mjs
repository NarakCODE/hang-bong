// Renders the final video, then measures the file it wrote.
//   pnpm export <shot>
import { existsSync, mkdirSync } from "node:fs"
import path from "node:path"
import { renderMedia } from "@remotion/renderer"
import { DURATION, FPS, HEIGHT, WIDTH } from "../src/geometry.ts"
import { firstPeak } from "./audio.mjs"
import {
  browserExecutable,
  checkShot,
  fail,
  licenseKey,
  openStage,
  readShot,
  root,
  run,
} from "./lib.mjs"

const [name] = process.argv.slice(2)
const shot = { ...readShot(name), showSafeZones: false }

const out = path.join(root, "out")
mkdirSync(out, { recursive: true })
let version = 1
const target = () => path.join(out, `${name}-v${version}.mp4`)
while (existsSync(target())) version++
const output = target()

const stage = await openStage()
const composition = await stage.select("ProductDemo", shot)
checkShot(composition.props)
await renderMedia({
  composition,
  serveUrl: stage.serveUrl,
  inputProps: shot,
  codec: "h264",
  crf: 16,
  pixelFormat: "yuv420p",
  imageFormat: "png",
  outputLocation: output,
  overwrite: false,
  puppeteerInstance: stage.browser,
  browserExecutable,
  licenseKey,
})
await stage.close()

const { streams } = JSON.parse(
  run("ffprobe", [
    "-v",
    "error",
    "-count_packets",
    "-show_streams",
    "-of",
    "json",
    output,
  ]).toString()
)
const video = streams.find((s) => s.codec_type === "video")
const found = [
  video.codec_name,
  `${video.width} x ${video.height}`,
  `${video.r_frame_rate} fps`,
  `${video.nb_read_packets} frames`,
].join(", ")
const wanted = `h264, ${WIDTH} x ${HEIGHT}, ${FPS}/1 fps, ${DURATION} frames`
console.log(`${path.relative(root, output)}: ${found}`)
if (found !== wanted) fail(`Expected ${wanted}`)

const { clickSfx, voice, sourceAudio, tapFrame } = composition.props
if (clickSfx && !voice && !sourceAudio) {
  const tap = tapFrame / FPS
  const drift = (firstPeak(output) - tap) * 1000
  console.log(`Click peaks ${drift.toFixed(1)} ms from frame ${tapFrame}`)
  if (Math.abs(drift) > 1000 / FPS) fail("The click is off by over a frame")
}
