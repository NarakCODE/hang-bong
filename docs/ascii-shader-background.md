# ASCIIShaderBackground

GPU-accelerated WebGL hero background for NarakUI (`@workspace/ui`) combining a softly defocused image or silhouette, luminance-driven ASCII rendering, domain-warped organic mesh gradients, restrained chromatic bloom, architectural hairlines, and procedural film grain.

## Import

```tsx
import {
  ASCIIShaderBackground,
  ASCII_SHADER_DARK_PALETTE,
  ASCII_SHADER_LIGHT_PALETTE,
} from "@workspace/ui/components/ui/ascii-shader-background"
```

Supporting modules exported by `@workspace/ui`:

- `@workspace/ui/lib/ascii-shader-types` — TypeScript props, palettes, defaults, and uniform clamping helpers.
- `@workspace/ui/lib/ascii-shader-shaders` — GLSL ES 1.00 vertex & fragment shaders and WebGL pipeline lifecycle helpers.
- `@workspace/ui/lib/ascii-shader-textures` — CORS-safe image loader, procedural silhouette fallback generator, and dynamic monospace ASCII glyph atlas builder.

Interactive demonstration route: `/prototypes/ascii-shader-background`.

## Quick start (Next.js App Router)

```tsx
import { ASCIIShaderBackground } from "@workspace/ui/components/ui/ascii-shader-background"
import { Button } from "@workspace/ui/components/ui/button"

export function Hero() {
  return (
    <ASCIIShaderBackground
      imageSrc="/images/portrait-silhouette.jpg"
      appearance="dark"
      className="min-h-[75vh]"
      contentClassName="mx-auto max-w-5xl px-6 py-24"
    >
      <h1 className="text-title-small-medium text-text-white">
        Precision intelligence for modern teams
      </h1>
      <p className="mt-4 max-w-prose text-body-regular-regular text-text-white opacity-85">
        Foreground copy renders in an isolated layer above the non-blocking WebGL canvas.
      </p>
      <div className="mt-6 flex gap-3">
        <Button mode="primary">Get started</Button>
        <Button mode="secondary">Read documentation</Button>
      </div>
    </ASCIIShaderBackground>
  )
}
```

## Custom palette & character ramp

```tsx
<ASCIIShaderBackground
  asciiCharset=" .:-=+*#%@"
  characterSize={14}
  asciiIntensity={0.82}
  imageBlur={0.68}
  bloomIntensity={0.5}
  distortionStrength={0.35}
  parallaxStrength={0.3}
  palette={{
    deepNavy: "#030617",
    midnightBlue: "#0B213B",
    steelBlue: "#315878",
    luminousLime: "#C6E870",
    mutedAmber: "#D49A67",
    softWhite: "#E8EDF5",
  }}
  showGrid
/>
```

## Light & automatic theme integration

Pass `appearance="auto"` to mirror `.dark` on `document.documentElement` (compatible with `next-themes` and NarakUI) and `prefers-color-scheme`:

```tsx
<ASCIIShaderBackground appearance="auto" className="min-h-[60vh]">
  {children}
</ASCIIShaderBackground>
```

