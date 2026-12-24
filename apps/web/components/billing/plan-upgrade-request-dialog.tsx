"use client"

import * as React from "react"
import type {
  PaidSubscriptionPlanCode,
  SubscriptionBillingCycle,
  SubscriptionPlanDto,
} from "@hangbong/contracts"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Input } from "@workspace/ui/components/base/input/input"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { runServerAction } from "@/hooks"
import { requestStorePlanUpgrade } from "@/lib/api/billing"
import { toast } from "@/lib/toast"

interface RequestFormProps {
  plans: readonly SubscriptionPlanDto[]
  billingCycle: SubscriptionBillingCycle
  defaultContact: string
  storeId: string
  onClose: () => void
  onSent: () => Promise<void>
}

/** Asks the HangBong super admin for a plan, for when it can't be paid by QR. */
export function PlanUpgradeRequestDialog({
  planCode,
  ...form
}: RequestFormProps & {
  /** The plan to start on, or null while the dialog is closed. */
  planCode: PaidSubscriptionPlanCode | null
}) {
  const [sending, setSending] = React.useState(false)
  // Keeps the form on screen while the dialog closes.
  const [retainedPlan, setRetainedPlan] = React.useState(planCode)
  if (planCode && planCode !== retainedPlan) setRetainedPlan(planCode)

  return (
    <Modal
      isOpen={planCode !== null}
      onOpenChange={(next) => {
        if (!next && !sending) form.onClose()
      }}
    >
      {retainedPlan ? (
        <RequestForm
          key={retainedPlan}
          {...form}
          initialPlan={retainedPlan}
          sending={sending}
          setSending={setSending}
        />
      ) : null}
    </Modal>
  )
}

function RequestForm({
  plans,
  billingCycle,
  defaultContact,
  storeId,
  onClose,
  onSent,
  initialPlan,
  sending,
  setSending,
}: RequestFormProps & {
  initialPlan: PaidSubscriptionPlanCode
  sending: boolean
  setSending: (sending: boolean) => void
}) {
  const [plan, setPlan] = React.useState(initialPlan)
  const [cycle, setCycle] = React.useState(billingCycle)
  const [contact, setContact] = React.useState(defaultContact)
  const [message, setMessage] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (sending) return
    if (contact.trim().length < 3) {
      setError("Enter a Telegram username, phone number or email.")
      return
    }
    setError(null)
    setSending(true)
    try {
      const res = await runServerAction(() =>
        requestStorePlanUpgrade(storeId, {
          planCode: plan,
          billingCycle: cycle,
          contact: contact.trim(),
          message: message.trim() || undefined,
        })
      )
      if (!res.ok) {
        setError(res.message)
        return
      }
      toast.success("Request sent to HangBong", {
        description: `We will contact you at ${res.data.contact}.`,
      })
      onClose()
      await onSent()
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <ModalHeader
        title="Contact HangBong about your plan"
        description="Tell us which plan you want. We will contact you to arrange payment and turn it on."
      />
      <form
        noValidate
        onSubmit={handleSubmit}
        className="flex min-h-0 flex-1 flex-col"
      >
        <ModalBody className="flex flex-col gap-4">
          <div className="grid items-start gap-x-3 gap-y-4 sm:grid-cols-2">
            <Select
              label="Plan"
              triggerClassName="w-full"
              popoverClassName="w-(--trigger-width)"
              selectedKey={plan}
              onSelectionChange={(key) =>
                setPlan(key as PaidSubscriptionPlanCode)
              }
            >
              {plans.map((item) => (
                <SelectItem id={item.code} key={item.code}>
                  {item.name}
                </SelectItem>
              ))}
            </Select>
            <Select
              label="Billing cycle"
              triggerClassName="w-full"
              popoverClassName="w-(--trigger-width)"
              selectedKey={cycle}
              onSelectionChange={(key) =>
                setCycle(key as SubscriptionBillingCycle)
              }
            >
              <SelectItem id="monthly">Monthly</SelectItem>
              <SelectItem id="yearly">Yearly</SelectItem>
            </Select>
          </div>
          <Input
            label="How can we reach you?"
            hint="Telegram username, phone number or email"
            placeholder="@yourshop"
            maxLength={120}
            value={contact}
            isRequired
            onChange={setContact}
          />
          <Textarea
            label="Message"
            hint="Optional"
            placeholder="Anything we should know, such as when to call"
            maxLength={500}
            value={message}
            onChange={setMessage}
          />
          {error ? (
            <p
              role="alert"
              className="text-body-2-regular text-text-error-primary"
            >
              {error}
            </p>
          ) : null}
        </ModalBody>
        <ModalFooter>
          <Button
            variant="secondary"
            type="button"
            disabled={sending}
            onClick={onClose}
          >
            Cancel
          </Button>
          <LoadingButton type="submit" isLoading={sending} disabled={sending}>
            Send request
          </LoadingButton>
        </ModalFooter>
      </form>
    </>
  )
}
