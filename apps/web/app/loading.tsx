"use client"

import type * as React from "react"
import { useLocale } from "next-intl"

import { HangBongMark } from "@/components/brand/hangbong-logo"

/**
 * App-start and route-load screen. The short fade-in delay keeps fast loads
 * from flashing the logo.
 */
export default function RootLoading() {
  const isKm = useLocale() === "km"

  return (
    <div
      role="status"
      className="flex min-h-svh w-full items-center justify-center bg-background-full p-6"
    >
      <div
        className="page-fade-in flex flex-col items-center gap-4 select-none"
        style={{ "--delay": "150ms" } as React.CSSProperties}
      >
        <HangBongMark className="size-12" />
        <span className="text-body-medium text-text-secondary">
          {isKm ? "កំពុងផ្ទុក…" : "Loading…"}
        </span>
      </div>
    </div>
  )
}
