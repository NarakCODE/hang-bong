"use client"

import * as React from "react"
import Link from "next/link"
import { BUSINESS_TYPES, type BusinessType } from "@hangbong/contracts"
import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { ModeToggle } from "@/components/mode-toggle"

export interface AuthAsideProps {
  logoHref?: string
}

export const AUTH_ASIDE_BANNERS_BY_BUSINESS_TYPE: Record<BusinessType, string> =
  {
    clothing_fashion: "/editorial/auth-aside-boutique.jpg",
    electronics_gadgets: "/editorial/auth-aside-electronics.jpg",
    accessories_jewelry: "/editorial/auth-aside-jewelry.jpg",
    food_beverage: "/editorial/auth-aside-cafe.jpg",
    beauty_skincare: "/editorial/auth-aside-beauty.jpg",
    digital_goods: "/editorial/auth-aside-digital.jpg",
    services_bookings: "/editorial/auth-aside-services.jpg",
    general_retail: "/editorial/auth-aside-atelier.jpg",
  }

export const AUTH_ASIDE_BANNERS: readonly string[] = BUSINESS_TYPES.map(
  (type) => AUTH_ASIDE_BANNERS_BY_BUSINESS_TYPE[type]
)

const AUTH_ASIDE_BANNER_STORAGE_KEY = "hb_auth_aside_banner_idx"

export function pickRandomAuthAsideBannerIndex(
  previousIndex: number | null,
  random: () => number = Math.random
): number {
  const total = AUTH_ASIDE_BANNERS.length
  if (total <= 1) return 0
  const hasPrevious =
    previousIndex !== null &&
    Number.isInteger(previousIndex) &&
    previousIndex >= 0 &&
    previousIndex < total
  if (!hasPrevious) {
    return Math.floor(random() * total) % total
  }
  const offset = 1 + (Math.floor(random() * (total - 1)) % (total - 1))
  return (previousIndex + offset) % total
}

export const AUTH_HIGHLIGHTS = [
  {
    title: "One stock count",
    description: "Shared by your Mini App, store bot and counter",
  },
  {
    title: "Unified chat inbox",
    description: "Build orders directly inside Telegram and Messenger",
  },
  {
    title: "Multi-branch control",
    description: "Role-based access and reports across every store",
  },
] as const

/** Light-and-dark adaptive aside panel for authentication screens. */
export function AuthAside({ logoHref = "/" }: AuthAsideProps) {
  const [overlayBanner, setOverlayBanner] = React.useState<string | null>(null)
  const [overlayReady, setOverlayReady] = React.useState(false)

  React.useEffect(() => {
    let previousIndex: number | null = null
    try {
      const stored = window.sessionStorage.getItem(
        AUTH_ASIDE_BANNER_STORAGE_KEY
      )
      if (stored !== null) {
        const parsed = Number.parseInt(stored, 10)
        if (Number.isInteger(parsed)) previousIndex = parsed
      }
    } catch {
      // Ignore storage restrictions in private browsing modes.
    }

    const nextIndex = pickRandomAuthAsideBannerIndex(previousIndex)
    try {
      window.sessionStorage.setItem(
        AUTH_ASIDE_BANNER_STORAGE_KEY,
        String(nextIndex)
      )
    } catch {
      // Ignore storage restrictions in private browsing modes.
    }

    if (nextIndex === 0) return

    const nextSrc = AUTH_ASIDE_BANNERS[nextIndex]
    if (!nextSrc) return

    let active = true
    const preloader = new window.Image()
    preloader.onload = () => {
      if (!active) return
      setOverlayBanner(nextSrc)
      window.requestAnimationFrame(() => {
        if (active) setOverlayReady(true)
      })
    }
    preloader.src = nextSrc
    return () => {
      active = false
    }
  }, [])

  return (
    <aside
      aria-label="Workspace overview"
      className="relative hidden min-h-dvh flex-col overflow-hidden bg-background-full text-text-primary lg:col-span-7 lg:flex xl:col-span-8"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-cover bg-center select-none"
        style={{ backgroundImage: `url('${AUTH_ASIDE_BANNERS[0]}')` }}
      />
      {overlayBanner ? (
        <div
          aria-hidden="true"
          className={
            overlayReady
              ? "pointer-events-none absolute inset-0 bg-cover bg-center opacity-100 transition-opacity duration-200 ease-out select-none motion-reduce:transition-none"
              : "pointer-events-none absolute inset-0 bg-cover bg-center opacity-0 transition-opacity duration-200 ease-out select-none motion-reduce:transition-none"
          }
          style={{ backgroundImage: `url('${overlayBanner}')` }}
        />
      ) : null}
      <div
        aria-hidden="true"
        className="auth-aside-bottom-fade-mask pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-background-full/80 backdrop-blur-sm dark:bg-background-full/70"
      />
      <div className="relative z-10 flex flex-1 flex-col justify-between gap-8 p-10 xl:p-12">
        <div className="flex items-center justify-between gap-4">
          <Link
            href={logoHref}
            aria-label="HangBong home"
            className="inline-flex items-center rounded-sm focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
          >
            <HangBongLogo
              variant="cobalt"
              className="h-5 w-auto text-text-white"
            />
          </Link>
          <ModeToggle />
        </div>

        <div className="mt-auto flex flex-col gap-6">
          <div className="flex max-w-md flex-col gap-3 transition-opacity duration-200 ease-out motion-reduce:transition-none starting:opacity-0">
            <h2 className="text-display-4-medium text-balance text-text-primary">
              Every order, payment and store in one place.
            </h2>
            <p className="max-w-prose text-headline-regular text-pretty text-text-primary opacity-80">
              Orders, chat messaging, inventory and customer history for your
              storefront and branches, in one workspace.
            </p>
          </div>

          <div className="grid w-full grid-cols-3 gap-6 border-t border-separator-border pt-5">
            {AUTH_HIGHLIGHTS.map((highlight) => (
              <div key={highlight.title} className="flex flex-col gap-1">
                <span className="text-body-2-medium text-text-primary">
                  {highlight.title}
                </span>
                <span className="text-caption-1-medium text-text-primary opacity-75">
                  {highlight.description}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </aside>
  )
}
