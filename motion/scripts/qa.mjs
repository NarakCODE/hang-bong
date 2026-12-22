// Six labelled stills to check before exporting.
//   pnpm qa <shot> [--safe-zones]
//   pnpm qa <shot> --transition     every second frame of the transition
import path from "node:path"
import { parseArgs } from "node:util"
import { TRANSITION } from "../src/checks.ts"
import { DURATION } from "../src/geometry.ts"
import {
  checkShot,
  fail,
  openStage,
  readShot,
  root,
  run,
  workDir,
} from "./lib.mjs"

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    "safe-zones": { type: "boolean", default: false },
    transition: { type: "boolean", default: false },
  },
})
const [name] = positionals
const shot = { ...readShot(name), showSafeZones: values["safe-zones"] }
const dir = workDir(name)
const stage = await openStage()
const { props } = await stage.select("ProductDemo", shot)
checkShot(props)

const { tapFrame } = props
const holdStart = DURATION - props.holdFrames
const last = DURATION - 1
const frames = values.transition
  ? Array.from(
      { length: TRANSITION / 2 + 1 },
      (_, index) => props.transitionFrame + index * 2
    )
  : [0, tapFrame - 1, tapFrame, 120, holdStart, last]
const cells = []
for (const frame of frames) {
  cells.push({
    frame,
    label: `Frame ${frame}`,
    file: await stage.still({
      id: "ProductDemo",
      inputProps: shot,
      frame,
      output: path.join(dir, `qa-${String(frame).padStart(3, "0")}.png`),
    }),
  })
}
const output = path.join(
  dir,
  values.transition ? "qa-transition.jpg" : "qa.jpg"
)
await stage.sheet({
  title: `${name}, checks before export`,
  columns: 6,
  cellWidth: 360,
  aspect: 9 / 16,
  cells,
  output,
})
await stage.close()
console.log(`Stills: ${path.relative(root, output)}`)
if (values.transition) process.exit(0)

const pixels = (frame) =>
  run("ffmpeg", [
    "-v",
    "error",
    "-i",
    cells.find((c) => c.frame === frame).file,
    "-pix_fmt",
    "rgb24",
    "-f",
    "md5",
    "-",
  ]).toString()
if (pixels(holdStart) !== pixels(last)) {
  // A spoken caption during the hold also changes the picture.
  fail(`Frames ${holdStart} and ${last} differ, so the hold is not still`)
}
console.log(`Frames ${holdStart} and ${last} are pixel-identical`)
