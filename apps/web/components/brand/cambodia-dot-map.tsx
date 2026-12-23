"use client"

import * as React from "react"

import { cx } from "@workspace/ui/utils/cx"
import {
  CAMBODIA_BACKDROP_MAP,
  CAMBODIA_SHOWCASE_MAP,
  type CambodiaCityId,
  type CambodiaMapProjection,
} from "@/components/brand/cambodia-dot-map-data"

export interface CityPinMeta {
  readonly label: string
  readonly coords: string
  readonly align: "left" | "right" | "top-right"
  /** Controls quadratic Bezier bow direction from Phnom Penh so corridors never overlap. */
  readonly routeCurve?: 1 | -1
}

const CITY_PIN_META: Record<CambodiaCityId, CityPinMeta> = {
  "phnom-penh": {
    label: "Phnom Penh",
    coords: "11.56°N · 104.92°E",
    align: "right",
  },
  "siem-reap": {
    label: "Siem Reap",
    coords: "13.36°N · 103.86°E",
    align: "top-right",
    routeCurve: 1,
  },
  battambang: {
    label: "Battambang",
    coords: "13.10°N · 103.20°E",
    align: "left",
    routeCurve: -1,
  },
  kampot: {
    label: "Kampot",
    coords: "10.61°N · 104.18°E",
    align: "right",
    routeCurve: -1,
  },
  sihanoukville: {
    label: "Sihanoukville",
    coords: "10.62°N · 103.52°E",
    align: "left",
    routeCurve: 1,
  },
}

const PIN_LABEL_POSITION: Record<CityPinMeta["align"], string> = {
  right: "left-full top-1/2 ml-1.5 -translate-y-1/2",
  left: "right-full top-1/2 mr-1.5 -translate-y-1/2",
  "top-right": "bottom-full left-full mb-1 ml-1",
}

const ORDERED_CITIES: readonly CambodiaCityId[] = [
  "siem-reap",
  "battambang",
  "phnom-penh",
  "sihanoukville",
  "kampot",
]

const SPOKE_CITIES: readonly Exclude<CambodiaCityId, "phnom-penh">[] = [
  "siem-reap",
  "battambang",
  "kampot",
  "sihanoukville",
]

