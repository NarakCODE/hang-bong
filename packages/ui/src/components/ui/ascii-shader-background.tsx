"use client"

import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react"
import {
  createShaderPipeline,
  disposeShaderPipeline,
  type CompiledShaderPipeline,
} from "@workspace/ui/lib/ascii-shader-shaders"
import {
  createAsciiAtlasCanvas,
  createDefaultSilhouetteCanvas,
  loadImageElement,
  uploadCanvasTexture,
} from "@workspace/ui/lib/ascii-shader-textures"
import {
  ASCII_SHADER_DARK_PALETTE,
  ASCII_SHADER_DEFAULTS,
  ASCII_SHADER_HANGBONG_PALETTE,
  ASCII_SHADER_LIGHT_PALETTE,
  DEFAULT_ASCII_CHARSET,
  resolveShaderConfig,
  type ASCIIShaderAppearance,
  type ASCIIShaderBackgroundProps,
  type ASCIIShaderPalette,
  type ASCIIShaderReducedMotion,
  type ResolvedShaderConfig,
} from "@workspace/ui/lib/ascii-shader-types"
import { cn } from "@workspace/ui/lib/utils"

const REDUCED_MOTION_STATIC_TIME = 4.2
const MAX_FRAME_DELTA_SECONDS = 0.05

function detectDocumentDarkMode(): boolean {
  if (typeof document === "undefined") return true
  const root = document.documentElement
  if (root.classList.contains("dark")) return true
  if (root.classList.contains("light")) return false
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
  }
  return true
}

function detectSystemReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

