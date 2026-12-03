"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"

import { Button } from "@workspace/ui/components/ui/button"
import { useTheme } from "@/components/theme-provider"

import "./picker.css"
import "./motion.css"
import { VariantCard } from "./variant-card"
import { VariantDock } from "./variant-dock"
import { VariantTicket } from "./variant-ticket"

const VARIANTS = [
  { id: "telegram", label: "Telegram", Component: VariantTicket },
  { id: "messenger", label: "Messenger", Component: VariantDock },
  { id: "instagram", label: "Instagram", Component: VariantCard },
] as const

export function PrototypeHarness() {
  const searchParams = useSearchParams()
  const { resolvedTheme, setTheme } = useTheme()
  const pickerRef = useRef<HTMLElement>(null)
  const highlightRef = useRef<HTMLSpanElement>(null)
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])
  const [ready, setReady] = useState(false)

  const [activeIndex, setActiveIndex] = useState<number>(() => {
    const requested = Number.parseInt(searchParams.get("v") ?? "", 10)
    return requested >= 1 && requested <= VARIANTS.length ? requested - 1 : 0
  })
  const [replayCount, setReplayCount] = useState(0)

  const moveHighlight = useCallback((index: number) => {
    const el = itemRefs.current[index]
    const highlight = highlightRef.current
    if (!el || !highlight) return
    highlight.style.width = `${el.offsetWidth}px`
    highlight.style.transform = `translateX(${el.offsetLeft}px)`
  }, [])

  const selectVariant = useCallback((index: number) => {
    if (index < 0 || index >= VARIANTS.length) return
    setActiveIndex(index)
    const url = new URL(window.location.href)
    url.searchParams.set("v", String(index + 1))
    window.history.replaceState(null, "", url.toString())
  }, [])

  const triggerReplay = useCallback(() => {
    setReplayCount((prev) => prev + 1)
  }, [])

  useLayoutEffect(() => {
    moveHighlight(activeIndex)
  }, [activeIndex, moveHighlight])

  useEffect(() => {
    const onResize = () => moveHighlight(activeIndex)
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [activeIndex, moveHighlight])

  useEffect(() => {
    const picker = pickerRef.current
    if (!picker) return
    let second = 0
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setReady(true))
    })
    return () => {
      cancelAnimationFrame(first)
      cancelAnimationFrame(second)
    }
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) ||
          target.isContentEditable)
      ) {
        return
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const num = Number.parseInt(event.key, 10)
      if (num >= 1 && num <= VARIANTS.length) {
        selectVariant(num - 1)
      } else if (event.key === "ArrowRight") {
        selectVariant((activeIndex + 1) % VARIANTS.length)
      } else if (event.key === "ArrowLeft") {
        selectVariant((activeIndex - 1 + VARIANTS.length) % VARIANTS.length)
      } else if (event.key === "r" || event.key === "R") {
        triggerReplay()
      }
    }

    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [activeIndex, selectVariant, triggerReplay])

  const ActiveVariant = VARIANTS[activeIndex]!.Component

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-bg-base pt-16 text-text-primary">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border-gray bg-bg-primary px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2 text-body-small-medium text-text-secondary">
          <span className="text-text-primary">HangBong</span>
          <span>/</span>
          <span className="truncate">Roast &amp; Co. Phnom Penh</span>
        </div>
        <Button
          mode="ghost"
          size="small"
          onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
        >
          {resolvedTheme === "dark" ? "Light preview" : "Dark preview"}
        </Button>
      </header>

      <main className="min-h-0 flex-1">
        <div key={`${activeIndex}-${replayCount}`} className="h-full min-h-0">
          <ActiveVariant />
        </div>
      </main>

      <nav
        ref={pickerRef}
        className="proto-picker"
        data-position="top"
        data-ready={ready ? "" : undefined}
        aria-label="Prototype variants"
      >
        <span
          ref={highlightRef}
          className="proto-picker-highlight"
          aria-hidden="true"
        />
        {VARIANTS.map((variant, index) => (
          <button
            key={variant.id}
            ref={(node) => {
              itemRefs.current[index] = node
            }}
            type="button"
            className="proto-picker-item"
            data-active={activeIndex === index ? "" : undefined}
            aria-current={activeIndex === index ? "true" : undefined}
            onClick={() => selectVariant(index)}
          >
            {variant.label}
          </button>
        ))}
        <span className="proto-picker-divider" aria-hidden="true" />
        <button
          type="button"
          className="proto-picker-item proto-picker-replay"
          aria-label="Replay animation (R)"
          onClick={triggerReplay}
        >
          ↻
        </button>
      </nav>
    </div>
  )
}
