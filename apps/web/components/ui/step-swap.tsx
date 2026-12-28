"use client"

import * as React from "react"

import { cx } from "@workspace/ui/utils/cx"

export type StepSwapDirection = -1 | 0 | 1
export type StepSwapVariant = "step" | "view"

export interface StepSwapProps {
  /** Stable unique identifier for the current step or view. */
  activeKey: string
  /** 1 = forward (enter from right, exit left), -1 = back, 0 = vertical crossfade. */
  direction?: StepSwapDirection
  /** "step" uses horizontal directional motion; "view" uses a subtle vertical crossfade. */
  variant?: StepSwapVariant
  /** Animate on initial mount. Keep false when a parent container already animates. */
  animateInitial?: boolean
  className?: string
  children: React.ReactNode
}

interface StepSwapState {
  lastKey: string
  swapped: boolean
  lockedDirection: StepSwapDirection
}

function resolveVariant(
  variant: StepSwapVariant | undefined,
  direction: StepSwapDirection
): StepSwapVariant {
  if (variant) return variant
  return direction !== 0 ? "step" : "view"
}

function enterClassName(
  variant: StepSwapVariant,
  direction: StepSwapDirection
): string {
  if (variant === "step" && direction !== 0) {
    return direction > 0 ? "step-enter-forward" : "step-enter-backward"
  }
  return "view-enter"
}

function exitClassName(
  variant: StepSwapVariant,
  direction: StepSwapDirection
): string {
  if (variant === "step" && direction !== 0) {
    return direction > 0 ? "step-exit-forward" : "step-exit-backward"
  }
  return "view-exit"
}

/**
 * Coordinates simultaneous exit and enter transitions when swapping views or
 * multi-step flows inside a single container. Takes exiting snapshots out of
 * layout immediately (`position: absolute`) so siblings and interactive targets
 * never wait or shift, and replaces any in-flight exit on rapid clicks.
 */
export class StepSwap extends React.Component<StepSwapProps, StepSwapState> {
  private ghostHostRef = React.createRef<HTMLDivElement>()
  private activeRef = React.createRef<HTMLDivElement>()
  private cleanupTimer: number | null = null

  constructor(props: StepSwapProps) {
    super(props)
    this.state = {
      lastKey: props.activeKey,
      swapped: false,
      lockedDirection: props.direction ?? 0,
    }
  }

  static getDerivedStateFromProps(
    nextProps: StepSwapProps,
    prevState: StepSwapState
  ): StepSwapState | null {
    if (nextProps.activeKey !== prevState.lastKey) {
      return {
        lastKey: nextProps.activeKey,
        swapped: true,
        lockedDirection: nextProps.direction ?? 0,
      }
    }
    return null
  }

  override getSnapshotBeforeUpdate(
    prevProps: StepSwapProps
  ): HTMLElement | null {
    if (prevProps.activeKey === this.props.activeKey) return null
    const el = this.activeRef.current
    if (!el || typeof document === "undefined") return null

    const clone = el.cloneNode(true) as HTMLElement
    const srcCanvases = el.querySelectorAll("canvas")
    const dstCanvases = clone.querySelectorAll("canvas")
    srcCanvases.forEach((src, index) => {
      const dst = dstCanvases[index]
      if (!dst) return
      const ctx = dst.getContext("2d")
      if (ctx) {
        try {
          ctx.drawImage(src, 0, 0)
        } catch {
          // Ignore tainted or zero-size canvases during snapshot.
        }
      }
    })

    clone.removeAttribute("id")
    clone.querySelectorAll("[id]").forEach((node) => {
      node.removeAttribute("id")
    })
    clone.setAttribute("inert", "")
    clone.setAttribute("aria-hidden", "true")

    const direction = this.props.direction ?? 0
    const variant = resolveVariant(this.props.variant, direction)
    clone.className = cx(
      "pointer-events-none absolute inset-x-0 top-0 select-none",
      exitClassName(variant, direction)
    )
    return clone
  }

  override componentDidUpdate(
    _prevProps: StepSwapProps,
    _prevState: StepSwapState,
    snapshot: HTMLElement | null
  ): void {
    if (!snapshot || !this.ghostHostRef.current) return
    if (this.cleanupTimer !== null) {
      window.clearTimeout(this.cleanupTimer)
      this.cleanupTimer = null
    }
    this.ghostHostRef.current.replaceChildren(snapshot)

    const direction = this.props.direction ?? 0
    const variant = resolveVariant(this.props.variant, direction)
    const cleanupMs = variant === "step" ? 180 : 160
    this.cleanupTimer = window.setTimeout(() => {
      this.ghostHostRef.current?.replaceChildren()
      this.cleanupTimer = null
    }, cleanupMs)
  }

  override componentWillUnmount(): void {
    if (this.cleanupTimer !== null) {
      window.clearTimeout(this.cleanupTimer)
      this.cleanupTimer = null
    }
  }

  override render(): React.ReactNode {
    const shouldAnimate =
      this.state.swapped || Boolean(this.props.animateInitial)
    const activeDirection = this.state.swapped
      ? this.state.lockedDirection
      : (this.props.direction ?? 0)
    const variant = resolveVariant(this.props.variant, activeDirection)
    const enterClass = shouldAnimate
      ? enterClassName(variant, activeDirection)
      : undefined

    return (
      <div className={cx("relative -mx-2 overflow-x-clip px-2", this.props.className)}>
        <div
          ref={this.ghostHostRef}
          aria-hidden="true"
          className="pointer-events-none relative select-none"
        />
        <div
          key={this.props.activeKey}
          ref={this.activeRef}
          className={enterClass}
        >
          {this.props.children}
        </div>
      </div>
    )
  }
}
