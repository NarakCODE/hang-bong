"use client"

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
      className="boardui flex min-h-svh w-full items-center justify-center bg-background-full p-6"
    >
      <div className="flex animate-in flex-col items-center gap-4 delay-150 duration-200 ease-out fade-in-0 fill-mode-backwards select-none motion-reduce:animate-none">
        <HangBongMark className="size-12" />
        <span className="animate-pulse text-body-medium text-text-secondary motion-reduce:animate-none">
          {isKm ? "កំពុងផ្ទុក…" : "Loading…"}
        </span>
      </div>
    </div>
  )
}
