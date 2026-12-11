"use client"

import * as React from "react"
import { getBusinessPreset } from "@hangbong/contracts"
import { Button } from "@workspace/ui/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { LinearProgress } from "@workspace/ui/components/ui/progress-bar"
import { KhqrCard } from "@/components/dashboard/khqr-card"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon } from "@hugeicons/core-free-icons";

const SETUP_STEP_COUNT = 3

/** Sidebar promo for the remaining store setup step. Hidden once setup is finished or dismissed. */
export function StoreSetupCard() {
  const { activeStore, currency, locale, dismissOnboarding } = useHangBong()
  const isKm = locale === "km"
  const [khqrPreviewOpen, setKhqrPreviewOpen] = React.useState(false)
  const preset = getBusinessPreset(activeStore.businessType)

  const steps = [
    {
      key: "basicsDone" as const,
      stepParam: "basics" as const,
      title: isKm ? "ព័ត៌មានមូលដ្ឋានហាង" : "Store basics",
      done: activeStore.onboarding.basicsDone,
    },
    {
      key: "botDone" as const,
      stepParam: "bot" as const,
      title: isKm ? "ភ្ជាប់បូត Telegram" : "Connect Telegram bot",
      done: activeStore.onboarding.botDone,
    },
    {
      key: "khqrDone" as const,
      stepParam: "connect" as const,
      title: isKm ? "ភ្ជាប់ការជូនដំណឹង Telegram និង KHQR" : "Link Telegram alerts & KHQR",
      done: activeStore.onboarding.khqrDone,
    },
  ]
  const completedStepCount = steps.filter((step) => step.done).length
  const nextStep = steps.find((step) => !step.done)
  const canPreviewKhqr =
    nextStep?.key === "khqrDone" &&
    activeStore.bakongAccountId.trim().length > 0 &&
    activeStore.paymentMode !== "static_qr"
  const showCard =
    !activeStore.onboarding.dismissed &&
    nextStep !== undefined &&
    completedStepCount < SETUP_STEP_COUNT

  if (!showCard || !nextStep) return null

  return (
    <>
      <section
        aria-label={isKm ? "បញ្ចប់ការរៀបចំហាង" : "Finish store setup"}
        className="rounded-xl border border-border-gray bg-bg-primary p-3 shadow-none group-data-[collapsible=icon]:hidden"
      >
        <div className="flex items-start gap-2">
          <h2 className="min-w-0 flex-1 text-body-small-medium text-text-primary">
            {isKm ? "បញ្ចប់ការរៀបចំហាង" : "Finish store setup"}
          </h2>
          <span className="shrink-0 text-body-mini-medium text-text-secondary tabular-nums">
            {completedStepCount}/{SETUP_STEP_COUNT}
          </span>
          <Button
            mode="ghost"
            size="icon-sm"
            className="-mt-1 -mr-1"
            aria-label={isKm ? "បិទបញ្ជីរៀបចំហាង" : "Dismiss setup checklist"}
            onClick={dismissOnboarding}
          >
            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" />
          </Button>
        </div>
        <LinearProgress
          className="mt-2.5"
          size="sm"
          value={(completedStepCount / SETUP_STEP_COUNT) * 100}
          label={isKm ? "វឌ្ឍនភាពរៀបចំហាង" : "Setup completion"}
        />
        <p className="mt-2 text-body-mini-regular text-text-secondary">
          {nextStep.title}
        </p>
        {!isKm && preset.recommendedFeatures[0] ? (
          <p className="mt-1 text-body-micro-regular text-text-tertiary">
            Recommended for {preset.label.toLowerCase()}:{" "}
            {preset.recommendedFeatures[0].toLowerCase()}
          </p>
        ) : null}
        <div className="mt-3">
          {canPreviewKhqr ? (
            <Button
              mode="secondary"
              onClick={() => setKhqrPreviewOpen(true)}
            >
              {isKm ? "សាកល្បង QR $1.00" : "Test $1.00 QR"}
            </Button>
          ) : (
            <Button
              mode="secondary"
              href={`/onboarding?store=${activeStore.id}&step=${nextStep.stepParam}`}
            >
              {isKm ? "បើកការរៀបចំ" : "Open setup"}
            </Button>
          )}
        </div>
      </section>

      <Dialog open={khqrPreviewOpen} onOpenChange={setKhqrPreviewOpen}>
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle>
                {isKm ? "កាត KHQR សាកល្បង $1.00" : "Sample $1.00 KHQR card"}
              </DialogTitle>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              {isKm
                ? "សាកល្បងស្កេនកាតនេះក្នុង ABA Mobile, ACLEDA, Wing ឬ Bakong ដើម្បីផ្ទៀងផ្ទាត់គណនី Bakong របស់អ្នកមុនដំណើរការ។"
                : "Test scanning this card in ABA Mobile, ACLEDA, Wing, or Bakong to confirm your Bakong ID before going live."}
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="flex justify-center">
            <KhqrCard
              merchantName={activeStore.name}
              bakongAccountId={activeStore.bakongAccountId}
              amountMinorUsd={100}
              currency={currency}
              compact
            />
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              onClick={() => setKhqrPreviewOpen(false)}
            >
              {isKm ? "បិទ" : "Close"}
            </Button>
            <Button
              type="button"
              mode="primary"
              onClick={() => setKhqrPreviewOpen(false)}
            >
              {isKm ? "រួចរាល់" : "Done"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
