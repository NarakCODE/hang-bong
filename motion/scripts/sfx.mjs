// Cuts the silence before a sound's first sharp peak, so it plays on the tap.
//   pnpm sfx <input> <name>     writes public/sfx/<name>.wav
import path from "node:path"
import { fail, root, run } from "./lib.mjs"
import { firstPeak } from "./audio.mjs"

const [input, name] = process.argv.slice(2)
if (!input || !name) fail("Usage: pnpm sfx <input file> <name>")

const LEAD_IN = 0.001
const output = path.join(root, "public/sfx", `${path.parse(name).name}.wav`)
const before = firstPeak(input)
run("ffmpeg", [
  "-v",
  "error",
  "-n",
  "-i",
  input,
  "-af",
  `atrim=start=${Math.max(0, before - LEAD_IN)},asetpts=PTS-STARTPTS`,
  "-ar",
  "48000",
  "-c:a",
  "pcm_s16le",
  output,
])
console.log(`First peak was at ${(before * 1000).toFixed(1)} ms`)
console.log(`Now at ${(firstPeak(output) * 1000).toFixed(1)} ms`)
console.log(`Saved ${path.relative(root, output)}`)
