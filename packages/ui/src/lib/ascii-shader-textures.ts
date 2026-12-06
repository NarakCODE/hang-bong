export interface LoadedTextureInfo {
  texture: WebGLTexture
  width: number
  height: number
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

/**
 * Generates a cinematic, heavily defocused side-profile human silhouette with
 * an atmospheric midnight/steel-blue backdrop and dual luminous clouds:
 *   - R/G/B encodes the soft atmospheric scene + dark human silhouette + glowing clouds
 *   - Alpha encodes the silhouette shadow mask (0 = pure dark silhouette body, 1 = open atmosphere/glow)
 */
export function createDefaultSilhouetteCanvas(
  width = 768,
  height = 512
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")
  if (!ctx) return null

  // 1. Asymmetric atmospheric backdrop: misty midnight-steel left fading to deep navy right
  const bg = ctx.createLinearGradient(0, height * 0.25, width, height * 0.65)
  bg.addColorStop(0, "#102845")
  bg.addColorStop(0.32, "#193A5C")
  bg.addColorStop(0.58, "#0B1E36")
  bg.addColorStop(0.84, "#040A1E")
  bg.addColorStop(1, "#020512")
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  // Soft lower-left cool atmospheric mist sweep (matches the bright photographic haze on left)
  const lowerLeftMist = ctx.createRadialGradient(
    width * 0.24,
    height * 0.92,
    width * 0.02,
    width * 0.28,
    height * 0.85,
    width * 0.42
  )
  lowerLeftMist.addColorStop(0, "rgba(150, 184, 206, 0.58)")
  lowerLeftMist.addColorStop(0.42, "rgba(68, 108, 142, 0.36)")
  lowerLeftMist.addColorStop(1, "rgba(11, 33, 59, 0)")
  ctx.fillStyle = lowerLeftMist
  ctx.fillRect(0, 0, width, height)

  // Upper-left soft steel-blue wash
  const upperMist = ctx.createRadialGradient(
    width * 0.26,
    height * 0.22,
    width * 0.02,
    width * 0.32,
    height * 0.28,
    width * 0.44
  )
  upperMist.addColorStop(0, "rgba(56, 98, 134, 0.34)")
  upperMist.addColorStop(1, "rgba(3, 6, 23, 0)")
  ctx.fillStyle = upperMist
  ctx.fillRect(0, 0, width, height)

  // 2. Bold, heavily defocused dark side-profile human silhouette (clearly darker than mist!)
  ctx.save()
  ctx.filter = `blur(${Math.round(width * 0.024)}px)`
  ctx.fillStyle = "#01030B"
  ctx.beginPath()
  // Start at top-left brow/hairline arching over cranium to back of head
  ctx.moveTo(width * 0.41, height * 0.21)
  ctx.bezierCurveTo(
    width * 0.44,
    height * 0.07,
    width * 0.60,
    height * 0.08,
    width * 0.645,
    height * 0.24
  )
  // Back of skull & nape of neck
  ctx.bezierCurveTo(
    width * 0.67,
    height * 0.34,
    width * 0.65,
    height * 0.45,
    width * 0.605,
    height * 0.53
  )
  // Bold sloping back & right shoulder sweeping down to bottom-right
  ctx.bezierCurveTo(
    width * 0.67,
    height * 0.63,
    width * 0.74,
    height * 0.78,
    width * 0.76,
    height * 1.05
  )
  ctx.lineTo(width * 0.455, height * 1.05)
  // Front chest contour curving inward below the collar
  ctx.bezierCurveTo(
    width * 0.465,
    height * 0.85,
    width * 0.455,
    height * 0.69,
    width * 0.425,
    height * 0.58
  )
  // Chin / jaw / face profile facing left-upward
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

  // 3. Primary luminous prismatic face/visor cloud (warm amber -> lime -> icy steel-white)
  // Drawn with soft blur & screen-like glow across the face interior & spilling softly forward-left
  ctx.save()
  ctx.globalCompositeOperation = "screen"

  // Warm muted-amber forward plume on the left side of the face
  const amberCloud = ctx.createRadialGradient(
    width * 0.415,
    height * 0.365,
    width * 0.008,
    width * 0.42,
    height * 0.365,
    width * 0.105
  )
  amberCloud.addColorStop(0, "rgba(218, 152, 102, 0.92)")
  amberCloud.addColorStop(0.45, "rgba(202, 134, 86, 0.54)")
  amberCloud.addColorStop(1, "rgba(0, 0, 0, 0)")
  ctx.fillStyle = amberCloud
  ctx.fillRect(0, 0, width, height)

  // Luminous lime-chartreuse core centered across the face/visor
  const limeCloud = ctx.createRadialGradient(
    width * 0.485,
    height * 0.345,
    width * 0.012,
    width * 0.485,
    height * 0.35,
    width * 0.125
  )
  limeCloud.addColorStop(0, "rgba(210, 238, 128, 0.94)")
  limeCloud.addColorStop(0.42, "rgba(188, 224, 106, 0.68)")
  limeCloud.addColorStop(0.76, "rgba(88, 138, 146, 0.28)")
  limeCloud.addColorStop(1, "rgba(0, 0, 0, 0)")
  ctx.fillStyle = limeCloud
  ctx.fillRect(0, 0, width, height)

  // Soft icy steel-white highlight on the right edge of the visor cloud
  const iceCloud = ctx.createRadialGradient(
    width * 0.545,
    height * 0.34,
    width * 0.006,
    width * 0.545,
    height * 0.34,
    width * 0.088
  )
  iceCloud.addColorStop(0, "rgba(224, 234, 246, 0.86)")
  iceCloud.addColorStop(0.5, "rgba(104, 152, 192, 0.42)")
  iceCloud.addColorStop(1, "rgba(0, 0, 0, 0)")
  ctx.fillStyle = iceCloud
  ctx.fillRect(0, 0, width, height)

  // Secondary lower-left luminous mint/white cloud rising along the front chest edge
  const chestCloud = ctx.createRadialGradient(
    width * 0.365,
    height * 0.89,
    width * 0.014,
    width * 0.37,
    height * 0.88,
    width * 0.145
  )
  chestCloud.addColorStop(0, "rgba(218, 234, 222, 0.88)")
  chestCloud.addColorStop(0.42, "rgba(164, 202, 186, 0.52)")
  chestCloud.addColorStop(0.75, "rgba(74, 118, 148, 0.24)")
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
