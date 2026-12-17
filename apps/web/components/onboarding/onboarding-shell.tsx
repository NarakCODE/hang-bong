"use client"

import * as React from "react"
import { ArrowLeftIcon } from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import { cn } from "@/lib/utils"

export interface OnboardingShellProps {
  mainLabel?: string
  layout?: "wide" | "split"
  stepNumber: number
  totalSteps?: number
  backHref?: string
  backLabel?: string
  footerLeft?: React.ReactNode
  footerRight?: React.ReactNode
  children: React.ReactNode
}

export function OnboardingShell({
  mainLabel = "Onboarding",
  layout = "split",
  stepNumber,
  totalSteps = 5,
  backHref,
  backLabel = "Back to dashboard",
  footerLeft,
  footerRight,
  children,
}: OnboardingShellProps) {
  const safeStep = Math.max(1, Math.min(totalSteps, stepNumber))

  return (
    <div className="relative flex min-h-dvh flex-col bg-bg-base text-text-primary">
      {backHref ? (
        <div className="absolute top-4 right-4 z-20 sm:top-6 sm:right-6">
          <Button
            mode="ghost"
            href={backHref}
            iconStart={<ArrowLeftIcon aria-hidden="true" className="size-4" />}
          >
            {backLabel}
          </Button>
        </div>
      ) : null}

      <main
        aria-label={mainLabel}
        className="flex w-full flex-1 flex-col justify-center px-5 pt-10 pb-8 sm:px-8 md:py-14"
      >
        <div
          className={cn(
            "mx-auto w-full",
            layout === "wide" ? "max-w-5xl" : "max-w-4xl"
          )}
        >
          {children}
        </div>
      </main>

      <footer className="sticky bottom-0 z-10 shrink-0 bg-bg-base px-5 pt-3 pb-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-8">
        <div className="mx-auto grid w-full max-w-5xl grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div className="flex min-w-0 items-center justify-start">
            {footerLeft ?? null}
          </div>

          <div
            role="progressbar"
            aria-label="Onboarding steps"
            aria-valuemin={1}
            aria-valuemax={totalSteps}
            aria-valuenow={safeStep}
            className="flex items-center gap-2"
          >
            {Array.from({ length: totalSteps }, (_, idx) => {
              const stepIdx = idx + 1
              const isActive = stepIdx === safeStep
              const isDone = stepIdx < safeStep
              return (
                <span
                  key={stepIdx}
                  aria-hidden="true"
                  className={cn(
                    "h-1 w-8 rounded-full transition-colors duration-150 ease-out sm:w-12 motion-reduce:transition-none",
                    isActive
                      ? "bg-text-primary"
                      : isDone
                        ? "bg-text-tertiary"
                        : "bg-border-gray"
                  )}
                />
              )
            })}
          </div>

          <div className="flex min-w-0 items-center justify-end">
            {footerRight ?? null}
          </div>
        </div>
      </footer>
    </div>
  )
}
