"use client"

import * as React from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Button } from "@workspace/ui/components/ui/button"

import { SettingsGroup, SettingsRow } from "@/components/dashboard/settings-group"
import { cn } from "@/lib/utils"

type FixtureKey = "demo" | "worst" | "one" | "empty"
type WidthKey = "320" | "375" | "768" | "full"
type ZoomKey = "100" | "200"

interface HeaderFixture {
  pageTitle: string
  saveStatusText: string
  saveVisible: boolean
  isKhmer?: boolean
  sections: Array<{
    id: string
    title?: string
    actionLabel?: string
    rows: Array<{ label: string; controlLabel: string }>
    footer?: string
  }>
}

const FIXTURES: Record<FixtureKey, HeaderFixture> = {
  demo: {
    pageTitle: "Store",
    saveStatusText: "Saved",
    saveVisible: true,
    sections: [
      {
        id: "primary",
        rows: [
          { label: "Store name", controlLabel: "Roast & Co. Coffee" },
          { label: "Primary currency", controlLabel: "USD ($)" },
        ],
      },
      {
        id: "payments",
        title: "Manual bank QR accounts",
        actionLabel: "Add bank QR",
        rows: [{ label: "ABA Bank (USD)", controlLabel: "Default" }],
      },
    ],
  },
  worst: {
    pageTitle:
      "Paramètres de confidentialité et de sécurité — Benachrichtigungseinstellungen",
    saveStatusText: "Changes failed to save",
    saveVisible: true,
    isKhmer: true,
    sections: [
      {
        id: "wrap-title-action",
        title:
          "ប្រព័ន្ធការពារសុវត្ថិភាព និងការផ្ទៀងផ្ទាត់អត្តសញ្ញាណបន្ថែមសម្រាប់ Aleksandar Wiśniewski-Kowalczyk",
        actionLabel: "Connect Facebook Page & webhook",
        rows: [
          {
            label: "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
            controlLabel: "Connected",
          },
        ],
      },
      {
        id: "unbreakable-token",
        title: "StorefrontWebhookEndpointVerificationAndSigningConfiguration",
        actionLabel: "Rotate",
        rows: [{ label: "Endpoint", controlLabel: "Configured" }],
      },
      {
        id: "escaped",
        title: "<script>alert(1)</script> &amp; **Security preferences**",
        rows: [{ label: "XSS literal check", controlLabel: "Safe" }],
      },
    ],
  },
  one: {
    pageTitle: "X",
    saveStatusText: "Saved",
    saveVisible: true,
    sections: [
      {
        id: "short",
        title: "J",
        actionLabel: "Go",
        rows: [{ label: "A", controlLabel: "1" }],
      },
    ],
  },
  empty: {
    pageTitle: "   ",
    saveStatusText: "Saving...",
    saveVisible: true,
    sections: [
      {
        id: "blank-title",
        title: "   ",
        actionLabel: "Add",
        rows: [{ label: "Empty whitespace title test", controlLabel: "Idle" }],
      },
    ],
  },
}

const WIDTH_CLASS: Record<WidthKey, string> = {
  "320": "w-80 max-w-full",
  "375": "w-96 max-w-full",
  "768": "w-3xl max-w-full",
  full: "w-full max-w-5xl",
}

export function SettingsHeadersHarness() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const dataKey = (searchParams.get("data") as FixtureKey) in FIXTURES
    ? (searchParams.get("data") as FixtureKey)
    : "demo"
  const widthKey = (searchParams.get("width") as WidthKey) in WIDTH_CLASS
    ? (searchParams.get("width") as WidthKey)
    : "375"
  const zoomKey: ZoomKey = searchParams.get("zoom") === "200" ? "200" : "100"

  const fixture = FIXTURES[dataKey]

  const updateQuery = (patch: Partial<{ data: FixtureKey; width: WidthKey; zoom: ZoomKey }>) => {
    const next = new URLSearchParams(searchParams.toString())
    next.set("data", patch.data ?? dataKey)
    next.set("width", patch.width ?? widthKey)
    next.set("zoom", patch.zoom ?? zoomKey)
    router.replace(`${pathname}?${next.toString()}`, { scroll: false })
  }

  return (
    <div className="min-h-screen bg-bg-base pb-24">
      <div
        className={cn(
          "mx-auto border-x border-border-gray bg-bg-base",
          WIDTH_CLASS[widthKey]
        )}
        style={zoomKey === "200" ? { zoom: 2 } : undefined}
      >
        {/* Mirrors production SettingsShell <main> + <header> structure with fixture data */}
        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-6 sm:px-8 md:pt-8 md:pb-10">
          <header className="flex items-baseline justify-between gap-4">
            <h1
              className={cn(
                "min-w-0 flex-1 wrap-anywhere text-title-small-medium text-text-primary",
                fixture.isKhmer && "leading-relaxed"
              )}
            >
              {fixture.pageTitle}
            </h1>
            <span
              role="status"
              aria-live="polite"
              className={cn(
                "hidden min-w-28 shrink-0 whitespace-nowrap text-right text-body-mini-medium text-text-secondary md:inline",
                fixture.saveVisible ? "opacity-100" : "opacity-0"
              )}
            >
              {fixture.saveStatusText}
            </span>
          </header>

          <div className="flex flex-col gap-8">
            {fixture.sections.map((section) => (
              <SettingsGroup
                key={section.id}
                title={section.title}
                footer={section.footer}
                action={
                  section.actionLabel ? (
                    <Button type="button" mode="secondary" size="small">
                      {section.actionLabel}
                    </Button>
                  ) : undefined
                }
              >
                {section.rows.map((row, idx) => (
                  <SettingsRow
                    key={idx}
                    title={row.label}
                    action={
                      <span className="text-body-small-regular text-text-secondary">
                        {row.controlLabel}
                      </span>
                    }
                  />
                ))}
              </SettingsGroup>
            ))}
          </div>
        </main>
      </div>

      {/* Dev-only /break-ui toggle bar */}
      <div className="fixed inset-x-0 bottom-4 z-50 flex justify-center px-3">
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border-gray bg-bg-primary px-2.5 py-1.5">
          <div className="flex items-center gap-1 rounded-md bg-bg-secondary p-0.5">
            {(
              [
                ["demo", "Demo data"],
                ["worst", "Worst case"],
                ["one", "1 char"],
                ["empty", "Empty"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => updateQuery({ data: key })}
                className={cn(
                  "rounded-sm px-2 py-1 text-body-mini-medium transition-none",
                  dataKey === key
                    ? "bg-bg-primary text-text-primary ring-1 ring-border-gray"
                    : "text-text-secondary hover:text-text-primary"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-md bg-bg-secondary p-0.5">
            {(["320", "375", "768", "full"] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => updateQuery({ width: w })}
                className={cn(
                  "rounded-sm px-2 py-1 text-body-mini-medium transition-none tabular-nums",
                  widthKey === w
                    ? "bg-bg-primary text-text-primary ring-1 ring-border-gray"
                    : "text-text-secondary hover:text-text-primary"
                )}
              >
                {w === "full" ? "Full" : `${w}px`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => updateQuery({ zoom: zoomKey === "200" ? "100" : "200" })}
            className={cn(
              "rounded-sm px-2 py-1 text-body-mini-medium transition-none tabular-nums",
              zoomKey === "200"
                ? "bg-bg-primary text-text-primary ring-1 ring-border-gray"
                : "bg-bg-secondary text-text-secondary hover:text-text-primary"
            )}
          >
            Zoom {zoomKey}%
          </button>
        </div>
      </div>
    </div>
  )
}
