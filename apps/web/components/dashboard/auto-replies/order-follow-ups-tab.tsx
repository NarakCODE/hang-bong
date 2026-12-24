"use client"

import * as React from "react"
import type { BotUiConfig, UnpaidReminderConfig } from "@hangbong/contracts"

import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Input } from "@workspace/ui/components/base/input/input"
import { NumberInput } from "@workspace/ui/components/base/input/number-input"
import { Switch } from "@workspace/ui/components/base/switch/switch"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import {
  SETTINGS_CONTROL_CLASS,
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import { useUpdateGrowthSettings } from "@/hooks"
import { useSyncedDraft } from "@/hooks/use-synced-draft"
import {
  applyReviewForm,
  buildReminderPatch,
  toReminderForm,
  toReviewForm,
} from "@/lib/auto-replies"
import { toast } from "@/lib/toast"

/** One Telegram message to a buyer who has not paid yet. */
export function UnpaidReminderSection({
  storeId,
  saved,
  canEdit,
  isKm,
}: {
  storeId: string
  saved: UnpaidReminderConfig
  canEdit: boolean
  isKm: boolean
}) {
  const updateGrowth = useUpdateGrowthSettings(storeId)
  const { draft, setDraft, isDirty } = useSyncedDraft(toReminderForm(saved))

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canEdit || updateGrowth.pending) return
    const res = await updateGrowth.mutate(buildReminderPatch(draft))
    if (!res.ok) {
      toast.warning(res.message)
      return
    }
    setDraft(toReminderForm(res.data.unpaidReminder))
    toast.success(isKm ? "បានរក្សាទុកការរំលឹក" : "Reminder saved")
  }

  return (
    <form onSubmit={(event) => void handleSave(event)}>
      <SettingsGroup
        title={isKm ? "ការបញ្ជាទិញមិនទាន់បង់ប្រាក់" : "Unpaid orders"}
        action={
          canEdit ? (
            <LoadingButton
              size="small"
              isLoading={updateGrowth.pending}
              type="submit"
              disabled={!isDirty}
            >
              {isKm ? "រក្សាទុក" : "Save"}
            </LoadingButton>
          ) : null
        }
      >
        <SettingsRow
          title={isKm ? "ផ្ញើការរំលឹកឱ្យបង់ប្រាក់" : "Send an unpaid-order reminder"}
          description={
            isKm
              ? "សារ Telegram មួយដែលមានតំណបង់ប្រាក់ បន្ទាប់ពីរយៈពេលរង់ចាំខាងក្រោម។"
              : "One Telegram message with the payment link, after the delay below."
          }
          action={
            <Switch
              aria-label={
                isKm ? "ផ្ញើការរំលឹកឱ្យបង់ប្រាក់" : "Send an unpaid-order reminder"
              }
              isSelected={draft.enabled}
              onChange={(enabled) =>
                setDraft((current) => ({ ...current, enabled }))
              }
              isDisabled={!canEdit}
            />
          }
        />
        {draft.enabled ? (
          <>
            <SettingsRow
              title={isKm ? "រយៈពេលរង់ចាំ" : "Delay"}
              htmlFor="unpaid-reminder-delay"
              description={
                isKm
                  ? "នាទីក្រោយពេលបញ្ជាទិញ។ ចន្លោះ 5 ដល់ 1,440។"
                  : "Minutes after checkout. Use 5 to 1,440."
              }
              action={
                <NumberInput
                  id="unpaid-reminder-delay"
                  aria-label={
                    isKm ? "រយៈពេលរង់ចាំជានាទី" : "Reminder delay in minutes"
                  }
                  min={5}
                  max={1440}
                  value={draft.delayMinutes}
                  isDisabled={!canEdit}
                  className={SETTINGS_CONTROL_CLASS}
                  inputClassName="tabular-nums"
                  onChange={(delayMinutes) =>
                    setDraft((current) => ({ ...current, delayMinutes }))
                  }
                />
              }
            />
            <SettingsRow
              title={isKm ? "សាររំលឹក" : "Reminder message"}
              htmlFor="unpaid-reminder-template"
              description={
                isKm
                  ? "ប្រើ {{name}}, {{orderNumber}}, {{total}} និង {{storeName}}។"
                  : "Use {{name}}, {{orderNumber}}, {{total}}, and {{storeName}}."
              }
              align="start"
              action={
                <Textarea
                  id="unpaid-reminder-template"
                  aria-label={isKm ? "សាររំលឹក" : "Reminder message"}
                  placeholder="Hi {{name}}, order {{orderNumber}} is waiting for payment."
                  rows={3}
                  maxLength={1000}
                  value={draft.messageTemplate}
                  isDisabled={!canEdit}
                  className={SETTINGS_CONTROL_CLASS}
                  fieldClassName="[&_textarea]:leading-relaxed"
                  onChange={(messageTemplate) =>
                    setDraft((current) => ({ ...current, messageTemplate }))
                  }
                />
              }
            />
          </>
        ) : null}
      </SettingsGroup>
    </form>
  )
}

