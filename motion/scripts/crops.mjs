// Compares zoom levels on the tap frame.
//   pnpm crops <shot> [--scales 1.2,1.6,2] [--write]
import path from "node:path"
import { parseArgs } from "node:util"
import { LABEL_PADDING, labelPadding } from "../src/geometry.ts"
import { fail, openStage, readShot, root, workDir, writeShot } from "./lib.mjs"

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    scales: { type: "string", default: "1.2,1.6,2" },
    write: { type: "boolean", default: false },
  },
})
const [name] = positionals
const shot = readShot(name)
const scales = values.scales.split(",").map(Number)
if (scales.some((scale) => !(scale >= 1))) fail("Scales must be 1 or more")

const dir = workDir(name)
const stage = await openStage()
const { props } = await stage.select("ProductDemo", shot)

const cells = []
for (const scale of scales) {
  const padding = labelPadding(props.control, scale, props.sourceSize)
  const fits = padding >= LABEL_PADDING
  cells.push({
    scale,
    fits,
    label: `${scale}x, ${Math.round(padding)}px at the sides, ${
      fits ? "fits" : "too tight"
    }`,
    file: await stage.still({
      id: "ProductDemo",
      inputProps: { ...shot, zoomScale: scale },
      frame: props.tapFrame,
      output: path.join(dir, `crop-${scale}x.png`),
    }),
  })
}
const output = path.join(dir, "crops.jpg")
await stage.sheet({
  title: `${name}, frame ${props.tapFrame}`,
  columns: scales.length,
  cellWidth: 480,
  aspect: 9 / 16,
  cells,
  output,
})
await stage.close()

const best = Math.max(...cells.filter((c) => c.fits).map((c) => c.scale))
for (const cell of cells) console.log(cell.label)
console.log(`Stills: ${path.relative(root, output)}`)
if (!Number.isFinite(best)) {
  fail("None of these fit. Try smaller --scales, or tighten the control area.")
}
console.log(`Tightest that fits: ${best}x`)
if (values.write) {
  writeShot(name, { ...shot, zoomScale: best })
  console.log(`Saved to shots/${name}.json`)
}
