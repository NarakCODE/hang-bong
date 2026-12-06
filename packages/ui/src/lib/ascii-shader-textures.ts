import {
  ASCII_SHADER_DARK_PALETTE,
  hexToNormalizedRgb,
  type ASCIIShaderPalette,
} from "@workspace/ui/lib/ascii-shader-types"

export interface LoadedTextureInfo {
  texture: WebGLTexture
  width: number
  height: number
}

function hexToRgba(hex: string, alpha: number, fallbackHex = "#030617"): string {
  const fallback = hexToNormalizedRgb(fallbackHex, [0.012, 0.024, 0.09])
  const [r, g, b] = hexToNormalizedRgb(hex, fallback)
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${alpha})`
}

function blendHex(hexA: string, hexB: string, t: number): string {
  const a = hexToNormalizedRgb(hexA, [0.05, 0.1, 0.2])
  const b = hexToNormalizedRgb(hexB, [0.9, 0.92, 0.96])
  const r = Math.round((a[0] + (b[0] - a[0]) * t) * 255)
  const g = Math.round((a[1] + (b[1] - a[1]) * t) * 255)
  const bl = Math.round((a[2] + (b[2] - a[2]) * t) * 255)
  return `rgb(${r}, ${g}, ${bl})`
}

export function createAsciiAtlasCanvas(
  charset: string,
  cellHeightPx = 64
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null
  const chars = Array.from(charset)
  const count = Math.max(1, chars.length)
  const slotWidth = Math.max(18, Math.round(cellHeightPx * 0.72))
  const canvas = document.createElement("canvas")
  canvas.width = slotWidth * count
  canvas.height = cellHeightPx

  const ctx = canvas.getContext("2d")
  if (!ctx) return null

  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = "#FFFFFF"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  const fontSize = Math.round(cellHeightPx * 0.58)
  ctx.font = `400 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`

  for (let i = 0; i < count; i += 1) {
    const ch = chars[i] ?? " "
    if (ch !== " ") {
      ctx.fillText(ch, i * slotWidth + slotWidth * 0.5, cellHeightPx * 0.52)
    }
  }

  return canvas
}

export function createDefaultSilhouetteCanvas(
  width = 768,
  height = 512,
  palette: ASCIIShaderPalette = ASCII_SHADER_DARK_PALETTE
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")
  if (!ctx) return null

  const {
    deepNavy,
    midnightBlue,
    steelBlue,
    luminousLime,
    mutedAmber,
    softWhite,
  } = palette

  // Asymmetric atmospheric backdrop: misty left atmosphere fading to deep void on right
  const bg = ctx.createLinearGradient(0, height * 0.25, width, height * 0.65)
  bg.addColorStop(0, blendHex(midnightBlue, steelBlue, 0.28))
  bg.addColorStop(0.32, blendHex(midnightBlue, steelBlue, 0.52))
  bg.addColorStop(0.58, midnightBlue)
  bg.addColorStop(0.84, blendHex(deepNavy, midnightBlue, 0.25))
  bg.addColorStop(1, deepNavy)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  // Soft lower-left cool atmospheric mist sweep
  const lowerLeftMist = ctx.createRadialGradient(
    width * 0.24,
    height * 0.92,
    width * 0.02,
    width * 0.28,
    height * 0.85,
    width * 0.42
  )
  lowerLeftMist.addColorStop(0, hexToRgba(softWhite, 0.44))
  lowerLeftMist.addColorStop(0.42, hexToRgba(steelBlue, 0.38))
  lowerLeftMist.addColorStop(1, hexToRgba(midnightBlue, 0))
  ctx.fillStyle = lowerLeftMist
  ctx.fillRect(0, 0, width, height)

  // Upper-left soft steel wash
  const upperMist = ctx.createRadialGradient(
    width * 0.26,
    height * 0.22,
    width * 0.02,
    width * 0.32,
    height * 0.28,
    width * 0.44
  )
  upperMist.addColorStop(0, hexToRgba(steelBlue, 0.36))
  upperMist.addColorStop(1, hexToRgba(deepNavy, 0))
  ctx.fillStyle = upperMist
  ctx.fillRect(0, 0, width, height)

  // Heavily defocused dark side-profile human silhouette
  ctx.save()
  ctx.filter = `blur(${Math.round(width * 0.024)}px)`
  ctx.fillStyle = blendHex(deepNavy, "#000000", 0.68)
  ctx.beginPath()
  ctx.moveTo(width * 0.41, height * 0.21)
  ctx.bezierCurveTo(
    width * 0.44,
    height * 0.07,
    width * 0.60,
    height * 0.08,
    width * 0.645,
    height * 0.24
  )
  ctx.bezierCurveTo(
    width * 0.67,
    height * 0.34,
    width * 0.65,
    height * 0.45,
    width * 0.605,
    height * 0.53
  )
  ctx.bezierCurveTo(
    width * 0.67,
    height * 0.63,
    width * 0.74,
    height * 0.78,
    width * 0.76,
    height * 1.05
  )
  ctx.lineTo(width * 0.455, height * 1.05)
  ctx.bezierCurveTo(
    width * 0.465,
    height * 0.85,
    width * 0.455,
    height * 0.69,
    width * 0.425,
    height * 0.58
  )
  ctx.bezierCurveTo(
    width * 0.395,
    height * 0.52,
    width * 0.385,
    height * 0.45,
    width * 0.405,
    height * 0.39
  )
  ctx.bezierCurveTo(
    width * 0.38,
    height * 0.34,
    width * 0.385,
    height * 0.27,
    width * 0.41,
    height * 0.21
  )
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  // Primary luminous prismatic face/visor cloud tinted cleanly from active palette
  ctx.save()
  ctx.globalCompositeOperation = "screen"

  const warmPlume = ctx.createRadialGradient(
    width * 0.415,
    height * 0.365,
    width * 0.008,
    width * 0.42,
    height * 0.365,
    width * 0.108
  )
  warmPlume.addColorStop(0, hexToRgba(mutedAmber, 0.90))
  warmPlume.addColorStop(0.45, hexToRgba(mutedAmber, 0.48))
  warmPlume.addColorStop(1, "rgba(0, 0, 0, 0)")
  ctx.fillStyle = warmPlume
  ctx.fillRect(0, 0, width, height)

  const coreCloud = ctx.createRadialGradient(
    width * 0.485,
    height * 0.345,
    width * 0.012,
    width * 0.485,
    height * 0.35,
    width * 0.128
  )
  coreCloud.addColorStop(0, hexToRgba(luminousLime, 0.92))
  coreCloud.addColorStop(0.42, hexToRgba(luminousLime, 0.62))
  coreCloud.addColorStop(0.76, hexToRgba(steelBlue, 0.30))
  coreCloud.addColorStop(1, "rgba(0, 0, 0, 0)")
  ctx.fillStyle = coreCloud
  ctx.fillRect(0, 0, width, height)

  const rimCloud = ctx.createRadialGradient(
    width * 0.545,
    height * 0.34,
    width * 0.006,
    width * 0.545,
    height * 0.34,
    width * 0.09
  )
  rimCloud.addColorStop(0, hexToRgba(softWhite, 0.84))
  rimCloud.addColorStop(0.5, hexToRgba(steelBlue, 0.42))
  rimCloud.addColorStop(1, "rgba(0, 0, 0, 0)")
  ctx.fillStyle = rimCloud
  ctx.fillRect(0, 0, width, height)

  // Secondary lower-left luminous mist cloud rising along the front chest edge
  const chestCloud = ctx.createRadialGradient(
    width * 0.365,
    height * 0.89,
    width * 0.014,
    width * 0.37,
    height * 0.88,
    width * 0.145
  )
  chestCloud.addColorStop(0, hexToRgba(softWhite, 0.84))
  chestCloud.addColorStop(0.42, hexToRgba(luminousLime, 0.46))
  chestCloud.addColorStop(0.75, hexToRgba(steelBlue, 0.26))
  chestCloud.addColorStop(1, "rgba(0, 0, 0, 0)")
  ctx.fillStyle = chestCloud
  ctx.fillRect(0, 0, width, height)

  ctx.restore()

  return canvas
}

export function uploadCanvasTexture(
  gl: WebGLRenderingContext,
  source: TexImageSource,
  existingTexture: WebGLTexture | null,
  flipY = true
): WebGLTexture | null {
  const texture = existingTexture ?? gl.createTexture()
  if (!texture) return null

  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipY ? 1 : 0)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
  gl.bindTexture(gl.TEXTURE_2D, null)

  return texture
}

export function loadImageElement(
  src: string,
  signal?: AbortSignal
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (typeof Image === "undefined") {
      reject(new Error("Image constructor is unavailable"))
      return
    }
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"))
      return
    }

    const img = new Image()
    if (!src.startsWith("data:") && !src.startsWith("blob:")) {
      img.crossOrigin = "anonymous"
    }
    img.decoding = "async"

    const cleanup = () => {
      img.onload = null
      img.onerror = null
      signal?.removeEventListener("abort", onAbort)
    }

    const onAbort = () => {
      cleanup()
      img.src = ""
      reject(new DOMException("Aborted", "AbortError"))
    }

    signal?.addEventListener("abort", onAbort, { once: true })

    img.onload = () => {
      cleanup()
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img)
      } else {
        reject(new Error("Loaded image has zero dimensions"))
      }
    }

    img.onerror = () => {
      cleanup()
      reject(new Error(`Failed to load image texture: ${src}`))
    }

    img.src = src
  })
}