export interface CambodiaDotMapProps {
  /** 'backdrop' renders a calm portrait matrix for aside panels; 'showcase' renders the landscape map. */
  variant?: "showcase" | "backdrop"
  /** Controlled active Cambodian city highlighted with radial dot emphasis and halo beacon. Pass `null` to clear. */
  activeCityId?: CambodiaCityId | null
  /** Initial active city when used uncontrolled. Defaults to "phnom-penh". */
  defaultCityId?: CambodiaCityId | null
  /** Optional click/keyboard callback for interactive city focus markers. */
  onSelectCity?: (cityId: CambodiaCityId) => void
  /** Enable accessible HTML pin buttons over the map canvas (showcase mode). */
  interactive?: boolean
  /** Render subtle curved corridors connecting Phnom Penh to regional hubs (defaults to true in showcase). */
  showRoutes?: boolean
  /** Render quiet active/hovered city coordinate telemetry (defaults to true in interactive showcase). */
  showCoordinates?: boolean
  /** Render subtle radar pulse ring on the active city (respects prefers-reduced-motion). */
  showPulse?: boolean
  /** Accessible aria-label when rendered interactively. */
  ariaLabel?: string
  className?: string
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function getRadialWeight(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  radius: number
): number {
  const dist = Math.hypot(ax - bx, ay - by)
  if (dist >= radius) return 0
  return smoothstep(radius, 0, dist)
}

function buildCurvedPath(
  from: { readonly x: number; readonly y: number },
  to: { readonly x: number; readonly y: number },
  direction: 1 | -1
): string {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const len = Math.hypot(dx, dy) || 1
  const mx = (from.x + to.x) / 2
  const my = (from.y + to.y) / 2
  const lift = Math.min(len * 0.22, 28) * direction
  const cx = mx + (-dy / len) * lift
  const cy = my + (dx / len) * lift

  return `M ${from.x} ${from.y} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${to.x} ${to.y}`
}

/**
 * Memoized static layer for longitude meridians and regional neighbor dots
 * so hovering or selecting a city never reconciles ~900 static SVG nodes.
 */
const StaticRegionLayer = React.memo(function StaticRegionLayer({
  projection,
  isBackdrop,
}: {
  projection: CambodiaMapProjection
  isBackdrop: boolean
}) {
  const neighborDots = React.useMemo(() => {
    const { cellSize, neighbors } = projection
    const half = cellSize / 2
    const pitchScale = cellSize / 10
    const baseRadius = (isBackdrop ? 0.85 : 0.95) * pitchScale
    const boostRadius = 0.42 * pitchScale
    const opacityScale = isBackdrop ? 0.3 : 0.5

    return neighbors.map(([col, row, fadePct]) => {
      const t = fadePct / 100
      return {
        key: `n-${col}-${row}`,
        cx: col * cellSize + half,
        cy: row * cellSize + half,
        r: Number((baseRadius + boostRadius * t).toFixed(2)),
        opacity: Number((t * opacityScale).toFixed(2)),
      }
    })
  }, [projection, isBackdrop])

  return (
    <>
      {/* Subtle vertical longitude meridians */}
      <g>
        {projection.meridians.map((meridian) => (
          <line
            key={meridian.lon}
            x1={meridian.x}
            x2={meridian.x}
            y1={0}
            y2={projection.height}
            strokeWidth={1}
            strokeDasharray="2 4"
            className={cx(
              "stroke-border-button-default",
              isBackdrop ? "opacity-55" : "opacity-80"
            )}
          />
        ))}
      </g>

      {/* Regional Mainland Southeast Asia neighbor context dots */}
      <g>
        {neighborDots.map((dot) => (
          <circle
            key={dot.key}
            cx={dot.cx}
            cy={dot.cy}
            r={dot.r}
            fillOpacity={dot.opacity}
            className={
              isBackdrop
                ? "fill-neutral-200 dark:fill-neutral-800"
                : "fill-neutral-400 dark:fill-neutral-600"
            }
          />
        ))}
      </g>
    </>
  )
})

function MapCanvasSvg({
  projection,
  isBackdrop,
  interactive,
  activeCityId,
  hoveredCityId,
  showRoutes,
  showPulse,
  instantTransition,
  svgClassName,
}: {
  projection: CambodiaMapProjection
  isBackdrop: boolean
  interactive: boolean
  activeCityId: CambodiaCityId | null
  hoveredCityId: CambodiaCityId | null
  showRoutes: boolean
  showPulse: boolean
  instantTransition: boolean
  svgClassName?: string
}) {
  const { width, height, cellSize, cities, cambodia } = projection
  const activePoint = activeCityId ? cities[activeCityId] : null
  const previewCityId =
    hoveredCityId && hoveredCityId !== activeCityId ? hoveredCityId : null
  const previewPoint = previewCityId ? cities[previewCityId] : null

  const pitchScale = cellSize / 10
  const activeRadius = isBackdrop ? 54 : 50
  const previewRadius = 36

  const cambodiaDots = React.useMemo(() => {
    const half = cellSize / 2
    const hubCoords = ORDERED_CITIES.map((cityId) => cities[cityId])

    return cambodia.map(([col, row, fadePct]) => {
      const cx = col * cellSize + half
      const cy = row * cellSize + half
      const nearAnyHub = hubCoords.some(
        (hub) => Math.hypot(cx - hub.x, cy - hub.y) <= 15
      )
      const isSparkleNode = (col * 7 + row * 13) % 19 === 0

      return {
        key: `k-${col}-${row}`,
        cx,
        cy,
        fade: fadePct / 100,
        isAmbientPulse: nearAnyHub || isSparkleNode,
        phaseMs: -((col * 7 + row * 13) % 4) * 600,
      }
    })
  }, [cambodia, cellSize, cities])

  const routePaths = React.useMemo(() => {
    const hub = cities["phnom-penh"]
    return SPOKE_CITIES.map((cityId) => ({
      cityId,
      d: buildCurvedPath(
        hub,
        cities[cityId],
        CITY_PIN_META[cityId].routeCurve ?? 1
      ),
    }))
  }, [cities])

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio={isBackdrop ? "xMaxYMin slice" : "xMidYMid meet"}
      fill="none"
      aria-hidden="true"
      className={cx(
        "[--map-accent:color-mix(in_srgb,var(--color-accent-500)_92%,black)]",
        svgClassName
      )}
    >
      <StaticRegionLayer projection={projection} isBackdrop={isBackdrop} />

      {/* Quiet active-city coordinate crosshair gliding cleanly on GPU transforms */}
      {activePoint && !isBackdrop ? (
        <g className="pointer-events-none">
          <line
            x1={0}
            x2={0}
            y1={0}
            y2={height}
            strokeWidth={1}
            strokeDasharray="2 4"
            style={{
              transform: `translate3d(${activePoint.x}px, 0, 0)`,
            }}
            className={cx(
              "stroke-(--map-accent)/25 motion-reduce:transition-none",
              instantTransition
                ? "transition-none"
                : "transition-transform duration-250 ease-in-out"
            )}
          />
          <line
            x1={0}
            x2={width}
            y1={0}
            y2={0}
            strokeWidth={1}
            strokeDasharray="2 4"
            style={{
              transform: `translate3d(0, ${activePoint.y}px, 0)`,
            }}
            className={cx(
              "stroke-(--map-accent)/25 motion-reduce:transition-none",
              instantTransition
                ? "transition-none"
                : "transition-transform duration-250 ease-in-out"
            )}
          />
        </g>
      ) : null}

      {/* Highlighted Cambodia landmass with Tonle Sap Lake carved cleanly out */}
      <g>
        {cambodiaDots.map((dot) => {
          const activeWeight = activePoint
            ? getRadialWeight(
                dot.cx,
                dot.cy,
                activePoint.x,
                activePoint.y,
                activeRadius
              )
            : 0

          const previewWeight = previewPoint
            ? getRadialWeight(
                dot.cx,
                dot.cy,
                previewPoint.x,
                previewPoint.y,
                previewRadius
              )
            : 0

          const inActiveCore = activeWeight >= 0.42
          const inActiveHalo = !inActiveCore && activeWeight > 0.04
          const inPreviewHalo = !inActiveCore && previewWeight > 0.2

          const baseRadius = Number(
            ((isBackdrop ? 1.8 : 2.12) * pitchScale).toFixed(2)
          )
          const scaleFactor = Number(
            (
              1 +
              (isBackdrop
                ? activeWeight * 0.26
                : Math.max(activeWeight * 0.28, previewWeight * 0.16))
            ).toFixed(2)
          )
          const shouldPulse = showPulse && (inActiveCore || dot.isAmbientPulse)

          const baseOpacity = isBackdrop ? 0.56 : 0.86
          const opacityBoost = isBackdrop
            ? activeWeight * 0.28
            : Math.max(activeWeight * 0.14, previewWeight * 0.1)
          const opacity = Number(
            (
              Math.min(1, baseOpacity + opacityBoost) *
              (isBackdrop ? dot.fade : 1)
            ).toFixed(2)
          )

          return (
            <circle
              key={dot.key}
              cx={dot.cx}
              cy={dot.cy}
              r={baseRadius}
              fillOpacity={opacity}
              style={{
                transformBox: "fill-box",
                transform:
                  scaleFactor > 1 ? `scale(${scaleFactor})` : undefined,
                animationDelay: shouldPulse ? `${dot.phaseMs}ms` : undefined,
              }}
              className={cx(
                "origin-center motion-reduce:transition-none",
                instantTransition
                  ? "transition-none"
                  : "transition-[transform,fill,fill-opacity] duration-200 ease-out",
                shouldPulse && "cambodia-dot-pulse",
                isBackdrop
                  ? inActiveCore
                    ? "fill-(--map-accent)"
                    : "fill-text-tertiary"
                  : inActiveCore
                    ? "fill-(--map-accent)"
                    : inActiveHalo || inPreviewHalo
                      ? "fill-text-primary"
                      : "fill-text-secondary"
              )}
            />
          )
        })}
      </g>

      {/* Curved hub corridors radiating from Phnom Penh */}
      {showRoutes ? (
        <g>
          {routePaths.map(({ cityId, d }) => {
            const isHubSelected = activeCityId === "phnom-penh"
            const isRouteActive = activeCityId === cityId
            const isRouteHovered = previewCityId === cityId

            return (
              <path
                key={cityId}
                d={d}
                strokeWidth={isRouteActive ? 1.4 : 1}
                strokeLinecap="round"
                strokeDasharray={isRouteActive ? undefined : "2 3"}
                className={cx(
                  "transition-[stroke,opacity,stroke-width] duration-200 ease-out motion-reduce:transition-none",
                  isRouteActive
                    ? "stroke-(--map-accent) opacity-75"
                    : isHubSelected
                      ? "stroke-(--map-accent) opacity-40"
                      : isRouteHovered
                        ? "stroke-text-primary opacity-45"
                        : "stroke-border-button-default opacity-60"
                )}
              />
            )
          })}
        </g>
      ) : null}

      {/* Soft hover preview halo ring */}
      {previewPoint && !isBackdrop ? (
        <circle
          cx={previewPoint.x}
          cy={previewPoint.y}
          r={10}
          strokeWidth={1}
          style={{ transformBox: "fill-box" }}
          className="origin-center fill-background-full/50 stroke-border-button-default opacity-80 transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none starting:scale-90 starting:opacity-0"
        />
      ) : null}

      {/* Active city coordinate beacon & radar ring gliding between hubs via translate3d */}
      {activePoint ? (
        <g
          style={{
            transform: `translate3d(${activePoint.x}px, ${activePoint.y}px, 0)`,
          }}
          className={cx(
            "pointer-events-none motion-reduce:transition-none",
            instantTransition
              ? "transition-none"
              : "transition-transform duration-250 ease-in-out"
          )}
        >
          {showPulse && !isBackdrop ? (
            <circle
              cx={0}
              cy={0}
              r={11}
              strokeWidth={1}
              style={{ transformBox: "fill-box" }}
              className="origin-center animate-ping stroke-(--map-accent) opacity-35 [animation-duration:2.6s] motion-reduce:hidden"
            />
          ) : null}

          <circle
            cx={0}
            cy={0}
            r={isBackdrop ? 10 : 12}
            strokeWidth={1}
            style={{ transformBox: "fill-box" }}
            className={cx(
              "origin-center fill-(--map-accent)/15 stroke-(--map-accent) transition-opacity duration-200 ease-out motion-reduce:transition-none",
              isBackdrop ? "opacity-65" : "opacity-85"
            )}
          />

          {/* Render crisp static SVG anchor when HTML buttons aren't mounted */}
          {!interactive || isBackdrop ? (
            <circle
              cx={0}
              cy={0}
              r={isBackdrop ? 3 : 3.5}
              className="fill-(--map-accent) opacity-90"
            />
          ) : null}
        </g>
      ) : null}

      {/* Quiet secondary hub markers when HTML buttons are not mounted (e.g. backdrop) */}
      {!interactive ? (
        <g>
          {ORDERED_CITIES.map((cityId, idx) => {
            if (cityId === activeCityId) return null
            const pt = cities[cityId]
            return (
              <circle
                key={`static-pin-${cityId}`}
                cx={pt.x}
                cy={pt.y}
                r={isBackdrop ? 2.1 : 2.5}
                style={{
                  transformBox: "fill-box",
                  animationDelay: showPulse ? `${-idx * 450}ms` : undefined,
                }}
                className={cx(
                  "origin-center fill-text-secondary stroke-background-full",
                  showPulse && "cambodia-dot-pulse",
                  isBackdrop && "opacity-70"
                )}
                strokeWidth={1}
              />
            )
          })}
        </g>
      ) : null}
    </svg>
  )
}

