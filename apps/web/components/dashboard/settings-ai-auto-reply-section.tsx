"use client"

import * as React from "react"
import {
  aiAutoReplyConfigSchema,
  type AiAutoReplyConfig,
  type AiAutoReplyMode,
} from "@hangbong/contracts"

import { Button } from "@workspace/ui/components/ui/button"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Input } from "@workspace/ui/components/ui/input"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { AiBotAvatar } from "@/components/brand/ai-bot-avatar"
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_DROPDOWN_CLASS,
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import { useSerializedAutoSave } from "@/hooks/use-auto-save"
import {
  getAiAutoReplyScheduleState,
  getPhnomPenhMinutesNow,
  HHMM_RE,
  resolveNextAiModeOnEnable,
} from "@/lib/ai-auto-reply-schedule"
import type { Locale } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

export interface SettingsAiAutoReplyActions {
  save: () => Promise<boolean>
  discard: () => void
}

interface SettingsAiAutoReplySectionProps {
  config: AiAutoReplyConfig
  locale: Locale
  readOnly?: boolean
  embedded?: boolean
  onSave: (
    config: AiAutoReplyConfig,
    options?: { quiet?: boolean }
  ) => Promise<boolean>
  onDirtyChange?: (dirty: boolean) => void
  actionsRef?: React.MutableRefObject<SettingsAiAutoReplyActions | null>
}

const MODE_LABELS: Record<
  AiAutoReplyMode,
  { en: string; km: string }
> = {
  on_demand_support: {
    en: "On-demand via /support",
    km: "តាមការស្នើ /support",
  },
  after_hours_only: {
    en: "After hours only",
    km: "តែក្រៅម៉ោងធ្វើការ",
  },
  always_when_unpaused: {
    en: "Always when unpaused",
    km: "ជានិច្ចពេលមិនផ្អាកបូត",
  },
}

