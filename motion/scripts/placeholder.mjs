// Makes public/recordings/placeholder.mp4, to test without a real recording.
import path from "node:path"
import { renderMedia } from "@remotion/renderer"
import { browserExecutable, licenseKey, openStage, root } from "./lib.mjs"

const stage = await openStage()
await renderMedia({
  composition: await stage.select("PlaceholderRecording"),
  serveUrl: stage.serveUrl,
  codec: "h264",
  muted: true,
  outputLocation: path.join(root, "public/recordings/placeholder.mp4"),
  puppeteerInstance: stage.browser,
  browserExecutable,
  licenseKey,
  isProduction: false,
})
await stage.close()
console.log("Saved public/recordings/placeholder.mp4")
