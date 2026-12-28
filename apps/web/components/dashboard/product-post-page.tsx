"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  CAPTION_GOALS,
  CAPTION_LANGUAGES,
  CAPTION_MAX_LENGTH,
  CAPTION_NOTE_MAX_LENGTH,
  CAPTION_TONES,
  type CaptionEditorDto,
  type CaptionGoal,
  type CaptionLanguage,
  type CaptionOptions,
  type CaptionTone,
  type PlannedPostDto,
} from "@hangbong/contracts"
import {
  RiArrowLeftLine,
  RiCalendarScheduleLine,
  RiFileCopyLine,
  RiSendPlane2Line,
  RiSparkling2Line,
} from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { LabeledField } from "@workspace/ui/components/base/input/labeled-field"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { cx } from "@workspace/ui/utils/cx"
import { BroadcastPreview } from "@/components/dashboard/broadcast-preview"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { SchedulePostModal } from "@/components/dashboard/schedule-post-modal"
import { ButtonNextLink, TextNextLink } from "@/components/ui/links"
import { useGenerateCaptions, useSaveCaptionDraft } from "@/hooks"
import { useLeaveGuard } from "@/hooks/use-leave-guard"
import { resolveClientAppOrigin } from "@/lib/app-url"
import { dayKey, NETWORK_LABELS } from "@/lib/content-calendar"
import type { ProductRecord } from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import { buildProductPostPreview } from "@/lib/product-post"
import { toast } from "@/lib/toast"

const GOAL_LABELS: Record<CaptionGoal, { en: string; km: string }> = {
  new_arrival: { en: "New arrival", km: "ទំនិញមកថ្មី" },
  promotion: { en: "Promotion", km: "ប្រូម៉ូសិន" },
  restock: { en: "Back in stock", km: "មានស្តុកវិញ" },
  clearance: { en: "Clearance", km: "លក់បញ្ចុះស្តុក" },
}
const LANGUAGE_LABELS: Record<CaptionLanguage, { en: string; km: string }> = {
  km: { en: "Khmer", km: "ខ្មែរ" },
  en: { en: "English", km: "អង់គ្លេស" },
  both: { en: "Both", km: "ទាំងពីរ" },
}
const TONE_LABELS: Record<CaptionTone, { en: string; km: string }> = {
  friendly: { en: "Friendly", km: "រួសរាយ" },
  polite: { en: "Polite", km: "គួរសម" },
  short: { en: "Short", km: "ខ្លី" },
}

function Section({
  title,
  description,
  isKm,
  children,
}: {
  title: string
  description?: string
  isKm: boolean
  children: React.ReactNode
}) {
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-2xl surface-card p-5">
      <div className="flex flex-col gap-0.5">
        <h2
          className={cx(
            "text-headline-medium text-text-primary",
            isKm && "leading-relaxed"
          )}
        >
          {title}
        </h2>
        {description ? (
          <p
            className={cx(
              "text-body-2-regular text-text-secondary",
              isKm && "leading-relaxed"
            )}
          >
            {description}
          </p>
        ) : null}
      </div>
      {children}
    </section>
  )
}