/**
 * Monochrome halftone dot-matrix map focused on Cambodia within Mainland Southeast Asia,
 * preserving Tonle Sap lake geometry, regional edge attenuation, and interactive hub focus.
 */
export function CambodiaDotMap({
  variant = "showcase",
  activeCityId,
  defaultCityId = "phnom-penh",
  onSelectCity,
  interactive = false,
  showRoutes,
  showCoordinates,
  showPulse = true,
  ariaLabel = "Interactive map of Cambodia commerce hubs",
  className,
}: CambodiaDotMapProps) {
  const isBackdrop = variant === "backdrop"
  const projection = isBackdrop ? CAMBODIA_BACKDROP_MAP : CAMBODIA_SHOWCASE_MAP

  const isControlled = activeCityId !== undefined
  const [internalCityId, setInternalCityId] =
    React.useState<CambodiaCityId | null>(defaultCityId)
  const [hoveredCityId, setHoveredCityId] =
    React.useState<CambodiaCityId | null>(null)
  const [instantTransition, setInstantTransition] = React.useState(false)

  React.useEffect(() => {
    if (!instantTransition) return
    const frameId = window.requestAnimationFrame(() => {
      setInstantTransition(false)
    })
    return () => window.cancelAnimationFrame(frameId)
  }, [instantTransition])

  const pinRefs = React.useRef<
    Partial<Record<CambodiaCityId, HTMLButtonElement | null>>
  >({})

  const resolvedActiveCity = isControlled ? activeCityId : internalCityId
  const resolvedShowRoutes = showRoutes ?? !isBackdrop
  const resolvedShowCoordinates =
    showCoordinates ?? (interactive && !isBackdrop)
  const telemetryCityId = hoveredCityId ?? resolvedActiveCity

  const handleSelectCity = React.useCallback(
    (cityId: CambodiaCityId, source: "pointer" | "keyboard" = "pointer") => {
      setInstantTransition(source === "keyboard")
      if (!isControlled) {
        setInternalCityId(cityId)
      }
      onSelectCity?.(cityId)
    },
    [isControlled, onSelectCity]
  )

  const handlePinKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
      let nextIndex: number | null = null

      if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        nextIndex = (currentIndex + 1) % ORDERED_CITIES.length
      } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        nextIndex =
          (currentIndex - 1 + ORDERED_CITIES.length) % ORDERED_CITIES.length
      } else if (event.key === "Home") {
        nextIndex = 0
      } else if (event.key === "End") {
        nextIndex = ORDERED_CITIES.length - 1
      }

      if (nextIndex === null) return

      event.preventDefault()
      const nextCityId = ORDERED_CITIES[nextIndex]
      handleSelectCity(nextCityId, "keyboard")
      pinRefs.current[nextCityId]?.focus()
    },
    [handleSelectCity]
  )

  if (isBackdrop || !interactive) {
    return (
      <div
        aria-hidden={!interactive || undefined}
        className={cx(
          isBackdrop
            ? "pointer-events-none absolute inset-0 size-full select-none"
            : "relative w-full select-none",
          className
        )}
      >
        <MapCanvasSvg
          projection={projection}
          isBackdrop={isBackdrop}
          interactive={false}
          activeCityId={resolvedActiveCity}
          hoveredCityId={null}
          showRoutes={resolvedShowRoutes}
          showPulse={showPulse}
          instantTransition={instantTransition}
          svgClassName={isBackdrop ? "block size-full" : "block h-auto w-full"}
        />
      </div>
    )
  }

  return (
    <div
      role="region"
      aria-label={ariaLabel}
      className={cx("relative w-full select-none", className)}
    >
      <MapCanvasSvg
        projection={projection}
        isBackdrop={false}
        interactive
        activeCityId={resolvedActiveCity}
        hoveredCityId={hoveredCityId}
        showRoutes={resolvedShowRoutes}
        showPulse={showPulse}
        instantTransition={instantTransition}
        svgClassName="block h-auto w-full"
      />

      {/* Meridian footer tick labels anchored to projected longitude columns */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-2 hidden sm:block"
      >
        {projection.meridians.map((meridian) => (
          <span
            key={meridian.lon}
            style={{ left: `${(meridian.x / projection.width) * 100}%` }}
            className="absolute -translate-x-1/2 font-mono text-caption-1-regular text-text-tertiary tabular-nums"
          >
            {meridian.label}
          </span>
        ))}
      </div>

      {/* Interactive city nodes aligned over projected dot coordinates */}
      {ORDERED_CITIES.map((cityId, index) => {
        const point = projection.cities[cityId]
        const meta = CITY_PIN_META[cityId]
        const isActive = resolvedActiveCity === cityId
        const isHovered = hoveredCityId === cityId

        return (
          <button
            key={cityId}
            ref={(node) => {
              pinRefs.current[cityId] = node
            }}
            type="button"
            aria-pressed={isActive}
            aria-label={`Inspect ${meta.label} hub (${meta.coords})`}
            onClick={() => handleSelectCity(cityId, "pointer")}
            onMouseEnter={() => setHoveredCityId(cityId)}
            onMouseLeave={() =>
              setHoveredCityId((prev) => (prev === cityId ? null : prev))
            }
            onFocus={() => setHoveredCityId(cityId)}
            onBlur={() =>
              setHoveredCityId((prev) => (prev === cityId ? null : prev))
            }
            onKeyDown={(event) => handlePinKeyDown(event, index)}
            style={{
              left: `${(point.x / projection.width) * 100}%`,
              top: `${(point.y / projection.height) * 100}%`,
            }}
            className={cx(
              "group absolute flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none",
              isActive ? "z-20" : isHovered ? "z-15" : "z-10"
            )}
          >
            <span
              className={cx(
                "block rounded-full border transition-[background-color,border-color,transform] duration-150 ease-out motion-reduce:transition-none",
                isActive
                  ? "size-3 border-background-full bg-accent-500"
                  : "size-2 border-background-full bg-text-secondary group-hover:scale-125 group-hover:bg-text-primary group-focus-visible:scale-125 group-focus-visible:bg-text-primary"
              )}
            />

            <span
              className={cx(
                "pointer-events-none absolute rounded-md px-1.5 py-0.5 text-caption-1-medium whitespace-nowrap transition-[color,border-color,background-color] duration-150 ease-out motion-reduce:transition-none",
                PIN_LABEL_POSITION[meta.align],
                isActive
                  ? "z-20 border border-accent-500/40 bg-background-full text-accent-600"
                  : "hidden border border-border-button-default bg-background-full text-text-secondary group-hover:border-text-tertiary group-hover:text-text-primary group-focus-visible:text-text-primary sm:inline-flex"
              )}
            >
              {meta.label}
            </span>
          </button>
        )
      })}

      {/* Quiet coordinate telemetry badge pinned cleanly to outer frame */}
      {resolvedShowCoordinates && telemetryCityId ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-2 right-2 hidden items-center gap-1.5 rounded-md border border-border-button-default bg-background-full/90 px-2 py-1 font-mono text-caption-1-regular text-text-tertiary tabular-nums backdrop-blur-xs sm:inline-flex"
        >
          <span
            className={cx(
              "size-1.5 rounded-full transition-colors duration-150",
              hoveredCityId && hoveredCityId !== resolvedActiveCity
                ? "bg-text-secondary"
                : "bg-accent-500"
            )}
          />
          <span className="text-text-secondary">
            {CITY_PIN_META[telemetryCityId].label}
          </span>
          <span className="opacity-50">/</span>
          <span>{CITY_PIN_META[telemetryCityId].coords}</span>
        </div>
      ) : null}

      {/* Screen-reader live region for active hub changes */}
      <span className="sr-only" aria-live="polite">
        {resolvedActiveCity
          ? `${CITY_PIN_META[resolvedActiveCity].label} selected (${CITY_PIN_META[resolvedActiveCity].coords})`
          : "No city selected"}
      </span>
    </div>
  )
}