## Component API

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `imageSrc` | `string \| null` | `null` | Source image URL or data URI. When omitted or if loading fails, renders a procedural backlit human silhouette. |
| `imageAlt` | `string` | `""` | Alt text applied to the static fallback `<img>` when WebGL is unavailable. |
| `palette` | `Partial<ASCIIShaderPalette>` | Dark/Light preset | Overrides any subset of `deepNavy`, `midnightBlue`, `steelBlue`, `luminousLime`, `mutedAmber`, and `softWhite`. |
| `asciiCharset` | `string` | `" .:-=+*#%@"` | Ordered luminance ramp from dark to bright (2–64 glyphs). Rendered to a dynamic GPU glyph atlas. |
| `characterSize` | `number` | `16` | Logical CSS pixel height of each ASCII cell (`6`–`36`). |
| `asciiIntensity` | `number` | `0.86` | Blend strength (`0`–`1`) of ASCII glyphs over the blurred source image. |
| `imageBlur` | `number` | `0.65` | Adjustable 13-tap Gaussian blur radius (`0`–`1`). |
| `animationSpeed` | `number` | `1` | Linear ambient time multiplier (`0`–`3`). |
| `noiseIntensity` | `number` | `0.08` | Procedural film grain strength (`0`–`0.35`) with minimal temporal variation. |
| `bloomIntensity` | `number` | `0.55` | Soft highlight bloom and radial chromatic light diffusion (`0`–`1`). |
| `distortionStrength` | `number` | `0.42` | Domain-warped 2D simplex fluid distortion (`0`–`1`). |
| `parallaxStrength` | `number` | `0.35` | Critically damped pointer perspective & independent layer parallax (`0`–`1`). |
| `showGrid` | `boolean` | `true` | Toggles subtle architectural frame hairlines and corner intersection accents. |
| `gridOpacity` | `number` | `0.16` | Opacity multiplier for architectural grid lines (`0`–`1`). |
| `appearance` | `"dark" \| "light" \| "auto"` | `"dark"` | Selects dark atmospheric or light alabaster shading, or tracks `.dark` automatically. |
| `reducedMotion` | `boolean \| "auto"` | `"auto"` | Respects `prefers-reduced-motion` when `"auto"`, or forces static mode when `true`. |
| `maxDpr` | `number` | `2` | Caps canvas device pixel ratio (`1`–`2.5`) to stay inside the 60 FPS GPU budget. |
| `className` | `string` | — | Additional classes on the root container. |
| `canvasClassName` | `string` | — | Additional classes on the `<canvas>` layer. |
| `contentClassName` | `string` | — | Additional classes on the foreground `children` wrapper (`relative z-10`). |
| `children` | `ReactNode` | — | Foreground hero content isolated from the pointer-events-none canvas. |
| `onWebGLFallback` | `() => void` | — | Callback invoked if WebGL initialization fails or the context is lost. |

## Shader pipeline & motion philosophy

1. **Aspect-preserving image layer**: Maps any image using `cover` UV scaling with seamless sinusoidal breathing strictly within `1.00–1.04`, subtle X/Y drift, damped pointer perspective, and a 13-tap two-ring Gaussian blur.
2. **Domain-warped atmospheric mesh**: Three-octave 2D simplex fBM warps four slowly drifting color wells (`midnightBlue`, `steelBlue`, `luminousLime`, `mutedAmber`) over `deepNavy`.
3. **Independent luminance ASCII grid**: Samples cell-centered blurred image + atmospheric energy at a gentler parallax offset than the silhouette for layered depth. Characters concentrate in illuminated regions (`smoothstep(0.14, 0.72, dynamicLum)`) and dissolve smoothly into shadow.
4. **Restrained optical finishing**: Radial chromatic bloom on peaks, subtle 4-cell architectural grid hairlines with edge fade, radial vignette, and slowly interpolated procedural grain without harsh flickering.
5. **Emil Kowalski motion principles**: Ambient movement runs at linear timing slower than interface motion, pointer parallax is critically damped with zero bounce, canvas reveal uses `duration-200 ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`), and `prefers-reduced-motion` freezes rendering to a single composed static frame.

## Performance optimizations

- **Single full-screen triangle pass**: Avoids diagonal quad overdraw and keeps fragment cost predictable for 60 FPS.
- **Zero React re-renders per frame**: Live prop changes sync through refs and update uniforms in place without recreating the WebGL context.
- **Automatic pause**: `IntersectionObserver` halts `requestAnimationFrame` off-screen; `visibilitychange` pauses when the browser tab is hidden and clamps delta time on resume.
- **DPR capping & cleanup**: Backing store resolution caps at `maxDpr` (`2`), and unmount disposes shaders, program, vertex buffer, textures, observers, and event listeners.
- **Static fallback**: When WebGL is unavailable or lost, renders a non-blocking static fallback preserving composition, blur, grid lines, and readable foreground typography.