function ChoiceRow<T extends string>({
  label,
  options,
  labels,
  value,
  isKm,
  onChange,
}: {
  label: string
  options: readonly T[]
  labels: Record<T, { en: string; km: string }>
  value: T
  isKm: boolean
  onChange: (next: T) => void
}) {
  return (
    <LabeledField label={label}>
      {(labelId) => (
        <SegmentedControl
          aria-labelledby={labelId}
          className="self-start"
          selectedKeys={[value]}
          onSelectionChange={(keys) => {
            const next = options.find((option) => keys.has(option))
            if (next) onChange(next)
          }}
        >
          {options.map((option) => (
            <SegmentedControlItem key={option} id={option}>
              {isKm ? labels[option].km : labels[option].en}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      )}
    </LabeledField>
  )
}

export function ProductPostPage({
  product,
  editor,
  planned,
  initialDay,
  impersonationSessionId,
}: {
  product: ProductRecord
  editor: CaptionEditorDto
  /** The calendar post being changed. Without it, this is a new post. */
  planned: PlannedPostDto | null
  /** The calendar day that the seller chose. */
  initialDay: Date | null
  impersonationSessionId?: string
}) {
  const { activeStore, locale, postProductToChannel } = useHangBong()
  const isKm = locale === "km"
  const router = useRouter()
  const captionId = React.useId()
  const captionRef = React.useRef<HTMLTextAreaElement | null>(null)

  const [options, setOptions] = React.useState<CaptionOptions>({
    goal: planned?.goal ?? editor.draft?.goal ?? "new_arrival",
    language: editor.draft?.language ?? "km",
    tone: editor.draft?.tone ?? "friendly",
    note: editor.draft?.note ?? "",
  })
  const [caption, setCaption] = React.useState(
    planned?.caption ?? editor.draft?.caption ?? ""
  )
  // The caption as it was last saved or posted, to know if work would be lost.
  const [keptCaption, setKeptCaption] = React.useState(caption)
  const [suggestions, setSuggestions] = React.useState<string[]>([])
  const [remaining, setRemaining] = React.useState(editor.remainingToday)
  const [posting, setPosting] = React.useState(false)
  const [confirmPost, setConfirmPost] = React.useState(false)
  const [scheduling, setScheduling] = React.useState(false)

  const generate = useGenerateCaptions(activeStore.id, product.id)
  const saveDraft = useSaveCaptionDraft(activeStore.id, product.id)

  const text = caption.trim()
  const isDirty = text !== keptCaption.trim()
  const isTooLong = text.length > CAPTION_MAX_LENGTH
  const canUseCaption = text.length > 0 && !isTooLong
  const guard = useLeaveGuard(isDirty && text.length > 0)

  const productName = (isKm && product.nameKm) || product.name
  const photo = toSafeMediaUrl(product.imageUrl ?? product.galleryUrls?.[0])
  const preview = buildProductPostPreview({
    product,
    currency: activeStore.currency,
    caption,
    shopLink: `${resolveClientAppOrigin()}/s/${encodeURIComponent(activeStore.slug)}?product=${product.id}`,
  })

  const setupProblem = !activeStore.botConnected
    ? {
        text: isKm
          ? "ភ្ជាប់បូត Telegram ដើម្បីផុសទៅឆានែលរបស់អ្នក។"
          : "Connect your Telegram bot to post to your channel.",
        href: "/settings/channels",
        link: isKm ? "ភ្ជាប់កម្មវិធី" : "Connect Apps",
      }
    : !activeStore.telegramChannelId?.trim()
      ? {
          text: isKm
            ? "បន្ថែមឆានែល Telegram របស់អ្នក ដើម្បីផុសពីទីនេះ។"
            : "Add your Telegram channel to post from here.",
          href: "/settings/channels",
          link: isKm ? "បន្ថែមឆានែល" : "Add channel",
        }
      : null
  const channelProblem =
    setupProblem ??
    (product.active
      ? null
      : {
          text: isKm
            ? "ផលិតផលនេះជាសេចក្តីព្រាង។ ផ្សាយវាជាមុនសិន ទើបអាចផុសបាន។"
            : "This product is a draft. Publish it before posting.",
          href: `/dashboard/products/${product.id}`,
          link: isKm ? "បើកផលិតផល" : "Open product",
        })
  // Coming from the calendar, the next step is a time, not posting now.
  const fromCalendar = planned !== null || initialDay !== null

  const setOption = (patch: Partial<CaptionOptions>) =>
    setOptions((current) => ({ ...current, ...patch }))

  const handleGenerate = async () => {
    const result = await generate.mutate({ ...options, impersonationSessionId })
    if (!result.ok) {
      toast.warning(
        isKm
          ? result.status === 429
            ? "អស់ចំនួនសំណើសម្រាប់ថ្ងៃនេះហើយ។"
            : "មិនអាចសរសេរបានទេនៅពេលនេះ។ សូមព្យាយាមម្តងទៀត។"
          : result.message
      )
      return
    }
    setSuggestions(result.data.captions)
    setRemaining(result.data.remainingToday)
  }

  const applySuggestion = (next: string) => {
    const previous = caption
    setCaption(next)
    captionRef.current?.focus()
    if (previous.trim() && previous.trim() !== next && isDirty) {
      toast.info(isKm ? "បានជំនួសអត្ថបទ" : "Caption replaced", {
        action: {
          label: isKm ? "មិនធ្វើវិញ" : "Undo",
          onClick: () => setCaption(previous),
        },
      })
    }
  }

  const handleSave = async () => {
    const result = await saveDraft.mutate({
      ...options,
      caption: text,
      impersonationSessionId,
    })
    if (!result.ok) {
      toast.warning(isKm ? "មិនអាចរក្សាទុកសេចក្តីព្រាងបានទេ។" : result.message)
      return
    }
    setKeptCaption(text)
    toast.success(isKm ? "បានរក្សាទុកសេចក្តីព្រាង" : "Draft saved")
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(preview.copyText)
      toast.success(isKm ? "បានចម្លងការផុស" : "Post copied", {
        description: isKm
          ? "បិទភ្ជាប់វាក្នុង Facebook រួចបន្ថែមរូបភាពផលិតផល។"
          : "Paste it into Facebook and add the product photo.",
      })
    } catch {
      toast.warning(isKm ? "មិនអាចចម្លងបានទេ" : "Could not copy the post")
    }
  }

  const handlePost = async () => {
    setPosting(true)
    try {
      const posted = await postProductToChannel(product.id, {
        caption: text,
        goal: options.goal,
      })
      if (posted) {
        setKeptCaption(text)
        setConfirmPost(false)
      }
    } finally {
      setPosting(false)
    }
  }

  const handleScheduled = (post: PlannedPostDto) => {
    setScheduling(false)
    guard.bypass()
    const network = NETWORK_LABELS[post.network]
    toast.success(
      isKm
        ? post.network === "telegram"
          ? "បានកំណត់ពេលផុស"
          : `បានកំណត់ការរំលឹកសម្រាប់ ${network}`
        : post.network === "telegram"
          ? "Post scheduled"
          : `Reminder set for ${network}`
    )
    router.push(
      `/dashboard/calendar?date=${dayKey(new Date(post.scheduledAt))}`
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">
      <header className="flex flex-col gap-2">
        <ButtonNextLink
          variant="ghost"
          size="small"
          leadingIcon={RiArrowLeftLine}
          href={fromCalendar ? "/dashboard/calendar" : "/dashboard/products"}
          className="-ms-2 self-start"
        >
          {fromCalendar
            ? isKm
              ? "ប្រតិទិនផុស"
              : "Content calendar"
            : isKm
              ? "ផលិតផល"
              : "Products"}
        </ButtonNextLink>
        <h1
          className={cx(
            "min-w-0 text-title-1-medium text-text-primary",
            isKm && "leading-relaxed"
          )}
        >
          {planned
            ? isKm
              ? "កែការផុស"
              : "Edit post"
            : isKm
              ? "សរសេរការផុស"
              : "Write a post"}
        </h1>
        <p className="text-body-regular leading-relaxed wrap-break-word text-text-secondary">
          {productName}
        </p>
      </header>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Section
            isKm={isKm}
            title={isKm ? "ឱ្យ AI ជួយសរសេរ" : "Get ideas from AI"}
            description={
              isKm
                ? "AI ប្រើឈ្មោះ និងការពិពណ៌នាផលិតផលរបស់អ្នក។ សូមអានមុនពេលផុស។"
                : "AI uses your product's name and description. Read each caption before you post it."
            }
          >
            <Select
              label={isKm ? "គោលបំណង" : "Goal"}
              triggerClassName="w-full"
              popoverClassName="w-(--trigger-width)"
              selectedKey={options.goal}
              onSelectionChange={(key) => {
                const goal = CAPTION_GOALS.find((item) => item === key)
                if (goal) setOption({ goal })
              }}
            >
              {CAPTION_GOALS.map((goal) => {
                const label = isKm ? GOAL_LABELS[goal].km : GOAL_LABELS[goal].en
                return (
                  <SelectItem key={goal} id={goal} textValue={label}>
                    {label}
                  </SelectItem>
                )
              })}
            </Select>
            <div className="flex flex-wrap gap-x-6 gap-y-4">
              <ChoiceRow
                label={isKm ? "ភាសា" : "Language"}
                options={CAPTION_LANGUAGES}
                labels={LANGUAGE_LABELS}
                value={options.language}
                isKm={isKm}
                onChange={(language) => setOption({ language })}
              />
              <ChoiceRow
                label={isKm ? "របៀបសរសេរ" : "Tone"}
                options={CAPTION_TONES}
                labels={TONE_LABELS}
                value={options.tone}
                isKm={isKm}
                onChange={(tone) => setOption({ tone })}
              />
            </div>
            <Textarea
              label={isKm ? "អ្វីដែលត្រូវនិយាយ" : "Anything to mention"}
              rows={2}
              autoResize
              maxRows={6}
              maxLength={CAPTION_NOTE_MAX_LENGTH}
              value={options.note}
              onChange={(note) => setOption({ note })}
              placeholder={
                isKm
                  ? "ឧ. ទិញ 2 ថែម 1 រហូតដល់ថ្ងៃអាទិត្យ"
                  : "e.g. Buy 2 get 1 free until Sunday"
              }
              hint={
                isKm
                  ? "មិនចាំបាច់។ AI មិនបង្កើតការបញ្ចុះតម្លៃដោយខ្លួនឯងទេ ដូច្នេះសូមសរសេរវានៅទីនេះ។"
                  : "Optional. AI is told not to make up offers, so write yours here."
              }
            />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <LoadingButton
                type="button"
                variant={text ? "secondary" : "primary"}
                leadingIcon={RiSparkling2Line}
                isLoading={generate.pending}
                disabled={!editor.aiAvailable || remaining === 0}
                onClick={() => void handleGenerate()}
              >
                {suggestions.length > 0
                  ? isKm
                    ? "សរសេរ 3 ផ្សេងទៀត"
                    : "Write 3 more"
                  : isKm
                    ? "សរសេរ 3 អត្ថបទ"
                    : "Write 3 captions"}
              </LoadingButton>
              <p
                className={cx(
                  "text-body-2-regular text-text-secondary tabular-nums",
                  isKm && "leading-relaxed"
                )}
              >
                {!editor.aiAvailable
                  ? isKm
                    ? "AI មិនទាន់បានរៀបចំទេ។ អ្នកនៅតែអាចសរសេរដោយខ្លួនឯងបាន។"
                    : "AI isn't set up yet. You can still write your own caption."
                  : isKm
                    ? `នៅសល់ ${remaining} ដងថ្ងៃនេះ`
                    : `${remaining} of ${editor.dailyLimit} left today`}
              </p>
            </div>

            {generate.pending || suggestions.length > 0 ? (
              <ul
                aria-label={isKm ? "អត្ថបទពី AI" : "AI captions"}
                aria-busy={generate.pending}
                className="flex flex-col divide-y divide-separator-border border-t border-separator-border"
              >
                {generate.pending
                  ? [0, 1, 2].map((row) => (
                      <li key={row} className="flex flex-col gap-2 py-4">
                        <Skeleton className="h-4 w-full" />
                        <Skeleton className="h-4 w-4/5" />
                        <Skeleton className="h-4 w-2/5" />
                      </li>
                    ))
                  : suggestions.map((suggestion) => (
                      <li
                        key={suggestion}
                        className="flex min-w-0 flex-col items-start gap-3 py-4 last:pb-0"
                      >
                        <p className="max-w-full text-body-regular leading-relaxed wrap-break-word whitespace-pre-wrap text-text-primary">
                          {suggestion}
                        </p>
                        <Button
                          type="button"
                          variant="secondary"
                          size="small"
                          disabled={text === suggestion}
                          onClick={() => applySuggestion(suggestion)}
                        >
                          {text === suggestion
                            ? isKm
                              ? "កំពុងប្រើ"
                              : "In use"
                            : isKm
                              ? "ប្រើអត្ថបទនេះ"
                              : "Use this"}
                        </Button>
                      </li>
                    ))}
              </ul>
            ) : null}
          </Section>

          <Section
            isKm={isKm}
            title={isKm ? "ការផុសរបស់អ្នក" : "Your post"}
            description={
              isKm
                ? "តម្លៃ និងស្តុកត្រូវបានបន្ថែមខាងក្រោមដោយស្វ័យប្រវត្តិ។"
                : "The price and stock are added below it automatically."
            }
          >
            <LabeledField
              label={isKm ? "អត្ថបទ" : "Caption"}
              htmlFor={captionId}
              action={
                <span
                  className={cx(
                    "text-caption-1-regular tabular-nums",
                    isTooLong
                      ? "text-text-error-primary"
                      : "text-text-secondary"
                  )}
                >
                  {text.length}/{CAPTION_MAX_LENGTH}
                </span>
              }
            >
              {(labelId) => (
                <Textarea
                  id={captionId}
                  ref={captionRef}
                  aria-labelledby={labelId}
                  className="leading-relaxed"
                  rows={6}
                  autoResize
                  maxRows={18}
                  value={caption}
                  onChange={setCaption}
                  isInvalid={isTooLong}
                  validationBehavior="aria"
                  hint={
                    isTooLong
                      ? isKm
                        ? `សូមកាត់ឱ្យនៅត្រឹម ${CAPTION_MAX_LENGTH} តួអក្សរ។`
                        : `Shorten it to ${CAPTION_MAX_LENGTH} characters.`
                      : undefined
                  }
                  placeholder={
                    isKm
                      ? "សរសេរនៅទីនេះ ឬប្រើអត្ថបទពី AI"
                      : "Write here, or use a caption from AI"
                  }
                />
              )}
            </LabeledField>
            {planned ? null : (
              <LoadingButton
                type="button"
                variant="secondary"
                className="self-start"
                isLoading={saveDraft.pending}
                disabled={!canUseCaption || !isDirty}
                onClick={() => void handleSave()}
              >
                {isKm ? "រក្សាទុកសេចក្តីព្រាង" : "Save draft"}
              </LoadingButton>
            )}
          </Section>
        </div>

        <aside className="flex min-w-0 flex-col gap-4 rounded-2xl surface-card p-5 lg:sticky lg:top-6">
          <h2
            className={cx(
              "text-headline-medium text-text-primary",
              isKm && "leading-relaxed"
            )}
          >
            {isKm ? "មើលជាមុនក្នុង Telegram" : "Telegram preview"}
          </h2>
          <BroadcastPreview
            message={preview.telegramText}
            hasPhoto={Boolean(photo)}
            photoSrc={photo}
            buttonLabel={preview.buttonText}
            isKm={isKm}
          />
          <div className="flex flex-col gap-2">
            {fromCalendar ? null : (
              <Button
                type="button"
                leadingIcon={RiSendPlane2Line}
                disabled={!canUseCaption || channelProblem !== null}
                onClick={() => setConfirmPost(true)}
              >
                {isKm ? "ផុសទៅ Telegram" : "Post to Telegram"}
              </Button>
            )}
            <Button
              type="button"
              variant={fromCalendar ? "primary" : "secondary"}
              leadingIcon={RiCalendarScheduleLine}
              disabled={!canUseCaption}
              onClick={() => setScheduling(true)}
            >
              {planned
                ? isKm
                  ? "រក្សាទុក និងកំណត់ពេល"
                  : "Save and schedule"
                : isKm
                  ? "កំណត់ពេលផុស"
                  : "Schedule post"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              leadingIcon={RiFileCopyLine}
              disabled={!canUseCaption}
              onClick={() => void handleCopy()}
            >
              {isKm ? "ចម្លងសម្រាប់ Facebook" : "Copy for Facebook"}
            </Button>
          </div>
          {channelProblem && !fromCalendar ? (
            <p
              className={cx(
                "text-body-2-regular text-text-secondary",
                isKm && "leading-relaxed"
              )}
            >
              {channelProblem.text}{" "}
              <TextNextLink href={channelProblem.href}>
                {channelProblem.link}
              </TextNextLink>
            </p>
          ) : null}
        </aside>
      </div>

      {scheduling ? (
        <SchedulePostModal
          storeId={activeStore.id}
          productId={product.id}
          caption={text}
          goal={options.goal}
          planned={planned}
          initialDay={initialDay}
          channelProblem={setupProblem}
          isKm={isKm}
          impersonationSessionId={impersonationSessionId}
          onClose={() => setScheduling(false)}
          onSaved={handleScheduled}
        />
      ) : null}
      <ConfirmModal
        isOpen={confirmPost}
        onOpenChange={setConfirmPost}
        title={isKm ? "ផុសទៅ Telegram?" : "Post to Telegram?"}
        description={
          isKm
            ? `អ្នកតាមដាន ${activeStore.telegramChannelId} នឹងឃើញវាភ្លាមៗ។`
            : `Everyone following ${activeStore.telegramChannelId} will see it right away.`
        }
        confirmLabel={isKm ? "ផុស" : "Post"}
        cancelLabel={isKm ? "បោះបង់" : "Cancel"}
        isLoading={posting}
        onConfirm={() => void handlePost()}
      />
      <ConfirmModal
        isOpen={guard.isPrompting}
        onOpenChange={(open) => {
          if (!open) guard.stay()
        }}
        title={isKm ? "ចាកចេញដោយមិនរក្សាទុក?" : "Leave without saving?"}
        description={
          isKm
            ? "អត្ថបទដែលអ្នកបានកែនឹងបាត់បង់។"
            : "The caption you edited will be lost."
        }
        confirmLabel={isKm ? "ចាកចេញ" : "Leave"}
        cancelLabel={isKm ? "នៅបន្ត" : "Stay"}
        onConfirm={guard.leave}
      />
    </div>
  )
}
