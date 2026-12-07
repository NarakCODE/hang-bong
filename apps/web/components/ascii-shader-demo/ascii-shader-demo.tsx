"use client"

import { useMemo, useState } from "react"
import { RotateCcw } from "lucide-react"
import { ASCIIShaderBackground } from "@workspace/ui/components/ui/ascii-shader-background"
import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/ui/card"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Input } from "@workspace/ui/components/ui/input"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Switch } from "@workspace/ui/components/ui/switch"
import type { ASCIIShaderAppearance } from "@workspace/ui/lib/ascii-shader-types"
import { cn } from "@workspace/ui/lib/utils"
import {
  buildUsageSnippet,
  CHARSET_PRESETS,
  IMAGE_PRESETS,
  INITIAL_DEMO_CONFIG,
  PALETTE_PRESETS,
  type DemoConfigState,
} from "./presets"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon, Copy01Icon } from "@hugeicons/core-free-icons";

interface SliderRowProps {
  id: string
  label: string
  value: number
  min: number
  max: number
  step: number
  format: (value: number) => string
  onChange: (value: number) => void
}

function SliderRow({
  id,
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: SliderRowProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label
          htmlFor={id}
          className="text-body-small-medium text-text-primary"
        >
          {label}
        </label>
        <span className="min-w-10 text-right font-mono text-body-mini-regular text-text-secondary tabular-nums">
          {format(value)}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-2 w-full cursor-pointer accent-fill-primary"
      />
    </div>
  )
}