function ASCIIShaderBackground({
  imageSrc = null,
  imageAlt = "",
  palette,
  asciiCharset = ASCII_SHADER_DEFAULTS.asciiCharset,
  characterSize = ASCII_SHADER_DEFAULTS.characterSize,
  asciiIntensity = ASCII_SHADER_DEFAULTS.asciiIntensity,
  imageBlur = ASCII_SHADER_DEFAULTS.imageBlur,
  animationSpeed = ASCII_SHADER_DEFAULTS.animationSpeed,
  noiseIntensity = ASCII_SHADER_DEFAULTS.noiseIntensity,
  bloomIntensity = ASCII_SHADER_DEFAULTS.bloomIntensity,
  distortionStrength = ASCII_SHADER_DEFAULTS.distortionStrength,
  parallaxStrength = ASCII_SHADER_DEFAULTS.parallaxStrength,
  showGrid = ASCII_SHADER_DEFAULTS.showGrid,
  gridOpacity = ASCII_SHADER_DEFAULTS.gridOpacity,
  appearance = ASCII_SHADER_DEFAULTS.appearance,
  reducedMotion = ASCII_SHADER_DEFAULTS.reducedMotion,
  maxDpr = ASCII_SHADER_DEFAULTS.maxDpr,
  className,
  canvasClassName,
  contentClassName,
  children,
  onWebGLFallback,
}: ASCIIShaderBackgroundProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const fallbackId = useId().replace(/:/g, "")
  const onFallbackRef = useRef(onWebGLFallback)
  const imageSrcRef = useRef(imageSrc)

  const [webglReady, setWebglReady] = useState<boolean>(false)
  const [webglFallback, setWebglFallback] = useState<boolean>(false)

  const subscribeDocumentDark = useCallback(
    (onStoreChange: () => void) => {
      if (appearance !== "auto" || typeof document === "undefined") {
        return () => {}
      }
      const observer = new MutationObserver(onStoreChange)
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
      })
      const mql =
        typeof window.matchMedia === "function"
          ? window.matchMedia("(prefers-color-scheme: dark)")
          : null
      mql?.addEventListener("change", onStoreChange)
      return () => {
        observer.disconnect()
        mql?.removeEventListener("change", onStoreChange)
      }
    },
    [appearance]
  )
  const documentDark = useSyncExternalStore(
    subscribeDocumentDark,
    detectDocumentDarkMode,
    () => true
  )

  const subscribeReducedMotion = useCallback(
    (onStoreChange: () => void) => {
      if (
        reducedMotion !== "auto" ||
        typeof window === "undefined" ||
        typeof window.matchMedia !== "function"
      ) {
        return () => {}
      }
      const mql = window.matchMedia("(prefers-reduced-motion: reduce)")
      mql.addEventListener("change", onStoreChange)
      return () => mql.removeEventListener("change", onStoreChange)
    },
    [reducedMotion]
  )
  const systemReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    detectSystemReducedMotion,
    () => false
  )

  const resolvedAppearance: "dark" | "light" =
    appearance === "auto" ? (documentDark ? "dark" : "light") : appearance
  const resolvedReducedMotion =
    reducedMotion === "auto" ? systemReducedMotion : reducedMotion

  const resolvedConfig = useMemo<ResolvedShaderConfig>(
    () =>
      resolveShaderConfig(
        {
          imageSrc,
          palette,
          asciiCharset,
          characterSize,
          asciiIntensity,
          imageBlur,
          animationSpeed,
          noiseIntensity,
          bloomIntensity,
          distortionStrength,
          parallaxStrength,
          showGrid,
          gridOpacity,
          appearance,
          reducedMotion,
          maxDpr,
        },
        resolvedAppearance,
        resolvedReducedMotion
      ),
    [
      imageSrc,
      palette,
      asciiCharset,
      characterSize,
      asciiIntensity,
      imageBlur,
      animationSpeed,
      noiseIntensity,
      bloomIntensity,
      distortionStrength,
      parallaxStrength,
      showGrid,
      gridOpacity,
      appearance,
      reducedMotion,
      maxDpr,
      resolvedAppearance,
      resolvedReducedMotion,
    ]
  )

  const configRef = useRef<ResolvedShaderConfig>(resolvedConfig)

  useEffect(() => {
    onFallbackRef.current = onWebGLFallback
    imageSrcRef.current = imageSrc
    configRef.current = resolvedConfig
  }, [onWebGLFallback, imageSrc, resolvedConfig])

  const runtimeRef = useRef<{
    gl: WebGLRenderingContext | null
    pipeline: CompiledShaderPipeline | null
    imageTexture: WebGLTexture | null
    atlasTexture: WebGLTexture | null
    imageWidth: number
    imageHeight: number
    dpr: number
    elapsed: number
    lastFrameMs: number
    pointerTargetX: number
    pointerTargetY: number
    pointerX: number
    pointerY: number
    isVisible: boolean
    isDocumentVisible: boolean
    rafId: number | null
    uploadedCharset: string
    drawFrame: (nowMs: number, singleShot?: boolean) => void
    scheduleLoop: () => void
  }>({
    gl: null,
    pipeline: null,
    imageTexture: null,
    atlasTexture: null,
    imageWidth: 512,
    imageHeight: 512,
    dpr: 1,
    elapsed: REDUCED_MOTION_STATIC_TIME,
    lastFrameMs: 0,
    pointerTargetX: 0,
    pointerTargetY: 0,
    pointerX: 0,
    pointerY: 0,
    isVisible: true,
    isDocumentVisible: true,
    rafId: null,
    uploadedCharset: "",
    drawFrame: () => {},
    scheduleLoop: () => {},
  })

  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!container || !canvas) return

    const rt = runtimeRef.current
    rt.isDocumentVisible = document.visibilityState !== "hidden"

    const triggerFallback = () => {
      setWebglFallback(true)
      setWebglReady(false)
      onFallbackRef.current?.()
    }

    const initContext = (): boolean => {
      const gl =
        canvas.getContext("webgl", {
          alpha: false,
          antialias: false,
          depth: false,
          stencil: false,
          preserveDrawingBuffer: false,
          powerPreference: "high-performance",
        }) ??
        (canvas.getContext("experimental-webgl") as WebGLRenderingContext | null)

      if (!gl) {
        triggerFallback()
        return false
      }

      const pipeline = createShaderPipeline(gl)
      if (!pipeline) {
        triggerFallback()
        return false
      }

      rt.gl = gl
      rt.pipeline = pipeline

      const silhouetteCanvas = createDefaultSilhouetteCanvas(
        768,
        512,
        configRef.current.palette
      )
      if (silhouetteCanvas) {
        rt.imageTexture = uploadCanvasTexture(gl, silhouetteCanvas, null, true)
        rt.imageWidth = silhouetteCanvas.width
        rt.imageHeight = silhouetteCanvas.height
      }

      const atlasCanvas = createAsciiAtlasCanvas(configRef.current.asciiCharset)
      if (atlasCanvas) {
        rt.atlasTexture = uploadCanvasTexture(gl, atlasCanvas, null, true)
        rt.uploadedCharset = configRef.current.asciiCharset
      }

      setWebglFallback(false)
      setWebglReady(true)
      return true
    }

    const syncCanvasSize = () => {
      const gl = rt.gl
      if (!gl) return
      const rect = container.getBoundingClientRect()
      const cssWidth = Math.max(1, Math.round(rect.width))
      const cssHeight = Math.max(1, Math.round(rect.height))
      const dpr = Math.min(
        window.devicePixelRatio || 1,
        configRef.current.maxDpr
      )
      rt.dpr = dpr
      const backingWidth = Math.max(1, Math.round(cssWidth * dpr))
      const backingHeight = Math.max(1, Math.round(cssHeight * dpr))
      if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
        canvas.width = backingWidth
        canvas.height = backingHeight
        gl.viewport(0, 0, backingWidth, backingHeight)
      }
    }

    const render = (nowMs: number, singleShot = false) => {
      const gl = rt.gl
      const pipeline = rt.pipeline
      if (!gl || !pipeline || gl.isContextLost()) return

      const cfg = configRef.current
      const dt =
        rt.lastFrameMs > 0
          ? Math.min(MAX_FRAME_DELTA_SECONDS, Math.max(0, (nowMs - rt.lastFrameMs) / 1000))
          : 0
      rt.lastFrameMs = nowMs

      if (cfg.reducedMotion) {
        rt.pointerX = 0
        rt.pointerY = 0
      } else if (!singleShot) {
        rt.elapsed += dt * cfg.animationSpeed
        const smoothing = 1 - Math.exp(-dt * 4.5)
        rt.pointerX += (rt.pointerTargetX - rt.pointerX) * smoothing
        rt.pointerY += (rt.pointerTargetY - rt.pointerY) * smoothing
      }

      gl.useProgram(pipeline.program)
      gl.bindBuffer(gl.ARRAY_BUFFER, pipeline.positionBuffer)
      if (pipeline.positionAttribute >= 0) {
        gl.enableVertexAttribArray(pipeline.positionAttribute)
        gl.vertexAttribPointer(pipeline.positionAttribute, 2, gl.FLOAT, false, 0, 0)
      }

      const u = pipeline.uniforms
      gl.uniform1f(
        u.uTime,
        cfg.reducedMotion ? REDUCED_MOTION_STATIC_TIME : rt.elapsed
      )
      gl.uniform2f(u.uResolution, canvas.width, canvas.height)
      gl.uniform1f(u.uDpr, rt.dpr)
      gl.uniform2f(u.uImageSize, rt.imageWidth, rt.imageHeight)
      gl.uniform1f(u.uImageMix, 1)
      gl.uniform1f(u.uCharsetLength, Array.from(cfg.asciiCharset).length)
      gl.uniform1f(u.uCharacterSize, cfg.characterSize)
      gl.uniform1f(u.uAsciiIntensity, cfg.asciiIntensity)
      gl.uniform1f(u.uImageBlur, cfg.imageBlur)
      gl.uniform1f(u.uNoiseIntensity, cfg.noiseIntensity)
      gl.uniform1f(u.uBloomIntensity, cfg.bloomIntensity)
      gl.uniform1f(u.uDistortionStrength, cfg.distortionStrength)
      gl.uniform1f(u.uParallaxStrength, cfg.parallaxStrength)
      gl.uniform2f(u.uPointer, rt.pointerX, rt.pointerY)
      gl.uniform1f(u.uShowGrid, cfg.showGrid ? 1 : 0)
      gl.uniform1f(u.uGridOpacity, cfg.gridOpacity)
      gl.uniform1f(u.uLightMode, cfg.appearance === "light" ? 1 : 0)

      const p = cfg.paletteRgb
      gl.uniform3f(u.uColorDeepNavy, p.deepNavy[0], p.deepNavy[1], p.deepNavy[2])
      gl.uniform3f(
        u.uColorMidnightBlue,
        p.midnightBlue[0],
        p.midnightBlue[1],
        p.midnightBlue[2]
      )
      gl.uniform3f(
        u.uColorSteelBlue,
        p.steelBlue[0],
        p.steelBlue[1],
        p.steelBlue[2]
      )
      gl.uniform3f(
        u.uColorLuminousLime,
        p.luminousLime[0],
        p.luminousLime[1],
        p.luminousLime[2]
      )
      gl.uniform3f(
        u.uColorMutedAmber,
        p.mutedAmber[0],
        p.mutedAmber[1],
        p.mutedAmber[2]
      )
      gl.uniform3f(
        u.uColorSoftWhite,
        p.softWhite[0],
        p.softWhite[1],
        p.softWhite[2]
      )

      if (rt.imageTexture) {
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, rt.imageTexture)
        gl.uniform1i(u.uImageTex, 0)
      }

      if (rt.atlasTexture) {
        gl.activeTexture(gl.TEXTURE1)
        gl.bindTexture(gl.TEXTURE_2D, rt.atlasTexture)
        gl.uniform1i(u.uAsciiAtlas, 1)
      }

      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }

    const stopLoop = () => {
      if (rt.rafId !== null) {
        cancelAnimationFrame(rt.rafId)
        rt.rafId = null
      }
      rt.lastFrameMs = 0
    }

    const tick = (nowMs: number) => {
      rt.rafId = null
      if (!rt.isVisible || !rt.isDocumentVisible) {
        rt.lastFrameMs = 0
        return
      }
      render(nowMs, false)
      if (!configRef.current.reducedMotion) {
        rt.rafId = requestAnimationFrame(tick)
      }
    }

    const scheduleLoop = () => {
      if (!rt.gl || !rt.pipeline || rt.gl.isContextLost()) return
      if (!rt.isVisible || !rt.isDocumentVisible) {
        stopLoop()
        return
      }
      if (configRef.current.reducedMotion) {
        stopLoop()
        render(performance.now(), true)
        return
      }
      if (rt.rafId === null) {
        rt.lastFrameMs = performance.now()
        rt.rafId = requestAnimationFrame(tick)
      }
    }

    rt.drawFrame = render
    rt.scheduleLoop = scheduleLoop

    if (!initContext()) return
    syncCanvasSize()
    render(performance.now(), true)
    scheduleLoop()

    const resizeObserver = new ResizeObserver(() => {
      syncCanvasSize()
      render(performance.now(), true)
    })
    resizeObserver.observe(container)

    const intersectionObserver =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[0]
              rt.isVisible = entry ? entry.isIntersecting : true
              if (rt.isVisible) {
                scheduleLoop()
              } else {
                stopLoop()
              }
            },
            { rootMargin: "64px" }
          )
        : null
    intersectionObserver?.observe(container)

    const onVisibilityChange = () => {
      rt.isDocumentVisible = document.visibilityState !== "hidden"
      if (rt.isDocumentVisible) {
        scheduleLoop()
      } else {
        stopLoop()
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange)

    const onPointerMove = (event: PointerEvent) => {
      if (
        configRef.current.reducedMotion ||
        configRef.current.parallaxStrength <= 0
      ) {
        return
      }
      const rect = container.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1
      const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1
      rt.pointerTargetX = Math.max(-1, Math.min(1, nx))
      rt.pointerTargetY = Math.max(-1, Math.min(1, -ny))
    }

    const onPointerLeave = () => {
      rt.pointerTargetX = 0
      rt.pointerTargetY = 0
    }

    window.addEventListener("pointermove", onPointerMove, { passive: true })
    window.addEventListener("pointerleave", onPointerLeave, { passive: true })

    const onContextLost = (event: Event) => {
      event.preventDefault()
      stopLoop()
      triggerFallback()
    }

    const onContextRestored = () => {
      if (initContext()) {
        syncCanvasSize()
        render(performance.now(), true)
        scheduleLoop()
        const currentSrc = imageSrcRef.current
        if (currentSrc) {
          loadImageElement(currentSrc)
            .then((img) => {
              const currentGl = runtimeRef.current.gl
              if (!currentGl || currentGl.isContextLost()) return
              runtimeRef.current.imageTexture = uploadCanvasTexture(
                currentGl,
                img,
                runtimeRef.current.imageTexture,
                true
              )
              runtimeRef.current.imageWidth = img.naturalWidth
              runtimeRef.current.imageHeight = img.naturalHeight
              runtimeRef.current.drawFrame(performance.now(), true)
            })
            .catch(() => {})
        }
      }
    }

    canvas.addEventListener("webglcontextlost", onContextLost)
    canvas.addEventListener("webglcontextrestored", onContextRestored)

    return () => {
      stopLoop()
      resizeObserver.disconnect()
      intersectionObserver?.disconnect()
      document.removeEventListener("visibilitychange", onVisibilityChange)
      window.removeEventListener("pointermove", onPointerMove)
      window.removeEventListener("pointerleave", onPointerLeave)
      canvas.removeEventListener("webglcontextlost", onContextLost)
      canvas.removeEventListener("webglcontextrestored", onContextRestored)

      const gl = rt.gl
      if (gl) {
        if (rt.imageTexture) gl.deleteTexture(rt.imageTexture)
        if (rt.atlasTexture) gl.deleteTexture(rt.atlasTexture)
        disposeShaderPipeline(gl, rt.pipeline)
      }
      rt.gl = null
      rt.pipeline = null
      rt.imageTexture = null
      rt.atlasTexture = null
      rt.uploadedCharset = ""
    }
  }, [])

  // Sync charset atlas and redraw on live prop changes without tearing down WebGL
  useEffect(() => {
    const rt = runtimeRef.current
    const gl = rt.gl
    if (!gl || gl.isContextLost()) return

    if (rt.uploadedCharset !== resolvedConfig.asciiCharset) {
      const atlasCanvas = createAsciiAtlasCanvas(resolvedConfig.asciiCharset)
      if (atlasCanvas) {
        rt.atlasTexture = uploadCanvasTexture(
          gl,
          atlasCanvas,
          rt.atlasTexture,
          true
        )
        rt.uploadedCharset = resolvedConfig.asciiCharset
      }
    }

    const canvas = canvasRef.current
    const container = containerRef.current
    if (canvas && container) {
      const rect = container.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, resolvedConfig.maxDpr)
      if (dpr !== rt.dpr && rect.width > 0 && rect.height > 0) {
        rt.dpr = dpr
        canvas.width = Math.max(1, Math.round(rect.width * dpr))
        canvas.height = Math.max(1, Math.round(rect.height * dpr))
        gl.viewport(0, 0, canvas.width, canvas.height)
      }
    }

    rt.drawFrame(performance.now(), true)
    rt.scheduleLoop()
  }, [resolvedConfig])

  const paletteSignature = `${resolvedConfig.palette.deepNavy}|${resolvedConfig.palette.midnightBlue}|${resolvedConfig.palette.steelBlue}|${resolvedConfig.palette.luminousLime}|${resolvedConfig.palette.mutedAmber}|${resolvedConfig.palette.softWhite}`

  // Load or reset source image texture independently
  useEffect(() => {
    const rt = runtimeRef.current
    const gl = rt.gl
    if (!gl || gl.isContextLost()) return

    if (!imageSrc) {
      const silhouetteCanvas = createDefaultSilhouetteCanvas(
        768,
        512,
        configRef.current.palette
      )
      if (silhouetteCanvas) {
        rt.imageTexture = uploadCanvasTexture(
          gl,
          silhouetteCanvas,
          rt.imageTexture,
          true
        )
        rt.imageWidth = silhouetteCanvas.width
        rt.imageHeight = silhouetteCanvas.height
        rt.drawFrame(performance.now(), true)
      }
      return
    }

    const controller = new AbortController()
    loadImageElement(imageSrc, controller.signal)
      .then((img) => {
        if (controller.signal.aborted) return
        const currentGl = runtimeRef.current.gl
        if (!currentGl || currentGl.isContextLost()) return
        runtimeRef.current.imageTexture = uploadCanvasTexture(
          currentGl,
          img,
          runtimeRef.current.imageTexture,
          true
        )
        runtimeRef.current.imageWidth = img.naturalWidth
        runtimeRef.current.imageHeight = img.naturalHeight
        runtimeRef.current.drawFrame(performance.now(), true)
      })
      .catch(() => {
        if (controller.signal.aborted) return
        const currentGl = runtimeRef.current.gl
        if (!currentGl || currentGl.isContextLost()) return
        const fallbackCanvas = createDefaultSilhouetteCanvas(
          768,
          512,
          configRef.current.palette
        )
        if (fallbackCanvas) {
          runtimeRef.current.imageTexture = uploadCanvasTexture(
            currentGl,
            fallbackCanvas,
            runtimeRef.current.imageTexture,
            true
          )
          runtimeRef.current.imageWidth = fallbackCanvas.width
          runtimeRef.current.imageHeight = fallbackCanvas.height
          runtimeRef.current.drawFrame(performance.now(), true)
        }
      })

    return () => {
      controller.abort()
    }
  }, [imageSrc, paletteSignature])

  const blurRadiusPx = Math.round(resolvedConfig.imageBlur * 18)
  const mistGradId = `${fallbackId}-mist`
  const glowGradId = `${fallbackId}-glow`
  const blurFilterId = `${fallbackId}-blur`

  return (
    <div
      ref={containerRef}
      data-slot="ascii-shader-background"
      data-appearance={resolvedConfig.appearance}
      data-reduced-motion={resolvedConfig.reducedMotion ? "true" : "false"}
      data-webgl-fallback={webglFallback ? "true" : "false"}
      style={{ backgroundColor: resolvedConfig.palette.deepNavy }}
      className={cn(
        "relative isolate w-full overflow-hidden",
        resolvedConfig.appearance === "dark"
          ? "text-text-white"
          : "text-text-black",
        className
      )}
    >
      <div
        aria-hidden="true"
        data-slot="ascii-shader-fallback"
        className={cn(
          "pointer-events-none absolute inset-0 select-none overflow-hidden transition-opacity duration-200 ease-out motion-reduce:transition-none",
          webglReady && !webglFallback ? "opacity-0" : "opacity-100"
        )}
      >
          {webglFallback && imageSrc ? (
            <img
              src={imageSrc}
              alt={imageAlt}
              style={{
                filter: blurRadiusPx > 0 ? `blur(${blurRadiusPx}px)` : undefined,
                opacity: resolvedConfig.appearance === "dark" ? 0.55 : 0.35,
              }}
              className="size-full scale-105 object-cover"
            />
          ) : (
            <svg
              viewBox="0 0 1000 625"
              preserveAspectRatio="xMidYMid slice"
              className="size-full"
            >
              <defs>
                <radialGradient id={mistGradId} cx="24%" cy="52%" r="62%">
                  <stop
                    offset="0%"
                    stopColor={resolvedConfig.palette.steelBlue}
                    stopOpacity={resolvedConfig.appearance === "dark" ? 0.32 : 0.22}
                  />
                  <stop
                    offset="55%"
                    stopColor={resolvedConfig.palette.midnightBlue}
                    stopOpacity={resolvedConfig.appearance === "dark" ? 0.52 : 0.35}
                  />
                  <stop
                    offset="100%"
                    stopColor={resolvedConfig.palette.deepNavy}
                    stopOpacity="0"
                  />
                </radialGradient>
                {webglFallback ? (
                  <>
                    <radialGradient id={glowGradId} cx="48%" cy="36%" r="22%">
                      <stop
                        offset="0%"
                        stopColor={resolvedConfig.palette.luminousLime}
                        stopOpacity="0.48"
                      />
                      <stop
                        offset="55%"
                        stopColor={resolvedConfig.palette.mutedAmber}
                        stopOpacity="0.24"
                      />
                      <stop
                        offset="100%"
                        stopColor={resolvedConfig.palette.deepNavy}
                        stopOpacity="0"
                      />
                    </radialGradient>
                    <filter id={blurFilterId} x="-25%" y="-25%" width="150%" height="150%">
                      <feGaussianBlur stdDeviation="28" />
                    </filter>
                  </>
                ) : null}
              </defs>
              <rect
                width="1000"
                height="625"
                fill={resolvedConfig.palette.deepNavy}
              />
              <rect width="1000" height="625" fill={`url(#${mistGradId})`} />
              {webglFallback ? (
                <>
                  <path
                    d="M410 130 C440 44 600 50 645 150 C670 212 650 280 605 330 C670 392 740 486 760 650 L455 650 C465 530 455 430 425 362 C395 324 385 280 405 244 C380 212 385 168 410 130 Z"
                    fill={resolvedConfig.palette.deepNavy}
                    filter={`url(#${blurFilterId})`}
                    opacity="0.92"
                  />
                  <rect width="1000" height="625" fill={`url(#${glowGradId})`} />
                </>
              ) : null}
            </svg>
          )}
          {resolvedConfig.showGrid ? (
            <svg
              viewBox="0 0 1000 1000"
              preserveAspectRatio="none"
              className="absolute inset-0 size-full"
              style={{ opacity: resolvedConfig.gridOpacity * 0.72 }}
            >
              <line
                x1="302"
                y1="0"
                x2="302"
                y2="1000"
                stroke={resolvedConfig.palette.softWhite}
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1="698"
                y1="0"
                x2="698"
                y2="1000"
                stroke={resolvedConfig.palette.softWhite}
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1="0"
                y1="98"
                x2="1000"
                y2="98"
                stroke={resolvedConfig.palette.softWhite}
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1="0"
                y1="912"
                x2="1000"
                y2="912"
                stroke={resolvedConfig.palette.softWhite}
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          ) : null}
      </div>

      {!webglFallback ? (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          data-slot="ascii-shader-canvas"
          className={cn(
            "pointer-events-none absolute inset-0 block size-full select-none transition-opacity duration-200 ease-out motion-reduce:transition-none",
            webglReady ? "opacity-100" : "opacity-0",
            canvasClassName
          )}
        />
      ) : null}

      {children ? (
        <div
          data-slot="ascii-shader-content"
          className={cn("relative z-10", contentClassName)}
        >
          {children}
        </div>
      ) : null}
    </div>
  )
}

export {
  ASCIIShaderBackground,
  ASCII_SHADER_DARK_PALETTE,
  ASCII_SHADER_DEFAULTS,
  ASCII_SHADER_HANGBONG_PALETTE,
  ASCII_SHADER_LIGHT_PALETTE,
  DEFAULT_ASCII_CHARSET,
}
export type {
  ASCIIShaderAppearance,
  ASCIIShaderBackgroundProps,
  ASCIIShaderPalette,
  ASCIIShaderReducedMotion,
}
