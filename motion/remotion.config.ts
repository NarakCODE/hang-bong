import { Config } from "@remotion/cli/config"

Config.setVideoImageFormat("png")
Config.setCodec("h264")
Config.setPixelFormat("yuv420p")
Config.setCrf(16)

// Only for machines that cannot download Remotion's own browser.
if (process.env.REMOTION_BROWSER_EXECUTABLE) {
  Config.setBrowserExecutable(process.env.REMOTION_BROWSER_EXECUTABLE)
}