export function ASCIIShaderDemo() {
  const [config, setConfig] = useState<DemoConfigState>(INITIAL_DEMO_CONFIG)
  const [copied, setCopied] = useState(false)
  const [webglFallbackActive, setWebglFallbackActive] = useState(false)

  const activeImagePreset = useMemo(
    () =>
      IMAGE_PRESETS.find((item) => item.id === config.imagePresetId) ??
      IMAGE_PRESETS[0]!,
    [config.imagePresetId]
  )

  const activePalettePreset = useMemo(
    () =>
      PALETTE_PRESETS.find((item) => item.id === config.palettePresetId) ??
      PALETTE_PRESETS[0]!,
    [config.palettePresetId]
  )

  const activeCharsetPreset = useMemo(
    () =>
      CHARSET_PRESETS.find((item) => item.id === config.charsetPresetId) ??
      CHARSET_PRESETS[0]!,
    [config.charsetPresetId]
  )

  const resolvedImageSrc =
    config.customImageUrl.trim().length > 0
      ? config.customImageUrl.trim()
      : activeImagePreset.src

  const snippet = useMemo(
    () => buildUsageSnippet(config, activeCharsetPreset.charset),
    [config, activeCharsetPreset.charset]
  )

  const isLightHero = config.appearance === "light"

  const updateConfig = <K extends keyof DemoConfigState>(
    key: K,
    value: DemoConfigState[K]
  ) => {
    setConfig((prev) => ({ ...prev, [key]: value }))
  }

  const handlePaletteSelect = (paletteId: string) => {
    const preset = PALETTE_PRESETS.find((item) => item.id === paletteId)
    if (!preset) return
    setConfig((prev) => ({
      ...prev,
      palettePresetId: preset.id,
      appearance: preset.appearance,
    }))
  }

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(snippet)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  const handleReset = () => {
    setConfig(INITIAL_DEMO_CONFIG)
  }

  return (
    <main className="min-h-dvh bg-bg-base text-text-primary">
      <section aria-label="Shader hero demonstration">
        <ASCIIShaderBackground
          imageSrc={resolvedImageSrc}
          palette={activePalettePreset.palette}
          asciiCharset={activeCharsetPreset.charset}
          characterSize={config.characterSize}
          asciiIntensity={config.asciiIntensity}
          imageBlur={config.imageBlur}
          animationSpeed={config.animationSpeed}
          noiseIntensity={config.noiseIntensity}
          bloomIntensity={config.bloomIntensity}
          distortionStrength={config.distortionStrength}
          parallaxStrength={config.parallaxStrength}
          showGrid={config.showGrid}
          appearance={config.appearance}
          reducedMotion={config.reducedMotion ? true : "auto"}
          onWebGLFallback={() => setWebglFallbackActive(true)}
          className="min-h-dvh border-b border-border-gray"
          contentClassName="mx-auto flex min-h-dvh max-w-6xl flex-col justify-between px-4 py-6 sm:px-6 sm:py-8"
        >
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className={cn(
                  "text-body-regular-medium",
                  isLightHero ? "text-text-black" : "text-text-white"
                )}
              >
                NarakUI
              </span>
              <Badge
                type={webglFallbackActive ? "amber" : "blue"}
                size="small"
                title={webglFallbackActive ? "Static fallback" : "WebGL live"}
              />
            </div>

            <nav
              aria-label="Hero navigation"
              className="hidden items-center gap-1 rounded-full border border-border-gray/25 bg-bg-overlay p-1 md:flex"
            >
              <Button
                mode="secondary"
                size="small"
                className="rounded-full"
                onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
              >
                Home
              </Button>
              <Button
                mode="ghost"
                size="small"
                className={cn(
                  "rounded-full",
                  isLightHero ? "text-text-black" : "text-text-white"
                )}
                onClick={() => {
                  document
                    .getElementById("shader-controls")
                    ?.scrollIntoView({ behavior: "smooth" })
                }}
              >
                Parameters
              </Button>
              <Button
                mode="ghost"
                size="small"
                className={cn(
                  "rounded-full",
                  isLightHero ? "text-text-black" : "text-text-white"
                )}
                onClick={() => {
                  document
                    .getElementById("shader-usage")
                    ?.scrollIntoView({ behavior: "smooth" })
                }}
              >
                API
              </Button>
            </nav>

            <div className="flex items-center gap-2">
              <Button
                mode="secondary"
                size="small"
                className="rounded-full"
                onClick={() => {
                  document
                    .getElementById("shader-controls")
                    ?.scrollIntoView({ behavior: "smooth" })
                }}
              >
                Tune shader
              </Button>
            </div>
          </header>

          <div className="my-auto grid grid-cols-1 items-center gap-10 py-14 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-4">
              <div className="inline-flex items-center gap-2 rounded-full border border-border-gray/25 bg-bg-overlay py-1 pr-3 pl-1">
                <span className="rounded-full bg-bg-primary px-2 py-0.5 text-body-micro-medium text-text-primary">
                  New
                </span>
                <span
                  className={cn(
                    "text-body-mini-regular opacity-85",
                    isLightHero ? "text-text-black" : "text-text-white"
                  )}
                >
                  Shader engine 2.0 is out now
                </span>
              </div>

              <h1
                className={cn(
                  "font-mono text-3xl font-normal tracking-tight sm:text-4xl",
                  isLightHero ? "text-text-black" : "text-text-white"
                )}
              >
                Built where code{" "}
                <span className="opacity-55">meets</span> imagination.
              </h1>

              <p
                className={cn(
                  "max-w-prose text-body-regular-regular opacity-80",
                  isLightHero ? "text-text-black" : "text-text-white"
                )}
              >
                Defocused silhouettes rendered through a living luminance ASCII
                field, domain-warped gradients, and restrained optical bloom.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  mode="primary"
                  className="rounded-full px-5"
                  onClick={() => {
                    document
                      .getElementById("shader-controls")
                      ?.scrollIntoView({ behavior: "smooth" })
                  }}
                >
                  Start building
                </Button>
                <Button
                  mode="secondary"
                  className="rounded-full px-4"
                  onClick={handleReset}
                >
                  Reset defaults
                </Button>
              </div>
            </div>

            <div className="hidden lg:col-span-5 lg:block" aria-hidden="true" />

            <aside
              aria-label="Shader telemetry"
              className="grid grid-cols-3 gap-4 lg:col-span-3 lg:grid-cols-1 lg:gap-8 lg:pl-8"
            >
              <div className="space-y-1">
                <p
                  className={cn(
                    "font-mono text-title-small-medium font-normal tabular-nums",
                    isLightHero ? "text-text-black" : "text-text-white"
                  )}
                >
                  60 fps
                </p>
                <p
                  className={cn(
                    "text-body-mini-regular opacity-75",
                    isLightHero ? "text-text-black" : "text-text-white"
                  )}
                >
                  GPU fragment budget
                </p>
              </div>

              <div className="space-y-1">
                <p
                  className={cn(
                    "font-mono text-title-small-medium font-normal tabular-nums",
                    isLightHero ? "text-text-black" : "text-text-white"
                  )}
                >
                  {config.characterSize}px
                </p>
                <p
                  className={cn(
                    "text-body-mini-regular opacity-75",
                    isLightHero ? "text-text-black" : "text-text-white"
                  )}
                >
                  Luminance cell grid
                </p>
              </div>

              <div className="space-y-1">
                <p
                  className={cn(
                    "font-mono text-title-small-medium font-normal tabular-nums",
                    isLightHero ? "text-text-black" : "text-text-white"
                  )}
                >
                  {Array.from(activeCharsetPreset.charset).length} glyphs
                </p>
                <p
                  className={cn(
                    "text-body-mini-regular opacity-75",
                    isLightHero ? "text-text-black" : "text-text-white"
                  )}
                >
                  Dynamic ASCII ramp
                </p>
              </div>
            </aside>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-body-mini-regular">
            <span
              className={cn(
                "tabular-nums opacity-75",
                isLightHero ? "text-text-black" : "text-text-white"
              )}
            >
              Motion{" "}
              {config.reducedMotion
                ? "reduced"
                : `${config.animationSpeed.toFixed(1)}x linear`}
            </span>
            <span
              className={cn(
                "tabular-nums opacity-75",
                isLightHero ? "text-text-black" : "text-text-white"
              )}
            >
              Blur {Math.round(config.imageBlur * 100)}% · Bloom{" "}
              {Math.round(config.bloomIntensity * 100)}%
            </span>
          </div>
        </ASCIIShaderBackground>
      </section>

      <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6 sm:py-12">
        <section id="shader-controls" aria-labelledby="controls-heading">
          <Card className="shadow-none border border-border-gray">
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <CardTitle id="controls-heading">
                  Live shader parameters
                </CardTitle>
                <CardDescription>
                  Adjust uniforms in real time without recreating the WebGL
                  context.
                </CardDescription>
              </div>
              <Button
                mode="secondary"
                size="small"
                onClick={handleReset}
                className="shrink-0"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Reset
              </Button>
            </CardHeader>
            <CardContent className="space-y-6 pt-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="flex flex-col gap-1.5">
                  <span className="text-body-mini-medium text-text-secondary">
                    Source texture
                  </span>
                  <Dropdown>
                    <Dropdown.Trigger
                      buttonWithChevron
                      fullSizeAndButtonWithChevronToTheRight
                      mode="secondary"
                      size="regular"
                    >
                      {activeImagePreset.label}
                    </Dropdown.Trigger>
                    <Dropdown.Content align="start">
                      <Dropdown.RadioGroup
                        value={config.imagePresetId}
                        onValueChange={(value) => {
                          setConfig((prev) => ({
                            ...prev,
                            imagePresetId: value,
                            customImageUrl: "",
                          }))
                        }}
                      >
                        {IMAGE_PRESETS.map((preset) => (
                          <Dropdown.RadioItem key={preset.id} value={preset.id}>
                            {preset.label}
                          </Dropdown.RadioItem>
                        ))}
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-body-mini-medium text-text-secondary">
                    Color palette
                  </span>
                  <Dropdown>
                    <Dropdown.Trigger
                      buttonWithChevron
                      fullSizeAndButtonWithChevronToTheRight
                      mode="secondary"
                      size="regular"
                    >
                      {activePalettePreset.label}
                    </Dropdown.Trigger>
                    <Dropdown.Content align="start">
                      <Dropdown.RadioGroup
                        value={config.palettePresetId}
                        onValueChange={handlePaletteSelect}
                      >
                        {PALETTE_PRESETS.map((preset) => (
                          <Dropdown.RadioItem key={preset.id} value={preset.id}>
                            {preset.label}
                          </Dropdown.RadioItem>
                        ))}
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-body-mini-medium text-text-secondary">
                    Character ramp
                  </span>
                  <Dropdown>
                    <Dropdown.Trigger
                      buttonWithChevron
                      fullSizeAndButtonWithChevronToTheRight
                      mode="secondary"
                      size="regular"
                    >
                      {activeCharsetPreset.label}
                    </Dropdown.Trigger>
                    <Dropdown.Content align="start">
                      <Dropdown.RadioGroup
                        value={config.charsetPresetId}
                        onValueChange={(value) =>
                          updateConfig("charsetPresetId", value)
                        }
                      >
                        {CHARSET_PRESETS.map((preset) => (
                          <Dropdown.RadioItem key={preset.id} value={preset.id}>
                            {preset.label}
                          </Dropdown.RadioItem>
                        ))}
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-body-mini-medium text-text-secondary">
                    Appearance
                  </span>
                  <Dropdown>
                    <Dropdown.Trigger
                      buttonWithChevron
                      fullSizeAndButtonWithChevronToTheRight
                      mode="secondary"
                      size="regular"
                    >
                      {config.appearance === "dark"
                        ? "Dark"
                        : config.appearance === "light"
                          ? "Light"
                          : "Auto"}
                    </Dropdown.Trigger>
                    <Dropdown.Content align="start">
                      <Dropdown.RadioGroup
                        value={config.appearance}
                        onValueChange={(value) =>
                          updateConfig(
                            "appearance",
                            value as ASCIIShaderAppearance
                          )
                        }
                      >
                        <Dropdown.RadioItem value="dark">
                          Dark
                        </Dropdown.RadioItem>
                        <Dropdown.RadioItem value="light">
                          Light
                        </Dropdown.RadioItem>
                        <Dropdown.RadioItem value="auto">
                          Auto
                        </Dropdown.RadioItem>
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown>
                </div>
              </div>

              <div className="max-w-xl">
                <Input
                  label="Custom image URL"
                  placeholder="https://example.com/portrait.jpg (CORS enabled)"
                  value={config.customImageUrl}
                  onChange={(event) =>
                    updateConfig("customImageUrl", event.target.value)
                  }
                />
              </div>

              <Separator />

              <div className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
                <SliderRow
                  id="ctrl-char-size"
                  label="Character size"
                  value={config.characterSize}
                  min={8}
                  max={24}
                  step={1}
                  format={(v) => `${v}px`}
                  onChange={(v) => updateConfig("characterSize", v)}
                />
                <SliderRow
                  id="ctrl-ascii-intensity"
                  label="ASCII intensity"
                  value={config.asciiIntensity}
                  min={0}
                  max={1}
                  step={0.02}
                  format={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => updateConfig("asciiIntensity", v)}
                />
                <SliderRow
                  id="ctrl-image-blur"
                  label="Image blur"
                  value={config.imageBlur}
                  min={0}
                  max={1}
                  step={0.02}
                  format={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => updateConfig("imageBlur", v)}
                />
                <SliderRow
                  id="ctrl-animation-speed"
                  label="Animation speed"
                  value={config.animationSpeed}
                  min={0}
                  max={2.5}
                  step={0.05}
                  format={(v) => `${v.toFixed(2)}x`}
                  onChange={(v) => updateConfig("animationSpeed", v)}
                />
                <SliderRow
                  id="ctrl-bloom"
                  label="Bloom intensity"
                  value={config.bloomIntensity}
                  min={0}
                  max={1}
                  step={0.02}
                  format={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => updateConfig("bloomIntensity", v)}
                />
                <SliderRow
                  id="ctrl-distortion"
                  label="Distortion strength"
                  value={config.distortionStrength}
                  min={0}
                  max={1}
                  step={0.02}
                  format={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => updateConfig("distortionStrength", v)}
                />
                <SliderRow
                  id="ctrl-parallax"
                  label="Parallax strength"
                  value={config.parallaxStrength}
                  min={0}
                  max={1}
                  step={0.02}
                  format={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => updateConfig("parallaxStrength", v)}
                />
                <SliderRow
                  id="ctrl-noise"
                  label="Film grain"
                  value={config.noiseIntensity}
                  min={0}
                  max={0.25}
                  step={0.01}
                  format={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => updateConfig("noiseIntensity", v)}
                />
              </div>

              <Separator />

              <div className="flex flex-wrap items-center gap-6">
                <Switch
                  title="Architectural grid"
                  checked={config.showGrid}
                  onCheckedChange={(checked) =>
                    updateConfig("showGrid", checked)
                  }
                />
                <Switch
                  title="Force reduced motion"
                  checked={config.reducedMotion}
                  onCheckedChange={(checked) =>
                    updateConfig("reducedMotion", checked)
                  }
                />
              </div>
            </CardContent>
          </Card>
        </section>

        <section id="shader-usage" aria-labelledby="usage-heading">
          <Card className="shadow-none border border-border-gray">
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <CardTitle id="usage-heading">
                  Next.js App Router usage
                </CardTitle>
                <CardDescription>
                  Generated from the active workbench settings.
                </CardDescription>
              </div>
              <Button
                mode="secondary"
                size="small"
                onClick={handleCopySnippet}
                className="shrink-0"
              >
                {copied ? (
                  <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} className="size-3.5" aria-hidden="true" />
                ) : (
                  <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} className="size-3.5" aria-hidden="true" />
                )}
                {copied ? "Copied" : "Copy snippet"}
              </Button>
            </CardHeader>
            <CardContent className="pt-4">
              <pre className="overflow-x-auto rounded-lg border border-border-gray bg-bg-secondary p-4 font-mono text-body-mini-regular text-text-primary">
                <code>{snippet}</code>
              </pre>
            </CardContent>
          </Card>
        </section>
      </div>
    </main>
  )
}