export function SettingsAiAutoReplySection({
  config,
  locale,
  readOnly = false,
  embedded = false,
  onSave,
  onDirtyChange,
  actionsRef,
}: SettingsAiAutoReplySectionProps) {
  const isKm = locale === "km"
  const serializedConfig = React.useMemo(() => JSON.stringify(config), [config])
  const lastSyncedRef = React.useRef(serializedConfig)

  const [draft, setDraft] = React.useState<AiAutoReplyConfig>(config)
  const [dailyCapInput, setDailyCapInput] = React.useState(
    String(config.dailyReplyCap)
  )
  const [startError, setStartError] = React.useState<string | null>(null)
  const [endError, setEndError] = React.useState<string | null>(null)
  const [capError, setCapError] = React.useState<string | null>(null)
  const [ictMinutes, setIctMinutes] = React.useState<number | null>(null)
  const lastAttemptedRef = React.useRef(serializedConfig)
  const userSelectedAfterHoursRef = React.useRef(false)
  const autoSave = useSerializedAutoSave(550)

  React.useEffect(() => {
    const syncClock = () => setIctMinutes(getPhnomPenhMinutesNow())
    syncClock()
    const timer = window.setInterval(syncClock, 60_000)
    return () => window.clearInterval(timer)
  }, [])

  React.useEffect(() => {
    if (serializedConfig === lastSyncedRef.current) return
    const prevSynced = lastSyncedRef.current
    lastSyncedRef.current = serializedConfig
    lastAttemptedRef.current = serializedConfig
    setDraft((prev) => {
      if (JSON.stringify(prev) !== prevSynced) return prev
      userSelectedAfterHoursRef.current = false
      setDailyCapInput(String(config.dailyReplyCap))
      setStartError(null)
      setEndError(null)
      setCapError(null)
      return config
    })
  }, [config, serializedConfig])

  const parsedDailyCap = Number.parseInt(dailyCapInput.trim(), 10)
  const normalizedDraft = React.useMemo<AiAutoReplyConfig>(
    () => ({
      ...draft,
      timezone: "Asia/Phnom_Penh",
      activeStartTime: draft.activeStartTime.trim(),
      activeEndTime: draft.activeEndTime.trim(),
      customPolicyNote: draft.customPolicyNote.trim(),
      dailyReplyCap: Number.isFinite(parsedDailyCap)
        ? parsedDailyCap
        : draft.dailyReplyCap,
    }),
    [draft, parsedDailyCap]
  )

  const isDirty =
    JSON.stringify(normalizedDraft) !== serializedConfig ||
    dailyCapInput.trim() !== String(config.dailyReplyCap)

  React.useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const handleDiscard = React.useCallback(() => {
    userSelectedAfterHoursRef.current = false
    setDraft(config)
    setDailyCapInput(String(config.dailyReplyCap))
    setStartError(null)
    setEndError(null)
    setCapError(null)
  }, [config])

  const saveDraftConfig = React.useCallback(
    async (
      targetDraft: AiAutoReplyConfig,
      targetCapInput: string,
      options?: { quiet?: boolean; strictToast?: boolean }
    ): Promise<boolean> => {
      if (readOnly) return false

      const startTrimmed = targetDraft.activeStartTime.trim()
      const endTrimmed = targetDraft.activeEndTime.trim()
      const capTrimmed = targetCapInput.trim()
      const capValue = Number(capTrimmed)

      let hasError = false
      if (!HHMM_RE.test(startTrimmed)) {
        setStartError(isKm ? "ប្រើទម្រង់ 24 ម៉ោង HH:MM" : "Use 24-hour HH:MM")
        hasError = true
      } else {
        setStartError(null)
      }

      if (!HHMM_RE.test(endTrimmed)) {
        setEndError(isKm ? "ប្រើទម្រង់ 24 ម៉ោង HH:MM" : "Use 24-hour HH:MM")
        hasError = true
      } else {
        setEndError(null)
      }

      if (
        !capTrimmed ||
        !Number.isInteger(capValue) ||
        capValue < 1 ||
        capValue > 1000
      ) {
        setCapError(
          isKm ? "ចន្លោះ 1 ដល់ 1,000" : "Enter a whole number from 1 to 1,000"
        )
        hasError = true
      } else {
        setCapError(null)
      }

      if (hasError) {
        if (options?.strictToast) {
          toast.warning({
            heading: isKm
              ? "សូមពិនិត្យការកំណត់ AI ម្តងទៀត"
              : "Check the highlighted AI settings fields",
          })
        }
        return false
      }

      const parsed = aiAutoReplyConfigSchema.safeParse({
        enabled: targetDraft.enabled,
        mode: targetDraft.mode,
        timezone: "Asia/Phnom_Penh",
        activeStartTime: startTrimmed,
        activeEndTime: endTrimmed,
        customPolicyNote: targetDraft.customPolicyNote.trim(),
        dailyReplyCap: capValue,
      })

      if (!parsed.success) {
        if (options?.strictToast) {
          toast.warning({
            heading:
              parsed.error.issues[0]?.message ?? "Invalid AI auto-reply settings",
          })
        }
        return false
      }

      const nextSerialized = JSON.stringify(parsed.data)
      if (nextSerialized === lastAttemptedRef.current) {
        return true
      }

      const prevAttempted = lastAttemptedRef.current
      lastAttemptedRef.current = nextSerialized
      const ok = await onSave(parsed.data, { quiet: options?.quiet ?? true })
      if (ok) {
        lastSyncedRef.current = nextSerialized
      } else {
        lastAttemptedRef.current = prevAttempted
      }
      return ok
    },
    [isKm, onSave, readOnly]
  )

  const handleSave = React.useCallback(
    () => saveDraftConfig(draft, dailyCapInput, { quiet: true, strictToast: false }),
    [dailyCapInput, draft, saveDraftConfig]
  )

  React.useEffect(() => {
    if (!actionsRef) return
    actionsRef.current = {
      save: handleSave,
      discard: handleDiscard,
    }
    return () => {
      actionsRef.current = null
    }
  }, [actionsRef, handleDiscard, handleSave])

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault()
      autoSave.flush(() =>
        saveDraftConfig(draft, dailyCapInput, { quiet: true, strictToast: false }).then(
          () => undefined
        )
      )
    }
  }

  const modeLabelId = React.useId()
  const hoursHeadingId = React.useId()
  const scheduleState = getAiAutoReplyScheduleState(draft, ictMinutes)

  const busy = readOnly

  const switchToAlwaysMode = () => {
    userSelectedAfterHoursRef.current = false
    const nextDraft: AiAutoReplyConfig = {
      ...draft,
      mode: "always_when_unpaused",
    }
    setDraft(nextDraft)
    autoSave.flush(() =>
      saveDraftConfig(nextDraft, dailyCapInput, { quiet: true, strictToast: true }).then(
        () => undefined
      )
    )
  }

  const handleToggleEnabled = (checked: boolean) => {
    const nextDraft: AiAutoReplyConfig = {
      ...draft,
      enabled: checked,
      mode: checked
        ? resolveNextAiModeOnEnable({
            currentEnabled: config.enabled,
            draftMode: draft.mode,
            userSelectedAfterHours: userSelectedAfterHoursRef.current,
          })
        : draft.mode,
    }
    setDraft(nextDraft)
    autoSave.flush(() =>
      saveDraftConfig(nextDraft, dailyCapInput, {
        quiet: true,
        strictToast: true,
      }).then(() => undefined)
    )
  }

  const handleModeChange = (next: string) => {
    const nextMode = next as AiAutoReplyMode
    userSelectedAfterHoursRef.current = nextMode === "after_hours_only"
    const nextDraft: AiAutoReplyConfig = { ...draft, mode: nextMode }
    setDraft(nextDraft)
    autoSave.flush(() =>
      saveDraftConfig(nextDraft, dailyCapInput, {
        quiet: true,
        strictToast: true,
      }).then(() => undefined)
    )
  }

  const scheduleDraftChange = (
    nextDraft: AiAutoReplyConfig,
    nextCap = dailyCapInput
  ) => {
    autoSave.schedule(() =>
      saveDraftConfig(nextDraft, nextCap, {
        quiet: true,
        strictToast: false,
      }).then(() => undefined)
    )
  }

  const handleStartTimeChange = (nextValue: string) => {
    if (startError) setStartError(null)
    const nextDraft: AiAutoReplyConfig = { ...draft, activeStartTime: nextValue }
    setDraft(nextDraft)
    scheduleDraftChange(nextDraft)
  }

  const handleEndTimeChange = (nextValue: string) => {
    if (endError) setEndError(null)
    const nextDraft: AiAutoReplyConfig = { ...draft, activeEndTime: nextValue }
    setDraft(nextDraft)
    scheduleDraftChange(nextDraft)
  }

  const handleDailyCapChange = (nextCap: string) => {
    if (capError) setCapError(null)
    setDailyCapInput(nextCap)
    scheduleDraftChange(draft, nextCap)
  }

  const handlePolicyNoteChange = (nextNote: string) => {
    const nextDraft: AiAutoReplyConfig = { ...draft, customPolicyNote: nextNote }
    setDraft(nextDraft)
    scheduleDraftChange(nextDraft)
  }

  const handleBlurSave = () => {
    autoSave.flush(() =>
      saveDraftConfig(draft, dailyCapInput, {
        quiet: true,
        strictToast: false,
      }).then(() => undefined)
    )
  }

  const renderModeDropdown = (options?: {
    align?: "start" | "end"
    triggerClassName?: string
    labelledBy?: string
    menuSize?: number
  }) => (
    <Dropdown.Root>
      <Dropdown.Trigger
        fullSizeAndButtonWithChevronToTheRight
        aria-labelledby={options?.labelledBy}
        aria-label="AI auto-reply mode"
        disabled={busy}
        className={options?.triggerClassName}
      >
        {isKm ? MODE_LABELS[draft.mode].km : MODE_LABELS[draft.mode].en}
      </Dropdown.Trigger>
      <Dropdown.Content align={options?.align ?? "end"} size={options?.menuSize ?? 288}>
        <Dropdown.RadioGroup value={draft.mode} onValueChange={handleModeChange}>
          <Dropdown.RadioItem value="on_demand_support" className="transition-none">
            {isKm ? MODE_LABELS.on_demand_support.km : MODE_LABELS.on_demand_support.en}
          </Dropdown.RadioItem>
          <Dropdown.RadioItem value="after_hours_only" className="transition-none">
            {isKm ? MODE_LABELS.after_hours_only.km : MODE_LABELS.after_hours_only.en}
          </Dropdown.RadioItem>
          <Dropdown.RadioItem value="always_when_unpaused" className="transition-none">
            {isKm
              ? MODE_LABELS.always_when_unpaused.km
              : MODE_LABELS.always_when_unpaused.en}
          </Dropdown.RadioItem>
        </Dropdown.RadioGroup>
      </Dropdown.Content>
    </Dropdown.Root>
  )

  const footerCopy = isKm
    ? "AI ឆ្លើយតបដោយផ្អែកលើកាតាឡុកទំនិញ និងគោលការណ៍ហាងរបស់អ្នកប៉ុណ្ណោះ ហើយផ្អាកដោយស្វ័យប្រវត្តិពេលបុគ្គលិកចូលឆ្លើយតប។"
    : "Replies are grounded strictly in your live catalog and store note, and pause automatically during staff handover."

  const rows = (
    <>
      <SettingsRow
        title={isKm ? "បើកការឆ្លើយតប AI" : "Enable AI auto-reply"}
        htmlFor="settings-ai-enabled"
        start={<AiBotAvatar locale={locale} size={32} />}
        description={
          isKm
            ? "ឆ្លើយសំណួរអតិថិជនលើ Telegram ដោយស្វ័យប្រវត្តិ។"
            : "Automatically answer customer questions on Telegram using your store catalog."
        }
        action={
          <Switch
            id="settings-ai-enabled"
            aria-label="Enable AI auto-reply"
            checked={draft.enabled}
            disabled={busy}
            onCheckedChange={handleToggleEnabled}
          />
        }
      />

      {scheduleState === "outside_hours" ? (
        <div className="px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-border bg-amber-muted-fill px-3.5 py-2.5 text-amber-emphasis">
            <span
              className={
                isKm
                  ? "text-body-mini-regular leading-relaxed"
                  : "text-body-mini-regular"
              }
            >
              {isKm
                ? `AI ត្រូវបានផ្អាករហូតដល់ម៉ោង ${draft.activeStartTime} ICT ដោយសារជម្រើស «តែក្រៅម៉ោងធ្វើការ»។ ប្តូរទៅ «ជានិច្ចពេលមិនផ្អាកបូត» ដើម្បីឆ្លើយតបឥឡូវនេះ។`
                : `AI replies are paused until ${draft.activeStartTime} ICT because Reply mode is After hours only. Switch to Always when unpaused to reply now.`}
            </span>
            {!readOnly ? (
              <Button
                type="button"
                mode="secondary"
                size="micro"
                disabled={busy}
                onClick={switchToAlwaysMode}
              >
                {isKm ? "ឆ្លើយតប ២៤/៧" : "Reply 24/7"}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      <SettingsRow
        title={isKm ? "របៀបដំណើរការ" : "Reply mode"}
        description={
          isKm
            ? "ជ្រើសរើសថាតើអតិថិជនសួរ AI តាម /support ឬ AI ឆ្លើយតបស្វ័យប្រវត្តិក្រៅម៉ោងធ្វើការ ឬគ្រប់ពេល។"
            : "Choose whether customers start AI via /support, or AI replies automatically after hours or whenever unpaused."
        }
        action={renderModeDropdown({ triggerClassName: SETTINGS_DROPDOWN_CLASS })}
      />

      {draft.mode === "after_hours_only" ? (
        <SettingsRow
          title={isKm ? "ម៉ោងសកម្ម" : "Active hours"}
          align="start"
          description={
            isKm
              ? "ប្រើម៉ោង Asia/Phnom_Penh (ICT, UTC+7)។ គាំទ្រម៉ោងឆ្លងយប់ ដូចជា 18:00 ដល់ 08:00។"
              : "Runs in Asia/Phnom_Penh (ICT, UTC+7). Overnight windows such as 18:00 to 08:00 are supported."
          }
          action={
            <div className={cn("grid grid-cols-2 items-start gap-2", SETTINGS_CONTROL_CLASS)}>
              <Input
                id="settings-ai-start-time"
                label={isKm ? "ចាប់ផ្តើម" : "Start"}
                endLabel="ICT"
                aria-label="Active start time"
                placeholder="18:00"
                maxLength={5}
                value={draft.activeStartTime}
                disabled={busy}
                onChange={(event) => handleStartTimeChange(event.target.value)}
                onBlur={handleBlurSave}
                onKeyDown={handleInputKeyDown}
                inputClassName="font-mono tabular-nums"
                reserveFeedbackSpace
                error={Boolean(startError)}
                errorMessage={startError ?? undefined}
              />
              <Input
                id="settings-ai-end-time"
                label={isKm ? "បញ្ចប់" : "End"}
                endLabel="ICT"
                aria-label="Active end time"
                placeholder="08:00"
                maxLength={5}
                value={draft.activeEndTime}
                disabled={busy}
                onChange={(event) => handleEndTimeChange(event.target.value)}
                onBlur={handleBlurSave}
                onKeyDown={handleInputKeyDown}
                inputClassName="font-mono tabular-nums"
                reserveFeedbackSpace
                error={Boolean(endError)}
                errorMessage={endError ?? undefined}
              />
            </div>
          }
        />
      ) : null}

      <SettingsRow
        title={isKm ? "ដែនកំណត់ប្រចាំថ្ងៃ" : "Daily reply cap"}
        htmlFor="settings-ai-daily-cap"
        description={
          isKm
            ? "ចំនួនសារ AI អតិបរមាក្នុងមួយថ្ងៃ (១ ដល់ ១,០០០)។"
            : "Maximum automated AI replies per day in ICT (1 to 1,000)."
        }
        action={
          <Input
            id="settings-ai-daily-cap"
            aria-label="Daily reply cap"
            type="number"
            min={1}
            max={1000}
            step={1}
            value={dailyCapInput}
            disabled={busy}
            onChange={(event) => handleDailyCapChange(event.target.value)}
            onBlur={handleBlurSave}
            onKeyDown={handleInputKeyDown}
            inputClassName="font-mono tabular-nums"
            className={SETTINGS_CONTROL_CLASS}
            reserveFeedbackSpace
            error={Boolean(capError)}
            errorMessage={capError ?? undefined}
          />
        }
      />

      <SettingsRow
        title={isKm ? "គោលការណ៍ និង FAQ ហាង" : "Store FAQ & policy note"}
        htmlFor="settings-ai-policy-note"
        align="start"
        description={
          isKm
            ? "ព័ត៌មានអំពីម៉ោងបើកហាង ថ្លៃដឹកជញ្ជូន និងការប្តូរទំនិញ។ គាំទ្រភាសាខ្មែរ និងអង់គ្លេស។"
            : "Hours, delivery rules, pickup address, or return policy used to ground AI replies. Supports Khmer and English."
        }
        action={
          <Textarea
            id="settings-ai-policy-note"
            aria-label="Store FAQ and policy note"
            rows={4}
            maxLength={2000}
            placeholder={
              isKm
                ? "ឧទាហរណ៍៖ បើករៀងរាល់ថ្ងៃ 08:00–20:00 នៅបឹងកេងកង១។ ដឹកជញ្ជូនក្នុងភ្នំពេញ $1.50..."
                : "Open daily 08:00–20:00 in BKK1. Phnom Penh delivery is $1.50, free over $15..."
            }
            value={draft.customPolicyNote}
            disabled={busy}
            onChange={(event) => handlePolicyNoteChange(event.target.value)}
            onBlur={handleBlurSave}
            contentClassName="leading-relaxed"
            className={SETTINGS_CONTROL_CLASS}
            endLabel={
              <span className="tabular-nums">
                {`${draft.customPolicyNote.length} / 2000`}
              </span>
            }
          />
        }
      />
    </>
  )

  if (embedded) {
    return (
      <div className="@container flex flex-col gap-6">
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4 rounded-xl bg-bg-secondary px-4 py-3.5">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <div className="shrink-0">
                <AiBotAvatar locale={locale} size={32} />
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <label
                  htmlFor="settings-ai-enabled"
                  className={cn(
                    "cursor-pointer wrap-anywhere text-body-small-medium text-text-primary",
                    isKm && "leading-relaxed"
                  )}
                >
                  {isKm ? "បើកការឆ្លើយតប AI" : "Enable AI auto-reply"}
                </label>
                <p
                  className={cn(
                    "max-w-prose text-body-mini-regular text-text-secondary",
                    isKm && "leading-relaxed"
                  )}
                >
                  {isKm
                    ? "ឆ្លើយសំណួរអតិថិជនលើ Telegram ដោយស្វ័យប្រវត្តិ។"
                    : "Automatically answer customer questions on Telegram using your store catalog."}
                </p>
              </div>
            </div>
            <div className="shrink-0">
              <Switch
                id="settings-ai-enabled"
                aria-label="Enable AI auto-reply"
                checked={draft.enabled}
                disabled={busy}
                onCheckedChange={handleToggleEnabled}
              />
            </div>
          </div>

          {scheduleState === "outside_hours" ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-border bg-amber-muted-fill px-3.5 py-2.5 text-amber-emphasis"
            >
              <span
                className={cn(
                  "min-w-0 flex-1 text-body-mini-regular",
                  isKm && "leading-relaxed"
                )}
              >
                {isKm
                  ? `AI ត្រូវបានផ្អាករហូតដល់ម៉ោង ${draft.activeStartTime} ICT ដោយសារជម្រើស «តែក្រៅម៉ោងធ្វើការ»។ ប្តូរទៅ «ជានិច្ចពេលមិនផ្អាកបូត» ដើម្បីឆ្លើយតបឥឡូវនេះ។`
                  : `AI replies are paused until ${draft.activeStartTime} ICT because Reply mode is After hours only. Switch to Always when unpaused to reply now.`}
              </span>
              {!readOnly ? (
                <Button
                  type="button"
                  mode="secondary"
                  size="micro"
                  disabled={busy}
                  onClick={switchToAlwaysMode}
                >
                  {isKm ? "ឆ្លើយតប ២៤/៧" : "Reply 24/7"}
                </Button>
              ) : null}
            </div>
          ) : null}
        </section>

        <section className="flex flex-col gap-4">
          <div className="grid grid-cols-1 items-start gap-4 @md:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-2">
              <span
                id={modeLabelId}
                className={cn(
                  "text-body-small-medium text-text-primary",
                  isKm && "leading-relaxed"
                )}
              >
                {isKm ? "របៀបដំណើរការ" : "Reply mode"}
              </span>
              {renderModeDropdown({
                align: "start",
                labelledBy: modeLabelId,
                menuSize: 280,
              })}
              <p
                className={cn(
                  "min-h-4.5 text-body-mini-regular text-text-tertiary",
                  isKm && "leading-relaxed"
                )}
              >
                {isKm
                  ? "កំណត់ពេលណា AI ចាប់ផ្តើមឆ្លើយតប។"
                  : "When AI starts replying to customers."}
              </p>
            </div>

            <Input
              id="settings-ai-daily-cap"
              label={isKm ? "ដែនកំណត់ប្រចាំថ្ងៃ" : "Daily reply cap"}
              endLabel="ICT"
              aria-label="Daily reply cap"
              type="number"
              min={1}
              max={1000}
              step={1}
              hint={
                isKm
                  ? "ចន្លោះ ១ ដល់ ១,០០០ សារ/ថ្ងៃ"
                  : "1 to 1,000 automated replies per day."
              }
              value={dailyCapInput}
              disabled={busy}
              onChange={(event) => handleDailyCapChange(event.target.value)}
              onBlur={handleBlurSave}
              onKeyDown={handleInputKeyDown}
              inputClassName="font-mono tabular-nums"
              reserveFeedbackSpace
              error={Boolean(capError)}
              errorMessage={capError ?? undefined}
            />
          </div>

          {draft.mode === "after_hours_only" ? (
            <div
              role="group"
              aria-labelledby={hoursHeadingId}
              className="flex flex-col gap-2.5 rounded-xl bg-bg-secondary p-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span
                  id={hoursHeadingId}
                  className={cn(
                    "text-body-small-medium text-text-primary",
                    isKm && "leading-relaxed"
                  )}
                >
                  {isKm ? "ម៉ោងសកម្ម" : "Active hours"}
                </span>
                <span className="text-body-mini-regular text-text-tertiary">
                  Asia/Phnom_Penh (ICT, UTC+7)
                </span>
              </div>
              <div className="grid grid-cols-1 items-start gap-3 @sm:grid-cols-2">
                <Input
                  id="settings-ai-start-time"
                  label={isKm ? "ចាប់ផ្តើម" : "Start"}
                  endLabel="ICT"
                  aria-label="Active start time"
                  placeholder="18:00"
                  maxLength={5}
                  value={draft.activeStartTime}
                  disabled={busy}
                  onChange={(event) => handleStartTimeChange(event.target.value)}
                  onBlur={handleBlurSave}
                  onKeyDown={handleInputKeyDown}
                  inputClassName="font-mono tabular-nums"
                  reserveFeedbackSpace
                  error={Boolean(startError)}
                  errorMessage={startError ?? undefined}
                />
                <Input
                  id="settings-ai-end-time"
                  label={isKm ? "បញ្ចប់" : "End"}
                  endLabel="ICT"
                  aria-label="Active end time"
                  placeholder="08:00"
                  maxLength={5}
                  value={draft.activeEndTime}
                  disabled={busy}
                  onChange={(event) => handleEndTimeChange(event.target.value)}
                  onBlur={handleBlurSave}
                  onKeyDown={handleInputKeyDown}
                  inputClassName="font-mono tabular-nums"
                  reserveFeedbackSpace
                  error={Boolean(endError)}
                  errorMessage={endError ?? undefined}
                />
              </div>
            </div>
          ) : null}
        </section>

        <section className="flex flex-col gap-2">
          <Textarea
            id="settings-ai-policy-note"
            label={isKm ? "គោលការណ៍ និង FAQ ហាង" : "Store FAQ & policy note"}
            aria-label="Store FAQ and policy note"
            rows={4}
            maxLength={2000}
            placeholder={
              isKm
                ? "ឧទាហរណ៍៖ បើករៀងរាល់ថ្ងៃ 08:00–20:00 នៅបឹងកេងកង១។ ដឹកជញ្ជូនក្នុងភ្នំពេញ $1.50..."
                : "Open daily 08:00–20:00 in BKK1. Phnom Penh delivery is $1.50, free over $15..."
            }
            hint={
              isKm
                ? "ព័ត៌មានអំពីម៉ោងបើកហាង ថ្លៃដឹកជញ្ជូន និងការប្តូរទំនិញ។ គាំទ្រភាសាខ្មែរ និងអង់គ្លេស។"
                : "Hours, delivery rules, pickup address, or return policy. Supports Khmer and English."
            }
            value={draft.customPolicyNote}
            disabled={busy}
            onChange={(event) => handlePolicyNoteChange(event.target.value)}
            onBlur={handleBlurSave}
            contentClassName="leading-relaxed"
            endLabel={
              <span className="tabular-nums">
                {`${draft.customPolicyNote.length} / 2000`}
              </span>
            }
          />
          <p
            className={cn(
              "max-w-prose text-body-mini-regular text-text-tertiary",
              isKm && "leading-relaxed"
            )}
          >
            {footerCopy}
          </p>
        </section>
      </div>
    )
  }

  return (
    <SettingsGroup
      title={isKm ? "ការឆ្លើយតបស្វ័យប្រវត្តិ AI" : "AI auto-reply"}
      footer={footerCopy}
    >
      {rows}
    </SettingsGroup>
  )
}
