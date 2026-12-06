import assert from "node:assert/strict"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { ASCIIShaderBackground } from "@workspace/ui/components/ui/ascii-shader-background"
import {
  ASCII_SHADER_FRAGMENT_SOURCE,
  ASCII_SHADER_VERTEX_SOURCE,
} from "@workspace/ui/lib/ascii-shader-shaders"
import {
  ASCII_SHADER_DARK_PALETTE,
  ASCII_SHADER_LIGHT_PALETTE,
  DEFAULT_ASCII_CHARSET,
  hexToNormalizedRgb,
  resolvePalette,
  resolveShaderConfig,
  sanitizeAsciiCharset,
} from "@workspace/ui/lib/ascii-shader-types"

test("hexToNormalizedRgb parses 3-digit and 6-digit hex colors with safe fallback", () => {
  const navy = hexToNormalizedRgb("#030617", [0, 0, 0])
  assert.ok(Math.abs(navy[0] - 3 / 255) < 1e-6)
  assert.ok(Math.abs(navy[1] - 6 / 255) < 1e-6)
  assert.ok(Math.abs(navy[2] - 23 / 255) < 1e-6)

  const shortWhite = hexToNormalizedRgb("#fff", [0, 0, 0])
  assert.deepEqual(shortWhite, [1, 1, 1])

  const fallback = hexToNormalizedRgb("invalid", [0.1, 0.2, 0.3])
  assert.deepEqual(fallback, [0.1, 0.2, 0.3])
})

test("resolveShaderConfig clamps bounds, preserves palette defaults, and zeroes parallax under reduced motion", () => {
  const darkPalette = resolvePalette("dark", { luminousLime: "#B8F260" })
  assert.equal(darkPalette.deepNavy, ASCII_SHADER_DARK_PALETTE.deepNavy)
  assert.equal(darkPalette.luminousLime, "#B8F260")

  const lightPalette = resolvePalette("light")
  assert.equal(lightPalette.deepNavy, ASCII_SHADER_LIGHT_PALETTE.deepNavy)

  assert.equal(sanitizeAsciiCharset("x"), DEFAULT_ASCII_CHARSET)
  assert.equal(sanitizeAsciiCharset(" .:#@"), " .:#@")

  const resolved = resolveShaderConfig(
    {
      characterSize: 120,
      asciiIntensity: 4,
      imageBlur: -2,
      animationSpeed: 10,
      noiseIntensity: 1,
      parallaxStrength: 0.8,
      maxDpr: 5,
    },
    "dark",
    true
  )

  assert.equal(resolved.characterSize, 36)
  assert.equal(resolved.asciiIntensity, 1)
  assert.equal(resolved.imageBlur, 0)
  assert.equal(resolved.animationSpeed, 3)
  assert.equal(resolved.noiseIntensity, 0.35)
  assert.equal(resolved.parallaxStrength, 0)
  assert.equal(resolved.maxDpr, 2.5)
})

test("GLSL shader sources declare required uniforms and visual stages", () => {
  assert.match(ASCII_SHADER_VERTEX_SOURCE, /attribute vec2 aPosition/)
  assert.match(ASCII_SHADER_FRAGMENT_SOURCE, /float snoise\(vec2 v\)/)
  assert.match(ASCII_SHADER_FRAGMENT_SOURCE, /vec3 sampleBlurredImage/)
  assert.match(ASCII_SHADER_FRAGMENT_SOURCE, /vec4 evaluateOrganicField/)
  assert.match(ASCII_SHADER_FRAGMENT_SOURCE, /1\.02 \+ 0\.02 \* sin/)
  assert.match(ASCII_SHADER_FRAGMENT_SOURCE, /uniform sampler2D uAsciiAtlas/)
  assert.match(ASCII_SHADER_FRAGMENT_SOURCE, /uniform float uBloomIntensity/)
  assert.match(ASCII_SHADER_FRAGMENT_SOURCE, /uniform float uShowGrid/)
})

test("ASCIIShaderBackground renders non-blocking static fallback and independent children during SSR", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      ASCIIShaderBackground,
      {
        appearance: "dark",
        reducedMotion: true,
        showGrid: true,
      },
      React.createElement("h1", null, "Hero heading")
    )
  )

  assert.match(html, /data-slot="ascii-shader-background"/)
  assert.match(html, /data-slot="ascii-shader-fallback"/)
  assert.match(html, /data-slot="ascii-shader-canvas"/)
  assert.match(html, /pointer-events-none/)
  assert.doesNotMatch(html, /<(?:circle|ellipse|path)\b/)
  assert.match(html, /Hero heading/)
})
