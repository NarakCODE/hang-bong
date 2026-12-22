import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { bundle } from "@remotion/bundler"
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer"
import { framingWarnings, timelineErrors } from "../src/checks.ts"

export const root = path.resolve(import.meta.dirname, "..")
export const licenseKey = process.env.REMOTION_LICENSE_KEY || null
export const browserExecutable = process.env.REMOTION_BROWSER_EXECUTABLE || null

export const fail = (message) => {
  console.error(message)
  process.exit(1)
}

export const run = (command, args) =>
  execFileSync(command, args, {
    maxBuffer: 1024 ** 3,
    stdio: ["ignore", "pipe", "inherit"],
  })

/** A folder for review images. It is not committed. */
export const workDir = (name) => {
  const dir = path.join(root, "work", name)
  mkdirSync(dir, { recursive: true })
  return dir
}

export const shotFile = (name) => path.join(root, "shots", `${name}.json`)

export const readShot = (name) => {
  if (!name) fail("Give the name of a shot file, such as: placeholder")
  const file = shotFile(name)
  if (!existsSync(file)) fail(`There is no shots/${name}.json`)
  const shot = JSON.parse(readFileSync(file, "utf8"))
  if (!existsSync(path.join(root, "public", shot.source))) {
    fail(`The recording public/${shot.source} is missing`)
  }
  return shot
}

export const writeShot = (name, shot) =>
  writeFileSync(shotFile(name), `${JSON.stringify(shot, null, 2)}\n`)

/** One bundle and one browser, shared by every render in a script. */
export const openStage = async () => {
  const serveUrl = await bundle({
    entryPoint: path.join(root, "src/index.ts"),
    symlinkPublicDir: true,
  })
  const browser = await openBrowser("chrome", { browserExecutable })

  const select = (id, inputProps = {}) =>
    selectComposition({
      serveUrl,
      id,
      inputProps,
      puppeteerInstance: browser,
      browserExecutable,
    })

  const still = async ({ id, inputProps = {}, frame = 0, output }) => {
    const composition = await select(id, inputProps)
    await renderStill({
      composition,
      serveUrl,
      inputProps,
      frame,
      output,
      imageFormat: output.endsWith(".png") ? "png" : "jpeg",
      puppeteerInstance: browser,
      browserExecutable,
      licenseKey,
      isProduction: false,
    })
    return output
  }

  const sheet = ({ title, columns, cellWidth, aspect, cells, output }) =>
    still({
      id: "ContactSheet",
      output,
      inputProps: {
        title,
        columns,
        cellWidth,
        aspect,
        cells: cells.map(({ label, file }) => ({
          label,
          image: `data:image/${
            file.endsWith(".png") ? "png" : "jpeg"
          };base64,${readFileSync(file, "base64")}`,
        })),
      },
    })

  return {
    serveUrl,
    browser,
    select,
    still,
    sheet,
    close: () => browser.close({ silent: true }),
  }
}

/** Checks the merged props without rendering. */
export const checkShot = (props) => {
  const errors = timelineErrors(props)
  if (errors.length > 0) fail(errors.join("\n"))
  for (const warning of framingWarnings(props)) {
    console.log(`Warning: ${warning}`)
  }
}
