"use client"

import * as React from "react"
import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Button } from "@workspace/ui/components/ui/button"
import { Dialog } from "@workspace/ui/components/ui/dialog"
import { Input } from "@workspace/ui/components/ui/input"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { getUserAvatarUrl } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon, ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";

export type CompanyId = "ramp" | "vercel" | "plaid"

export interface TestimonialItem {
  id: CompanyId
  companyName: string
  quote: string
  author: string
  role: string
  initials: string
}

export const TESTIMONIALS: readonly TestimonialItem[] = [
  {
    id: "ramp",
    companyName: "Ramp",
    quote:
      "We consolidated regional merchant settlement and multi-store role controls into HangBong in a single afternoon. Finance closes books without chasing spreadsheet exports.",
    author: "Elena Rostova",
    role: "Head of Financial Operations, Ramp",
    initials: "ER",
  },
  {
    id: "vercel",
    companyName: "Vercel",
    quote:
      "Every store manager gets scoped permissions from day one, and audit trails stay readable when auditors ask who approved a payout or catalog price update.",
    author: "Marcus Chen",
    role: "Director of Workplace Systems, Vercel",
    initials: "MC",
  },
  {
    id: "plaid",
    companyName: "Plaid",
    quote:
      "Onboarding forty partner locations used to take two weeks of manual credential handoffs. With workspace routing and role controls, stores go live in minutes.",
    author: "Priya Nair",
    role: "VP of Platform Partnerships, Plaid",
    initials: "PN",
  },
] as const

interface SalesSpecialist {
  name: string
  initials: string
  surfaceClass: string
}

const DEMO_SPECIALISTS: readonly SalesSpecialist[] = [
  {
    name: "Dara Sok",
    initials: "DS",
    surfaceClass: "bg-bg-secondary",
  },
  {
    name: "Maya Lin",
    initials: "ML",
    surfaceClass: "bg-bg-tertiary",
  },
  {
    name: "Tomasz Kowal",
    initials: "TK",
    surfaceClass: "bg-control-selected",
  },
] as const

function CompanyWordmark({
  company,
  className,
}: {
  company: CompanyId
  className?: string
}) {
  if (company === "vercel") {
    return (
      <svg
        viewBox="0 0 116 24"
        fill="currentColor"
        role="img"
        aria-label="Vercel"
        className={cn("h-4 w-auto shrink-0", className)}
      >
        <path d="M12 3L22.5 21H1.5L12 3Z" />
        <text
          x="29"
          y="18.5"
          fill="currentColor"
          fontFamily="var(--font-sans)"
          fontSize="16"
          fontWeight="500"
          letterSpacing="-0.03em"
        >
          Vercel
        </text>
      </svg>
    )
  }

  if (company === "ramp") {
    return (
      <svg
        viewBox="0 0 92 24"
        fill="currentColor"
        role="img"
        aria-label="Ramp"
        className={cn("h-4 w-auto shrink-0", className)}
      >
        <text
          x="0"
          y="18"
          fill="currentColor"
          fontFamily="var(--font-sans)"
          fontSize="17"
          fontWeight="500"
          letterSpacing="-0.04em"
        >
          ramp
        </text>
        <path
          d="M46 17.5C53.5 17.5 58 13 61.5 6.5L64.2 8C60.2 15.2 55 19.8 46 19.8V17.5Z"
          fill="currentColor"
        />
      </svg>
    )
  }

  return (
    <svg
      viewBox="0 0 96 24"
      fill="currentColor"
      role="img"
      aria-label="Plaid"
      className={cn("h-4 w-auto shrink-0", className)}
    >
      <g stroke="currentColor" strokeWidth="1.6" fill="none">
        <rect x="2.5" y="4.5" width="6.5" height="6.5" rx="1" />
        <rect x="11" y="4.5" width="6.5" height="6.5" rx="1" />
        <rect x="2.5" y="13" width="6.5" height="6.5" rx="1" />
        <rect x="11" y="13" width="6.5" height="6.5" rx="1" />
      </g>
      <text
        x="24"
        y="17.5"
        fill="currentColor"
        fontFamily="var(--font-sans)"
        fontSize="15.5"
        fontWeight="500"
        letterSpacing="-0.02em"
      >
        Plaid
      </text>
    </svg>
  )
}

function MicroDotPattern({ id }: { id: string }) {
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full select-none"
    >
      <defs>
        <pattern
          id={id}
          width="18"
          height="18"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="1.5" cy="1.5" r="1" className="fill-border-gray" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  )
}