/** A thank-you with a Google review button after a completed order. */
export function ReviewRequestSection({
  botUiConfig,
  onSave,
  canEdit,
  isKm,
}: {
  botUiConfig: BotUiConfig
  onSave: (config: BotUiConfig) => Promise<boolean>
  canEdit: boolean
  isKm: boolean
}) {
  const { draft, setDraft, isDirty } = useSyncedDraft(toReviewForm(botUiConfig))
  const [urlError, setUrlError] = React.useState(false)
  const [saving, setSaving] = React.useState(false)

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canEdit || saving) return
    const next = applyReviewForm(botUiConfig, draft)
    if (!next) {
      setUrlError(true)
      return
    }
    setSaving(true)
    try {
      if (await onSave(next)) setDraft(toReviewForm(next))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(event) => void handleSave(event)} noValidate>
      <SettingsGroup
        title={isKm ? "ការបញ្ជាទិញបានបញ្ចប់" : "Completed orders"}
        action={
          canEdit ? (
            <LoadingButton
              size="small"
              isLoading={saving}
              type="submit"
              disabled={!isDirty}
            >
              {isKm ? "រក្សាទុក" : "Save"}
            </LoadingButton>
          ) : null
        }
      >
        <SettingsRow
          title={isKm ? "តំណវាយតម្លៃ Google Maps" : "Google Maps review link"}
          htmlFor="review-request-url"
          start={
            <span className="flex size-10 items-center justify-center rounded-xl border border-border-button-default bg-background-full dark:bg-background-tertiary-default">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/google-maps.svg"
                alt=""
                aria-hidden="true"
                decoding="async"
                className="block size-6 object-contain"
              />
            </span>
          }
          description={
            isKm
              ? "ផ្ញើសារអរគុណ និងប៊ូតុងវាយតម្លៃក្រោយបញ្ចប់ការបញ្ជាទិញ។ ទុកទទេដើម្បីបិទ។"
              : "Sends a review button after a completed order. Leave empty to turn it off."
          }
          align="start"
          action={
            <Input
              id="review-request-url"
              aria-label={
                isKm ? "តំណវាយតម្លៃ Google Maps" : "Google Maps review link"
              }
              placeholder="https://g.page/r/your-store/review"
              value={draft.url}
              isDisabled={!canEdit || saving}
              className={SETTINGS_CONTROL_CLASS}
              isInvalid={urlError}
              validationBehavior="aria"
              errorMessage={
                urlError
                  ? isKm
                    ? "បញ្ចូលតំណ https:// ដែលត្រឹមត្រូវ"
                    : "Enter a valid https:// link"
                  : undefined
              }
              onChange={(url) => {
                setUrlError(false)
                setDraft((current) => ({ ...current, url }))
              }}
            />
          }
        />
        <SettingsRow
          title={isKm ? "រយៈពេលរង់ចាំ" : "Delay"}
          htmlFor="review-request-delay"
          description={
            isKm
              ? "នាទីក្រោយពេលបញ្ចប់ការបញ្ជាទិញ។"
              : "Minutes after the order is completed."
          }
          action={
            <NumberInput
              id="review-request-delay"
              aria-label={
                isKm ? "រយៈពេលរង់ចាំជានាទី" : "Review request delay in minutes"
              }
              min={1}
              max={10080}
              value={draft.delayMinutes}
              isDisabled={!canEdit || saving}
              className={SETTINGS_CONTROL_CLASS}
              inputClassName="tabular-nums"
              onChange={(delayMinutes) =>
                setDraft((current) => ({ ...current, delayMinutes }))
              }
            />
          }
        />
        <SettingsRow
          title={isKm ? "សួរម្តងទៀតក្រោយ" : "Ask again after"}
          htmlFor="review-request-cooldown"
          description={
            isKm
              ? "ចំនួនថ្ងៃមុនពេលសួរអតិថិជនដដែលម្តងទៀត។"
              : "Days before the same customer is asked again."
          }
          action={
            <NumberInput
              id="review-request-cooldown"
              aria-label={
                isKm ? "ចំនួនថ្ងៃមុនពេលសួរម្តងទៀត" : "Days before asking again"
              }
              min={1}
              max={365}
              value={draft.cooldownDays}
              isDisabled={!canEdit || saving}
              className={SETTINGS_CONTROL_CLASS}
              inputClassName="tabular-nums"
              onChange={(cooldownDays) =>
                setDraft((current) => ({ ...current, cooldownDays }))
              }
            />
          }
        />
      </SettingsGroup>
    </form>
  )
}
