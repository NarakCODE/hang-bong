import {
  ASCII_SHADER_DARK_PALETTE,
  ASCII_SHADER_HANGBONG_PALETTE,
  ASCII_SHADER_LIGHT_PALETTE,
  DEFAULT_ASCII_CHARSET,
  type ASCIIShaderAppearance,
  type ASCIIShaderPalette,
} from "@workspace/ui/lib/ascii-shader-types"

export interface CharsetPreset {
  id: string
  label: string
  charset: string
}

export interface PalettePreset {
  id: string
  label: string
  appearance: ASCIIShaderAppearance
  palette: ASCIIShaderPalette
}

export interface ImagePreset {
  id: string
  label: string
  src: string | null
}

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`
}

const MONOLITH_SVG = svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
  <defs>
    <radialGradient id="g1" cx="50%" cy="46%" r="52%">
      <stop offset="0%" stop-color="#E8EDF5" stop-opacity="0.95"/>
      <stop offset="40%" stop-color="#C6E870" stop-opacity="0.58"/>
      <stop offset="72%" stop-color="#315878" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#030617" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="g2" cx="62%" cy="62%" r="36%">
      <stop offset="0%" stop-color="#D49A67" stop-opacity="0.78"/>
      <stop offset="100%" stop-color="#030617" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="800" height="800" fill="#030617"/>
  <rect width="800" height="800" fill="url(#g1)"/>
  <rect width="800" height="800" fill="url(#g2)"/>
  <rect x="295" y="135" width="210" height="530" rx="18" fill="#071326" stroke="#E8EDF5" stroke-opacity="0.72" stroke-width="10"/>
  <circle cx="400" cy="310" r="56" fill="#E8EDF5" fill-opacity="0.22"/>
</svg>
`)

const ORBITAL_SVG = svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
  <defs>
    <radialGradient id="o1" cx="48%" cy="50%" r="48%">
      <stop offset="0%" stop-color="#E8EDF5" stop-opacity="0.92"/>
      <stop offset="36%" stop-color="#315878" stop-opacity="0.65"/>
      <stop offset="70%" stop-color="#0B213B" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#030617" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="800" height="800" fill="#030617"/>
  <rect width="800" height="800" fill="url(#o1)"/>
  <circle cx="400" cy="400" r="235" fill="none" stroke="#C6E870" stroke-opacity="0.78" stroke-width="14"/>
  <circle cx="400" cy="400" r="158" fill="#061224" stroke="#E8EDF5" stroke-opacity="0.88" stroke-width="12"/>
  <ellipse cx="400" cy="400" rx="290" ry="96" transform="rotate(-24 400 400)" fill="none" stroke="#D49A67" stroke-opacity="0.82" stroke-width="11"/>
</svg>
`)

export const IMAGE_PRESETS: readonly ImagePreset[] = [
  { id: "silhouette", label: "Human silhouette", src: null },
  { id: "monolith", label: "Architectural monolith", src: MONOLITH_SVG },
  { id: "orbital", label: "Orbital aperture", src: ORBITAL_SVG },
]

export const CHARSET_PRESETS: readonly CharsetPreset[] = [
  { id: "classic", label: "Classic ramp", charset: DEFAULT_ASCII_CHARSET },
  { id: "editorial", label: "Editorial glyph", charset: " .:/+=*t2" },
  { id: "minimal", label: "Minimal dots", charset: " .·:+=*#" },
  { id: "architectural", label: "Architectural", charset: " .:-|/+#@" },
  { id: "dense", label: "Dense telemetry", charset: " .,:;i1tfLCG08@" },
]

export const PALETTE_PRESETS: readonly PalettePreset[] = [
  {
    id: "hangbong",
    label: "HangBong cobalt",
    appearance: "dark",
    palette: ASCII_SHADER_HANGBONG_PALETTE,
  },
  {
    id: "atmospheric",
    label: "Atmospheric navy",
    appearance: "dark",
    palette: ASCII_SHADER_DARK_PALETTE,
  },
  {
    id: "solstice",
    label: "Warm solstice",
    appearance: "dark",
    palette: {
      deepNavy: "#070812",
      midnightBlue: "#181B2C",
      steelBlue: "#45536E",
      luminousLime: "#D49A67",
      mutedAmber: "#E3B87A",
      softWhite: "#F2ECE4",
    },
  },
  {
    id: "alabaster",
    label: "Alabaster light",
    appearance: "light",
    palette: ASCII_SHADER_LIGHT_PALETTE,
  },
]

export interface DemoConfigState {
  imagePresetId: string
  customImageUrl: string
  palettePresetId: string
  charsetPresetId: string
  appearance: ASCIIShaderAppearance
  characterSize: number
  asciiIntensity: number
  imageBlur: number
  animationSpeed: number
  noiseIntensity: number
  bloomIntensity: number
  distortionStrength: number
  parallaxStrength: number
  showGrid: boolean
  reducedMotion: boolean
}

export const INITIAL_DEMO_CONFIG: DemoConfigState = {
  imagePresetId: "silhouette",
  customImageUrl: "",
  palettePresetId: "atmospheric",
  charsetPresetId: "classic",
  appearance: "dark",
  characterSize: 16,
  asciiIntensity: 0.86,
  imageBlur: 0.65,
  animationSpeed: 1,
  noiseIntensity: 0.08,
  bloomIntensity: 0.55,
  distortionStrength: 0.42,
  parallaxStrength: 0.35,
  showGrid: true,
  reducedMotion: false,
}

export function buildUsageSnippet(
  config: DemoConfigState,
  resolvedCharset: string
): string {
  const lines = [
    `import { ASCIIShaderBackground } from "@workspace/ui/components/ui/ascii-shader-background"`,
    ``,
    `export function HeroSection() {`,
    `  return (`,
    `    <ASCIIShaderBackground`,
    ...(config.customImageUrl.trim()
      ? [`      imageSrc=${JSON.stringify(config.customImageUrl.trim())}`]
      : []),
    `      appearance=${JSON.stringify(config.appearance)}`,
    ...(resolvedCharset !== DEFAULT_ASCII_CHARSET
      ? [`      asciiCharset=${JSON.stringify(resolvedCharset)}`]
      : []),
    `      characterSize={${config.characterSize}}`,
    `      asciiIntensity={${config.asciiIntensity.toFixed(2)}}`,
    `      imageBlur={${config.imageBlur.toFixed(2)}}`,
    `      animationSpeed={${config.animationSpeed.toFixed(2)}}`,
    `      noiseIntensity={${config.noiseIntensity.toFixed(2)}}`,
    `      bloomIntensity={${config.bloomIntensity.toFixed(2)}}`,
    `      distortionStrength={${config.distortionStrength.toFixed(2)}}`,
    `      parallaxStrength={${config.parallaxStrength.toFixed(2)}}`,
    `      showGrid={${String(config.showGrid)}}`,
    ...(config.reducedMotion ? [`      reducedMotion`] : []),
    `      className="min-h-screen"`,
    `    >`,
    `      <div className="mx-auto max-w-4xl px-6 py-24">`,
    `        <h1 className="text-title-small-medium">Computational atmosphere</h1>`,
    `      </div>`,
    `    </ASCIIShaderBackground>`,
    `  )`,
    `}`,
  ]
  return lines.join("\n")
}
