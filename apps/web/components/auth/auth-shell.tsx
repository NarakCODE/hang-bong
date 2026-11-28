"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowRight } from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import {
  DemoBookingDialog,
  LoginTestimonialsPane,
  SpecialistAvatarStack,
} from "@/components/auth/login-social-proof"
import { HangBongLogo } from "@/components/brand/hangbong-logo"

export interface AuthShellProps {
  mainLabel: string
  logoHref?: string
  demoEmail?: string
  children: React.ReactNode
}

export function AuthShell({
  mainLabel,
  logoHref,
  demoEmail = "",
  children,
}: AuthShellProps) {
  const [demoOpen, setDemoOpen] = React.useState(false)

  return (
    <div className="dark min-h-screen bg-bg-base text-text-primary lg:grid lg:grid-cols-2">
      {/* Left Pane: Action & Conversion */}
      <main
        aria-label={mainLabel}
        className="flex min-h-screen flex-col justify-between border-border-gray px-6 pt-8 pb-8 sm:px-12 lg:border-r lg:px-16 lg:py-12"
      >
        <div className="mx-auto flex w-full max-w-md items-center">
          {logoHref ? (
            <Link
              href={logoHref}
              aria-label="Back to sign in"
              className="inline-flex items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <HangBongLogo className="h-5 w-auto text-text-primary" />
            </Link>
          ) : (
            <HangBongLogo className="h-5 w-auto text-text-primary" />
          )}
        </div>

        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-12">
          <div className="foundation-row-enter">{children}</div>
        </div>

        {/* Bottom-left low-friction "Want a demo?" card */}
        <div className="mx-auto w-full max-w-md">
          <div className="flex flex-col justify-between gap-4 rounded-lg border border-border-gray bg-bg-primary p-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <SpecialistAvatarStack ringClass="ring-bg-primary" size={28} />
              <div className="min-w-0">
                <p className="text-body-small-medium text-text-primary">
                  Want a demo?
                </p>
                <p className="text-body-mini-regular text-text-secondary">
                  Walk through multi-store controls with an engineer.
                </p>
              </div>
            </div>
            <Button
              mode="secondary"
              size="small"
              iconEnd={<ArrowRight className="size-3.5" aria-hidden="true" />}
              onClick={() => setDemoOpen(true)}
              className="shrink-0"
            >
              Schedule
            </Button>
          </div>
        </div>
      </main>

      {/* Right Pane: Social Proof & Micro-Dot Texture */}
      <LoginTestimonialsPane />

      <DemoBookingDialog
        open={demoOpen}
        onOpenChange={setDemoOpen}
        initialEmail={demoEmail}
      />
    </div>
  )
}
