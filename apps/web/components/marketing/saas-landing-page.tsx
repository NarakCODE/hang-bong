"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowRight } from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"

import "@/components/marketing/designs-here.css"
import "@/components/marketing/editorial-motion.css"
import { DemoBookingDialog } from "@/components/auth/login-social-proof"
import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { CambodiaCoverage } from "@/components/marketing/cambodia-coverage"
import { FeatureGrid } from "@/components/marketing/feature-grid"
import { FooterGlow } from "@/components/marketing/footer-glow"
import { Hero31 } from "@/components/marketing/hero-31"
import { Pricing } from "@/components/marketing/pricing"
import { ThemeSwitcher } from "@/components/theme-switcher"
import { cn } from "@/lib/utils"

const NAV_LINKS = [
  { href: "#features", label: "Features" },
  { href: "#pricing", label: "Pricing" },
  { href: "#footer", label: "Contact" },
] as const

export function SaasLandingPage({
  signedIn,
  dashboardHref,
  editorialFontClass,
}: {
  signedIn: boolean
  dashboardHref: string
  editorialFontClass: string
}) {
  const [scrolled, setScrolled] = React.useState(false)
  const [demoDialogOpen, setDemoDialogOpen] = React.useState(false)

  React.useEffect(() => {
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches
    let rafId = 0

    const targets = prefersReduced
      ? []
      : Array.from(
          document.querySelectorAll<HTMLElement>("[data-parallax='true']")
        ).map((el) => ({
          el,
          depth: Number(el.dataset.parallaxDepth ?? "22"),
        }))

    const updateScroll = () => {
      rafId = 0
      setScrolled(window.scrollY > 24)

      if (targets.length === 0) return
      const viewportHeight = window.innerHeight
      const viewportHalf = viewportHeight / 2
      const updates: { el: HTMLElement; shift: number }[] = []

      for (const { el, depth } of targets) {
        const rect = el.getBoundingClientRect()
        if (rect.bottom < -120 || rect.top > viewportHeight + 120) continue
        const centerOffset =
          (rect.top + rect.height / 2 - viewportHalf) / viewportHeight
        const shift = Math.max(-depth, Math.min(depth, centerOffset * depth))
        updates.push({ el, shift })
      }

      for (const { el, shift } of updates) {
        el.style.setProperty("--py", `${shift.toFixed(1)}px`)
      }
    }

    const onScroll = () => {
      if (rafId !== 0) return
      rafId = window.requestAnimationFrame(updateScroll)
    }

    updateScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    window.addEventListener("resize", onScroll, { passive: true })
    return () => {
      window.removeEventListener("scroll", onScroll)
      window.removeEventListener("resize", onScroll)
      if (rafId !== 0) window.cancelAnimationFrame(rafId)
    }
  }, [])

  return (
    <div
      className={cn(
        "relative min-h-screen overflow-x-clip bg-bg-base text-text-primary",
        editorialFontClass
      )}
    >
      <div
        aria-hidden="true"
        className="editorial-surface-noise pointer-events-none fixed inset-0 z-30"
      />
      {/* Fixed Single-Line Header Using System Surface Tokens */}
      <header
        className={cn(
          "fixed top-0 right-0 left-0 z-40 transition-[background-color,border-color,color] duration-150 ease-out motion-reduce:transition-none",
          scrolled
            ? "border-b border-border-gray bg-bg-header text-text-primary backdrop-blur-md"
            : "dark border-b border-transparent bg-bg-transparent text-text-primary"
        )}
      >
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <Link
            href="/"
            aria-label="HangBong home"
            className="flex shrink-0 items-center outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <HangBongLogo className="h-5 w-auto text-brand-cobalt dark:text-text-primary" />
          </Link>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-7 md:flex"
          >
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="text-body-small-medium text-text-secondary transition-colors duration-150 ease-out hover:text-text-primary motion-reduce:transition-none"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <ThemeSwitcher variant="toggle" />
            {signedIn ? (
              <Button
                mode="primary"
                size="small"
                href={dashboardHref}
                iconEnd={<ArrowRight className="size-3.5" aria-hidden="true" />}
              >
                Open dashboard
              </Button>
            ) : (
              <>
                <Link
                  href="/login"
                  className="hidden px-2 text-body-small-medium text-text-secondary transition-colors duration-150 ease-out hover:text-text-primary motion-reduce:transition-none sm:inline-flex"
                >
                  Sign in
                </Link>
                <Button
                  mode="primary"
                  size="small"
                  href="/signup?next=/onboarding"
                  iconEnd={<ArrowRight className="size-3.5" aria-hidden="true" />}
                >
                  Get started
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="dh-scope">
        <Hero31 signedIn={signedIn} dashboardHref={dashboardHref} />
        <FeatureGrid />
        <CambodiaCoverage />
        <Pricing onBookDemo={() => setDemoDialogOpen(true)} />
        <FooterGlow onBookDemo={() => setDemoDialogOpen(true)} />
      </main>

      <DemoBookingDialog
        open={demoDialogOpen}
        onOpenChange={setDemoDialogOpen}
      />
    </div>
  )
}