export function SpecialistAvatarStack({
  ringClass = "ring-bg-primary",
  size = 28,
}: {
  ringClass?: string
  size?: number
}) {
  return (
    <div className="flex items-center -space-x-2" aria-hidden="true">
      {DEMO_SPECIALISTS.map((person) => (
        <Avatar
          key={person.name}
          src={getUserAvatarUrl(person.name)}
          size={size}
          fallbackText={person.name}
          imageAlt={person.name}
          className={cn("rounded-full ring-2", ringClass)}
          fallback={
            <span
              className={cn(
                "flex size-full items-center justify-center text-body-micro-medium text-text-primary",
                person.surfaceClass
              )}
            >
              {person.initials}
            </span>
          }
        />
      ))}
    </div>
  )
}

function AuthorAvatar({
  name,
  initials,
  size = 32,
}: {
  name: string
  initials: string
  size?: number
}) {
  return (
    <Avatar
      src={getUserAvatarUrl(name)}
      size={size}
      fallbackText={name}
      imageAlt={name}
      className="rounded-full ring-1 ring-border-gray"
      fallback={
        <span className="flex size-full items-center justify-center bg-bg-tertiary text-body-mini-medium text-text-primary">
          {initials}
        </span>
      }
    />
  )
}

export function LoginTestimonialsPane() {
  const patternId = React.useId().replace(/:/g, "")
  const [activeSlide, setActiveSlide] = React.useState(0)

  const prevSlide = () => {
    setActiveSlide(
      (prev) => (prev - 1 + TESTIMONIALS.length) % TESTIMONIALS.length
    )
  }

  const nextSlide = () => {
    setActiveSlide((prev) => (prev + 1) % TESTIMONIALS.length)
  }

  const orderedSlides = React.useMemo(() => {
    const prevIdx =
      (activeSlide - 1 + TESTIMONIALS.length) % TESTIMONIALS.length
    const nextIdx = (activeSlide + 1) % TESTIMONIALS.length
    return [
      { item: TESTIMONIALS[prevIdx]!, position: "prev" as const, idx: prevIdx },
      {
        item: TESTIMONIALS[activeSlide]!,
        position: "active" as const,
        idx: activeSlide,
      },
      { item: TESTIMONIALS[nextIdx]!, position: "next" as const, idx: nextIdx },
    ]
  }, [activeSlide])

  return (
    <aside
      aria-label="Customer stories"
      className="relative flex min-h-96 flex-col justify-between overflow-hidden border-t border-border-gray bg-bg-primary py-10 lg:min-h-screen lg:border-t-0 lg:py-12"
    >
      <MicroDotPattern id={`dot-login-${patternId}`} />

      <div className="relative z-10 flex items-center justify-between px-6 sm:px-12 lg:px-14">
        <span className="text-body-mini-regular text-text-secondary">
          Trusted by finance and operations teams
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            mode="secondary"
            secondarySurface="page"
            size="icon-sm"
            aria-label="Previous testimonial"
            onClick={prevSlide}
            iconStart={<HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} className="size-3.5" />}
          />
          <Button
            mode="secondary"
            secondarySurface="page"
            size="icon-sm"
            aria-label="Next testimonial"
            onClick={nextSlide}
            iconStart={<HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-3.5" />}
          />
        </div>
      </div>

      <div className="relative z-10 my-10 flex items-center justify-center overflow-hidden py-2 lg:my-0">
        <div className="flex items-stretch gap-5 px-6">
          {orderedSlides.map(({ item, position, idx }) => {
            const isActive = position === "active"
            return (
              <article
                key={item.id}
                onClick={() => {
                  if (!isActive) setActiveSlide(idx)
                }}
                className={cn(
                  "flex w-80 shrink-0 flex-col justify-between rounded-lg border border-border-gray bg-bg-base p-6 transition-opacity duration-200 ease-out motion-reduce:transition-none sm:w-96 sm:p-7",
                  isActive
                    ? "opacity-100"
                    : "cursor-pointer opacity-35 hover:opacity-65"
                )}
              >
                <blockquote className="text-body-regular-spaced text-text-primary">
                  &ldquo;{item.quote}&rdquo;
                </blockquote>

                <div className="mt-8 flex items-end justify-between gap-4 border-t border-border-gray pt-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <AuthorAvatar
                      name={item.author}
                      initials={item.initials}
                      size={32}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-body-small-medium text-text-primary">
                        {item.author}
                      </p>
                      <p className="truncate text-body-mini-regular text-text-secondary">
                        {item.role}
                      </p>
                    </div>
                  </div>

                  <CompanyWordmark
                    company={item.id}
                    className="text-text-secondary"
                  />
                </div>
              </article>
            )
          })}
        </div>
      </div>

      <div className="relative z-10 flex items-center px-6 sm:px-12 lg:px-14">
        <Tabs.Root
          value={String(activeSlide)}
          onValueChange={(next) => setActiveSlide(Number(next))}
        >
          <Tabs.List
            aria-label="Select customer story"
            className="flex-wrap border-b border-fill-quaternary"
          >
            {TESTIMONIALS.map((item, idx) => (
              <Tabs.Trigger
                key={item.id}
                value={String(idx)}
                className="h-9"
              >
                {item.companyName}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        </Tabs.Root>
      </div>
    </aside>
  )
}

export function DemoBookingDialog({
  open,
  onOpenChange,
  initialEmail,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialEmail?: string
}) {
  const [customEmail, setCustomEmail] = React.useState<string | null>(null)
  const [company, setCompany] = React.useState("")
  const [submitted, setSubmitted] = React.useState(false)
  const resetTimerRef = React.useRef<number | null>(null)

  const workEmail = customEmail ?? initialEmail ?? ""

  React.useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current)
      }
    }
  }, [])

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!workEmail.trim()) return
    setSubmitted(true)
  }

  const handleResetAndClose = (nextOpen: boolean) => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current)
      resetTimerRef.current = null
    }
    onOpenChange(nextOpen)
    if (!nextOpen) {
      resetTimerRef.current = window.setTimeout(() => {
        resetTimerRef.current = null
        setSubmitted(false)
      }, 180)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleResetAndClose}>
      <Dialog.Content
        variant="structured"
        size="lg"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
        className="dark border border-border-gray bg-bg-primary text-text-primary"
      >
        <Dialog.Header divider className="flex-row items-start justify-between">
          <div className="flex flex-col gap-1">
            <Dialog.Title className="text-title-mini-medium text-text-primary">
              Book a product walkthrough
            </Dialog.Title>
            <Dialog.Description className="text-body-small-regular text-text-secondary">
              Twenty minutes with an enterprise engineer tailored to your store
              footprint.
            </Dialog.Description>
          </div>
          <Dialog.CloseButton />
        </Dialog.Header>

        {submitted ? (
          <Dialog.Body className="flex flex-col gap-3">
            <div className="flex items-center gap-2 text-body-small-medium text-green-emphasis">
              <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} className="size-4 shrink-0" aria-hidden="true" />
              <span>Walkthrough request received</span>
            </div>
            <p className="text-body-small-regular text-text-secondary">
              Dara Sok sent calendar times to{" "}
              <span className="text-text-primary">{workEmail}</span>.
            </p>
          </Dialog.Body>
        ) : (
          <form id="demo-request-form" onSubmit={handleSubmit}>
            <Dialog.Body className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <SpecialistAvatarStack ringClass="ring-bg-primary" size={28} />
                <span className="text-body-mini-regular text-text-secondary">
                  Typical reply under two hours during Phnom Penh &amp;
                  Singapore business hours
                </span>
              </div>
              <Input
                label="Work email"
                type="email"
                size="large"
                required
                autoFocus
                placeholder="you@company.com"
                value={workEmail}
                onChange={(event) => setCustomEmail(event.target.value)}
              />
              <Input
                label="Company or store group"
                size="large"
                placeholder="Roast & Co. Retail"
                value={company}
                onChange={(event) => setCompany(event.target.value)}
              />
            </Dialog.Body>
          </form>
        )}

        <Dialog.Footer divider>
          {submitted ? (
            <Button
              mode="secondary"
              size="large"
              onClick={() => handleResetAndClose(false)}
            >
              Done
            </Button>
          ) : (
            <>
              <Button
                mode="ghost"
                size="large"
                type="button"
                onClick={() => handleResetAndClose(false)}
              >
                Cancel
              </Button>
              <Button
                mode="primary"
                size="large"
                type="submit"
                form="demo-request-form"
              >
                Request times
              </Button>
            </>
          )}
        </Dialog.Footer>
      </Dialog.Content>
    </Dialog>
  )
}
