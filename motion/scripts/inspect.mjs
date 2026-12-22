// Labelled stills of a recording, with true source timestamps.
//   pnpm inspect <recording>                  one still every 0.5 seconds
//   pnpm inspect <recording> --around 3.2     every frame within 0.5 seconds
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs"
import path from "node:path"
import { parseArgs } from "node:util"
import { fail, openStage, root, run, workDir } from "./lib.mjs"

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { around: { type: "string" }, every: { type: "string" } },
})
const [recording] = positionals
if (!recording) fail("Usage: pnpm inspect <file in public/recordings>")
const file = path.join(root, "public/recordings", path.basename(recording))
if (!existsSync(file)) fail(`Put the recording at ${file} first`)

const around = values.around === undefined ? null : Number(values.around)
const every = Number(values.every ?? 0.5)
if (Number.isNaN(around) || !(every > 0)) fail("Times must be in seconds")

// Phone recordings have a variable frame rate, so read every real timestamp.
const times = run("ffprobe", [
  "-v",
  "error",
  "-select_streams",
  "v:0",
  "-show_entries",
  "packet=pts_time",
  "-of",
  "csv=p=0",
  file,
])
  .toString()
  .split("\n")
  .map((line) => Number.parseFloat(line))
  .filter((time) => !Number.isNaN(time))
  .sort((a, b) => a - b)

let next = 0
const picked = times.flatMap((time, index) => {
  if (around !== null) return Math.abs(time - around) <= 0.5 ? [index] : []
  if (time + 0.001 < next) return []
  next = (Math.floor((time + 0.001) / every) + 1) * every
  return [index]
})
if (picked.length === 0) fail("No frames there")
if (picked.length > 150) fail("Too many stills. Use a larger --every")

const name = path.parse(file).name
const dir = workDir(name)
const label = around === null ? "source-grid" : `around-${around}s`
const frames = path.join(dir, label)
rmSync(frames, { recursive: true, force: true })
mkdirSync(frames)
run("ffmpeg", [
  "-v",
  "error",
  "-i",
  file,
  "-vf",
  `select='${picked.map((n) => `eq(n,${n})`).join("+")}'`,
  "-fps_mode",
  "passthrough",
  "-q:v",
  "3",
  path.join(frames, "%04d.jpg"),
])
const stills = readdirSync(frames).sort()
if (stills.length !== picked.length) fail("Some frames could not be read")

const [width, height] = run("ffprobe", [
  "-v",
  "error",
  "-show_entries",
  "stream=width,height",
  "-of",
  "csv=p=0",
  path.join(frames, stills[0]),
])
  .toString()
  .split(",")
  .map(Number)

const stage = await openStage()
const output = path.join(dir, `${label}.jpg`)
const landscape = width > height
await stage.sheet({
  title: `${path.basename(file)}, ${width} x ${height}`,
  columns: landscape ? 4 : 8,
  cellWidth: landscape ? 440 : 230,
  aspect: width / height,
  cells: stills.map((still, index) => ({
    label: `${times[picked[index]].toFixed(3)}s`,
    file: path.join(frames, still),
  })),
  output,
})
await stage.close()

console.log(`sourceSize: ${width} x ${height}`)
console.log(`sourceSeconds: ${times.at(-1).toFixed(3)}`)
console.log(`Stills: ${path.relative(root, output)}`)
console.log(`Full size frames: ${path.relative(root, frames)}`)
