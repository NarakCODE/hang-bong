"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"

import { Button } from "@workspace/ui/components/ui/button"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { useTheme } from "@/components/theme-provider"

import { VariantInbox } from "./variant-inbox"
import { VariantPlaybook } from "./variant-playbook"
import { VariantRulebook } from "./variant-rulebook"

const VARIANTS = [
  { id: "rulebook", label: "Rulebook", Component: VariantRulebook },
  { id: "inbox", label: "Inbox-First", Component: VariantInbox },
  { id: "playbook", label: "Playbook", Component: VariantPlaybook },
] as const

export function PrototypeHarness() {
  const searchParams = useSearchParams()
  const { resolvedTheme, setTheme } = useTheme()

  const [activeIndex, setActiveIndex] = React.useState<number>(() => {
    const requested = Number.parseInt(searchParams.get("v") ?? "", 10)
    return requested >= 1 && requested <= VARIANTS.length ? requested - 1 : 0
  })
  const [replayCount, setReplayCount] = React.useState(0)

  const selectVariant = React.useCallback((index: number) => {
    if (index < 0 || index >= VARIANTS.length) return
    setActiveIndex(index)
    const url = new URL(window.location.href)
    url.searchParams.set("v", String(index + 1))
    window.history.replaceState(null, "", url.toString())
  }, [])

  const triggerReplay = React.useCallback(() => {
    setReplayCount((prev) => prev + 1)
  }, [])

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (
        target &&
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
    <div className="min-h-screen bg-bg-base pb-24 text-text-primary">
      <div className="border-b border-border-gray bg-bg-primary">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-2.5 md:px-6">
          <div className="flex items-center gap-2 text-body-small-medium text-text-secondary">
            <span className="text-text-primary">HangBong</span>
            <span>/</span>
            <span>Roast &amp; Co. Phnom Penh</span>
          </div>
          <Button
            mode="ghost"
            size="small"
            onClick={() =>
              setTheme(resolvedTheme === "dark" ? "light" : "dark")
            }
          >
            {resolvedTheme === "dark" ? "Light preview" : "Dark preview"}
          </Button>
        </div>
      </div>

      <main key={`${activeIndex}-${replayCount}`}>
        <ActiveVariant />
      </main>

      <nav
        aria-label="Prototype variants"
        className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-border-gray bg-bg-primary px-4"
      >
        <Tabs.Root
          value={String(activeIndex)}
          onValueChange={(next) => selectVariant(Number(next))}
        >
          <Tabs.List className="border-b border-fill-quaternary">
            {VARIANTS.map((variant, index) => (
              <Tabs.Trigger
                key={variant.id}
                value={String(index)}
                className="h-10"
              >
                {variant.label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        </Tabs.Root>
        <Button
          type="button"
          mode="ghost"
          size="micro"
          aria-label="Replay animation (R)"
          onClick={triggerReplay}
        >
          ↻
        </Button>
      </nav>
    </div>
  )
}
