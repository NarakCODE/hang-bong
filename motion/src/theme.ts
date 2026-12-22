import khmer from "@fontsource/kantumruy-pro/files/kantumruy-pro-khmer-500-normal.woff2"
import latin from "@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-500-normal.woff2"
import { loadFont } from "@remotion/fonts"

// The app's own fonts, bundled so renders do not depend on the network.
const fonts = Promise.all([
  loadFont({ family: "Plus Jakarta Sans", url: latin, weight: "500" }),
  loadFont({ family: "Kantumruy Pro", url: khmer, weight: "500" }),
])

export const fontFamily = "'Plus Jakarta Sans', 'Kantumruy Pro', sans-serif"
export const waitForFonts = () => fonts

// Copied from packages/ui/src/styles/globals.css. Update both together.
export const color = {
  blue: "#2563ff",
  ink: "#090d16",
  light: "#f8fafc",
  white: "#ffffff",
  textPrimary: "#0f172a",
  /** Secondary text on ink. */
  muted: "#94a3b8",
  borderLight: "#e2e8f0",
  /** Lighter than the brand blue, to stay readable on ink. */
  captionActive: "#93b4ff",
} as const
