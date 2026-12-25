"use client"

import * as React from "react"
import { getBusinessPreset } from "@hangbong/contracts"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { CloseButton } from "@workspace/ui/components/base/buttons/close-button"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { ProgressBar } from "@workspace/ui/components/base/progress/progress"
import { cx } from "@workspace/ui/utils/cx"
import { KhqrCard } from "@/components/dashboard/khqr-card"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { ButtonNextLink } from "@/components/ui/links"

const SETUP_STEP_COUNT = 3

/** Sidebar promo for the remaining store setup step. Hidden once setup is finished or dismissed. */
export function StoreSetupCard() {
  const { activeStore, locale, dismissOnboarding } = useHangBong()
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
      title: isKm
        ? "ភ្ជាប់ការជូនដំណឹង Telegram និង KHQR"
        : "Link Telegram alerts & KHQR",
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

  const khmerClass = isKm ? "leading-relaxed" : undefined

  return (
    <>
      <section
        aria-label={isKm ? "បញ្ចប់ការរៀបចំហាង" : "Finish store setup"}
        className="flex flex-col gap-2.5 rounded-xl border border-border-button-default bg-background-full p-3"
      >
        <div className="flex items-center gap-2">
          <h2
            className={cx(
              "min-w-0 flex-1 text-body-medium text-text-primary",
              khmerClass
            )}
          >
            {isKm ? "បញ្ចប់ការរៀបចំហាង" : "Finish store setup"}
          </h2>
          <span className="shrink-0 text-body-2-medium text-text-secondary tabular-nums">
            {completedStepCount}/{SETUP_STEP_COUNT}
          </span>
          <CloseButton
            size="2xs"
            aria-label={isKm ? "បិទបញ្ជីរៀបចំហាង" : "Dismiss setup checklist"}
            onClick={dismissOnboarding}
          />
        </div>
        <ProgressBar
          size="sm"
          value={(completedStepCount / SETUP_STEP_COUNT) * 100}
          aria-label={isKm ? "វឌ្ឍនភាពរៀបចំហាង" : "Setup completion"}
        />
        <p
          className={cx("text-body-2-regular text-text-secondary", khmerClass)}
        >
          {nextStep.title}
          {!isKm && preset.recommendedFeatures[0] ? (
            <span className="block text-text-tertiary">
              Recommended for {preset.label.toLowerCase()}:{" "}
              {preset.recommendedFeatures[0].toLowerCase()}
            </span>
          ) : null}
        </p>
        {canPreviewKhqr ? (
          <Button
            type="button"
            variant="secondary"
            size="small"
            className="w-full"
            onClick={() => setKhqrPreviewOpen(true)}
          >
            {isKm ? "សាកល្បង QR $1.00" : "Test $1.00 QR"}
          </Button>
        ) : (
          <ButtonNextLink
            href={`/onboarding?store=${activeStore.id}&step=${nextStep.stepParam}`}
            variant="secondary"
            size="small"
            className="w-full"
          >
            {isKm ? "បើកការរៀបចំ" : "Open setup"}
          </ButtonNextLink>
        )}
      </section>

      <Modal isOpen={khqrPreviewOpen} onOpenChange={setKhqrPreviewOpen}>
        <ModalHeader
          title={isKm ? "កាត KHQR សាកល្បង $1.00" : "Sample $1.00 KHQR card"}
          description={
            <span className={khmerClass}>
              {isKm
                ? "សាកល្បងស្កេនកាតនេះក្នុង ABA Mobile, ACLEDA, Wing ឬ Bakong ដើម្បីផ្ទៀងផ្ទាត់គណនី Bakong របស់អ្នកមុនដំណើរការ។"
                : "Test scanning this card in ABA Mobile, ACLEDA, Wing, or Bakong to confirm your Bakong ID before going live."}
            </span>
          }
          closeLabel={isKm ? "បិទ" : "Close"}
        />
        <ModalBody className="flex justify-center">
          <KhqrCard
            merchantName={activeStore.name}
            bakongAccountId={activeStore.bakongAccountId}
            amountMinor={activeStore.currency === "KHR" ? 4000 : 100}
            currency={activeStore.currency}
            compact
          />
        </ModalBody>
        <ModalFooter>
          <Button
            type="button"
            size="small"
            onClick={() => setKhqrPreviewOpen(false)}
          >
            {isKm ? "រួចរាល់" : "Done"}
          </Button>
        </ModalFooter>
      </Modal>
    </>
  )
}
