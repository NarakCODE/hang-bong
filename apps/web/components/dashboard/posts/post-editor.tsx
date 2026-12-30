"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  CAPTION_GOALS,
  CAPTION_LANGUAGES,
  CAPTION_MAX_LENGTH,
  CAPTION_NOTE_MAX_LENGTH,
  CAPTION_TONES,
  type CaptionDraftListDto,
  type CaptionGoal,
  type CaptionLanguage,
  type CaptionOptions,
  type CaptionTone,
  type PlannedPostDto,
  type StoreCaptionDraftDto,
} from "@hangbong/contracts"
import {
  RiArrowLeftLine,
  RiCheckLine,
  RiLinkM,
  RiReplyLine,
  RiSparkling2Line,
} from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Input } from "@workspace/ui/components/base/input/input"
import { LabeledField } from "@workspace/ui/components/base/input/labeled-field"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { cx } from "@workspace/ui/utils/cx"
import { BroadcastPreview } from "@/components/dashboard/broadcast-preview"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  PostThumb,
  productPhoto,
} from "@/components/dashboard/posts/post-parts"
import {
  PostProductField,
  ProductFacts,
} from "@/components/dashboard/posts/post-product-field"
import {
  PostScheduleFields,
  scheduleTime,
  timeProblem,
  toSchedule,
  type PostSchedule,
} from "@/components/dashboard/posts/post-schedule"
import { useDraftAutosave } from "@/components/dashboard/posts/use-draft-autosave"
import { ButtonNextLink, TextNextLink } from "@/components/ui/links"
import {
  useContentCalendar,
  useGenerateCaptions,
  useRecordPostedPost,
  useRefreshCalendar,
  useSavePlannedPost,
} from "@/hooks"
import { useLeaveGuard } from "@/hooks/use-leave-guard"
import {
  defaultPostTime,
  findRepeat,
  formatPostDateTime,
  mergeCalendar,
  NETWORK_LABELS,
  repeatRange,
} from "@/lib/content-calendar"
import { autoReplyPostRuleHref } from "@/lib/auto-replies"
import {
  postsHref,
  storeProductLink,
  storeTrackedPostLink,
} from "@/lib/posts"
import { buildProductPostPreview, productPickerInfo } from "@/lib/product-post"
import { toast } from "@/lib/toast"

type Bilingual = { en: string; km: string }

const GOAL_LABELS: Record<CaptionGoal, Bilingual> = {
  new_arrival: { en: "New arrival", km: "ទំនិញមកថ្មី" },
  promotion: { en: "Promotion", km: "ប្រូម៉ូសិន" },
  restock: { en: "Back in stock", km: "មានស្តុកវិញ" },
  clearance: { en: "Clearance", km: "លក់បញ្ចុះស្តុក" },
}
const LANGUAGE_LABELS: Record<CaptionLanguage, Bilingual> = {
  km: { en: "Khmer", km: "ខ្មែរ" },
  en: { en: "English", km: "អង់គ្លេស" },
  both: { en: "Both", km: "ទាំងពីរ" },
}
const TONE_LABELS: Record<CaptionTone, Bilingual> = {
  friendly: { en: "Friendly", km: "រួសរាយ" },
  polite: { en: "Polite", km: "គួរសម" },
  short: { en: "Short", km: "ខ្លី" },
}
const DEFAULT_OPTIONS: CaptionOptions = {
  goal: "new_arrival",
  language: "km",
  tone: "friendly",
  note: "",
}

function optionsOf(draft: CaptionOptions): CaptionOptions {
  const { goal, language, tone, note } = draft
  return { goal, language, tone, note }
}

const CARD = "flex min-w-0 flex-col gap-4 rounded-2xl surface-card p-4 sm:p-5"

function Heading({
  isKm,
  children,
}: {
  isKm: boolean
  children: React.ReactNode
}) {
  return (
    <h2
      className={cx(
        "text-headline-medium text-text-primary",
        isKm && "leading-relaxed"
      )}
    >
      {children}
    </h2>
  )
}

function Notice({
  isKm,
  children,
}: {
  isKm: boolean
  children: React.ReactNode
}) {
  return (
    <div
      role="status"
      className={cx(
        "rounded-xl bg-status-yellow-background px-3 py-2.5 text-body-2-regular text-status-yellow-text",
        isKm && "leading-relaxed"
      )}
    >
      {children}
    </div>
  )
}

function OptionSelect<T extends string>({
  label,
  options,
  labels,
  value,
  isKm,
  className,
  onChange,
}: {
  label: string
  options: readonly T[]
  labels: Record<T, Bilingual>
  value: T
  isKm: boolean
  className?: string
  onChange: (next: T) => void
}) {
  return (
    <Select
      label={label}
      className={cx("w-full min-w-0", className)}
      triggerClassName="w-full"
      popoverClassName="w-(--trigger-width)"
      selectedKey={value}
      onSelectionChange={(key) => {
        const next = options.find((option) => option === key)
        if (next) onChange(next)
      }}
    >
      {options.map((option) => {
        const text = labels[option][isKm ? "km" : "en"]
        return (
          <SelectItem key={option} id={option} textValue={text}>
            {text}
          </SelectItem>
        )
      })}
    </Select>
  )
}

export type PostEditorStart = {
  productId: string
  /** The post on the calendar that is being changed. */
  planned: PlannedPostDto | null
  /** The product's draft, when the page opens it. */
  draft: StoreCaptionDraftDto | null
  /** The text of an older post that is used again. */
  copiedCaption: string
  /** The calendar day that the seller pressed. */
  day: Date | null
}

/** Writes a post for a product, then sends it out or plans it. */
export function PostEditor({
  start,
  draftList,
  impersonationSessionId,
}: {
  /** Read once, when the page opens. */
  start: PostEditorStart
  draftList: CaptionDraftListDto
  impersonationSessionId?: string
}) {
  const { activeStore, locale, products, postProductToChannel } = useHangBong()
  const isKm = locale === "km"
  const router = useRouter()
  const { planned } = start

  const [productId, setProductId] = React.useState(start.productId)
  const product = products.find((item) => item.id === productId) ?? null
  const [options, setOptions] = React.useState<CaptionOptions>(() =>
    planned
      ? { ...DEFAULT_OPTIONS, goal: planned.goal ?? DEFAULT_OPTIONS.goal }
      : optionsOf(start.draft ?? DEFAULT_OPTIONS)
  )
  const [caption, setCaption] = React.useState(
    planned?.caption ?? start.draft?.caption ?? start.copiedCaption
  )
  const [now, setNow] = React.useState(() => new Date())
  const [firstSchedule] = React.useState<PostSchedule>(() => {
    const kept = planned ? new Date(planned.scheduledAt) : null
    return toSchedule(
      planned?.network ?? "telegram",
      planned || start.day ? "later" : "now",
      kept && kept > now ? kept : defaultPostTime(start.day, now)
    )
  })
  const [schedule, setSchedule] = React.useState(firstSchedule)
  const [externalPostId, setExternalPostId] = React.useState(
    planned?.externalPostId ?? ""
  )
  const { network } = schedule
  const isLater = schedule.timing === "later"

  const [hasTried, setHasTried] = React.useState(false)
  const [hasAskedAi, setHasAskedAi] = React.useState(false)
  const [hasCopied, setHasCopied] = React.useState(false)
  const [confirmsPost, setConfirmsPost] = React.useState(false)
  const [isFinishing, setIsFinishing] = React.useState(false)
  const [remaining, setRemaining] = React.useState(draftList.remainingToday)
  const captionId = React.useId()
  const productRef = React.useRef<HTMLElement | null>(null)

  const generate = useGenerateCaptions(activeStore.id)
  const savePlanned = useSavePlannedPost(activeStore.id, impersonationSessionId)
  const recordPosted = useRecordPostedPost(
    activeStore.id,
    impersonationSessionId
  )
  const refreshCalendar = useRefreshCalendar(
    activeStore.id,
    impersonationSessionId
  )

  const text = caption.trim()
  const isTooLong = text.length > CAPTION_MAX_LENGTH
  const autosave = useDraftAutosave({
    storeId: activeStore.id,
    draft: { ...options, note: options.note.trim(), caption: text },
    product,
    drafts: draftList.drafts,
    initialDraftProductId: start.draft?.productId ?? "",
    isReady: !planned && text.length > 0 && !isTooLong,
    impersonationSessionId,
  })
  const { otherDraft } = autosave

  const isPlannedChanged =
    planned !== null &&
    (text !== planned.caption ||
      options.goal !== (planned.goal ?? DEFAULT_OPTIONS.goal) ||
      schedule !== firstSchedule ||
      (externalPostId.trim() || null) !== (planned.externalPostId ?? null))
  const guard = useLeaveGuard(
    planned
      ? isPlannedChanged
      : text.length > 0 &&
          autosave.isChanged &&
          (!autosave.canSave || autosave.status === "failed")
  )

  const name = NETWORK_LABELS[network]
  const at = scheduleTime(schedule)
  const timeError = isLater ? timeProblem(at, now, isKm) : null
  const isSoldOut =
    product !== null &&
    productPickerInfo(product, activeStore.currency).available === 0
  const postsNow = network === "telegram" && !isLater
  const isCopy = network !== "telegram" && !isLater

  const productError = !product
    ? hasTried
      ? isKm
        ? "សូមជ្រើសផលិតផល។"
        : "Choose a product."
      : hasAskedAi
        ? isKm
          ? "សូមជ្រើសផលិតផលជាមុនសិន ដើម្បីឱ្យ AI ដឹងថាត្រូវសរសេរអំពីអ្វី។"
          : "Choose a product first, so AI knows what to write about."
        : null
    : hasTried && postsNow && !product.active
      ? isKm
        ? "ផលិតផលនេះមិនទាន់ផ្សាយទេ។ សូមផ្សាយវាជាមុនសិន ឬជ្រើសពេលក្រោយ។"
        : "This product is not published. Publish it, or choose Later."
      : hasTried && postsNow && isSoldOut
        ? isKm
          ? "អស់ស្តុក។ សូមបន្ថែមស្តុក ឬជ្រើសពេលក្រោយ។"
          : "Out of stock. Restock it, or choose Later."
        : null
  const captionError = isTooLong
    ? isKm
      ? `សូមកាត់ឱ្យនៅត្រឹម ${CAPTION_MAX_LENGTH} តួអក្សរ។`
      : `Shorten it to ${CAPTION_MAX_LENGTH} characters.`
    : hasTried && !text
      ? isKm
        ? "សូមសរសេរអត្ថបទ។"
        : "Write a caption."
      : null
  const channelProblem =
    network !== "telegram"
      ? null
      : !activeStore.botConnected
        ? {
            text: isKm
              ? "ភ្ជាប់បូត Telegram ដើម្បីផុសទៅឆានែលរបស់អ្នក។"
              : "Connect your Telegram bot to post to your channel.",
            link: isKm ? "ភ្ជាប់កម្មវិធី" : "Connect Apps",
          }
        : !activeStore.telegramChannelId?.trim()
          ? {
              text: isKm
                ? "បន្ថែមឆានែល Telegram របស់អ្នក ដើម្បីផុសពីទីនេះ។"
                : "Add your Telegram channel to post from here.",
              link: isKm ? "បន្ថែមឆានែល" : "Add channel",
            }
          : null
  const firstProblem =
    productError ?? captionError ?? timeError ?? channelProblem?.text ?? null

  const goesOutAt = isLater && at ? at : now
  const nearby = useContentCalendar(activeStore.id, repeatRange(goesOutAt), {
    impersonationSessionId,
    enabled: product !== null,
  })
  const repeat =
    product && nearby.data
      ? findRepeat(mergeCalendar(nearby.data), {
          productId: product.id,
          network,
          at: goesOutAt,
          ignorePlannedId: planned?.id,
        })
      : null

  const shopLink = product
    ? planned?.trackingToken
      ? storeTrackedPostLink(activeStore.slug, planned.trackingToken)
      : storeProductLink(activeStore.slug, product.id)
    : ""
  const preview = product
    ? buildProductPostPreview({
        product,
        currency: activeStore.currency,
        caption,
        shopLink,
      })
    : null

  const setOption = (patch: Partial<CaptionOptions>) =>
    setOptions((current) => ({ ...current, ...patch }))

  // Scrolling closes an open list, so it scrolls first and focuses after.
  const focusProduct = () => {
    productRef.current?.scrollIntoView({ block: "nearest" })
    window.setTimeout(() => {
      productRef.current?.querySelector("input")?.focus({ preventScroll: true })
    }, 120)
  }

  const openDraft = (draft: StoreCaptionDraftDto) => {
    const opened = optionsOf(draft)
    setCaption(draft.caption)
    setOptions(opened)
    autosave.adopt({ ...opened, caption: draft.caption }, draft.productId)
    toast.info(
      isKm
        ? "បានបើកសេចក្តីព្រាងដែលអ្នកមានស្រាប់"
        : "Opened the draft you already have"
    )
  }

  const handleProduct = (id: string) => {
    setProductId(id)
    setHasCopied(false)
    const draft = draftList.drafts.find((item) => item.productId === id)
    if (draft && !text) openDraft(draft)
  }

  const handleGenerate = async () => {
    if (!product) {
      setHasAskedAi(true)
      focusProduct()
      return
    }
    const before = caption
    const result = await generate.mutate({
      ...options,
      note: options.note.trim(),
      productId: product.id,
      impersonationSessionId,
    })
    if (!result.ok) {
      if (result.status === 429) setRemaining(0)
      toast.warning(
        isKm
          ? result.status === 429
            ? "អស់ចំនួនសំណើសម្រាប់ថ្ងៃនេះហើយ។"
            : "មិនអាចសរសេរបានទេនៅពេលនេះ។ សូមព្យាយាមម្តងទៀត។"
          : result.message
      )
      return
    }
    setCaption(result.data.captions[0]!)
    setHasCopied(false)
    setRemaining(result.data.remainingToday)
    if (before.trim()) {
      toast.info(isKm ? "បានជំនួសអត្ថបទ" : "Caption replaced", {
        action: {
          label: isKm ? "មិនធ្វើវិញ" : "Undo",
          onClick: () => setCaption(before),
        },
      })
    }
  }

  /** The post is out or planned: its draft goes, and the page moves on. */
  const leaveTo = async (href: string) => {
    if (!planned) await autosave.finish()
    guard.bypass()
    router.push(href)
  }

  const handlePlan = async (scheduledAt: Date) => {
    const result = await savePlanned.mutate({
      postId: planned?.id,
      productId,
      network,
      caption: text,
      goal: options.goal,
      scheduledAt: scheduledAt.toISOString(),
      externalPostId: externalPostId.trim() || null,
      impersonationSessionId,
    })
    if (!result.ok) {
      toast.warning(
        isKm ? "មិនអាចរក្សាទុកការផុសបានទេ។ សូមព្យាយាមម្តងទៀត។" : result.message
      )
      return
    }
    toast.success(
      isKm
        ? network === "telegram"
          ? "បានកំណត់ពេលផុស"
          : `បានកំណត់ការរំលឹកសម្រាប់ ${name}`
        : network === "telegram"
          ? "Post scheduled"
          : `Reminder set for ${name}`,
      { description: formatPostDateTime(scheduledAt, isKm) }
    )
    await leaveTo(postsHref("calendar", scheduledAt))
  }

  const handleTelegram = async () => {
    const posted = await postProductToChannel(productId, {
      caption: text,
      goal: options.goal,
    })
    if (!posted) return
    setConfirmsPost(false)
    refreshCalendar()
    await leaveTo(postsHref("posted"))
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(preview?.copyText ?? text)
      setHasCopied(true)
      toast.success(isKm ? "បានចម្លងការផុស" : "Post copied", {
        description: isKm
          ? `បិទភ្ជាប់វាក្នុង ${name} រួចបន្ថែមរូបភាព។ បន្ទាប់មក ចុច «បានផុសហើយ»។`
          : `Paste it into ${name} and add the photo. Then mark it as posted.`,
      })
    } catch {
      toast.warning(isKm ? "មិនអាចចម្លងបានទេ" : "Could not copy the post")
    }
  }

  const handleMarkPosted = async () => {
    if (network === "telegram") return
    const result = await recordPosted.mutate({
      productId,
      network,
      caption: text,
      goal: options.goal,
      externalPostId: externalPostId.trim() || null,
      impersonationSessionId,
    })
    if (!result.ok) {
      toast.warning(isKm ? "មិនអាចរក្សាទុកបានទេ" : result.message)
      return
    }
    toast.success(isKm ? "បានកត់ត្រាថាបានផុស" : "Marked as posted")
    await leaveTo(postsHref("posted"))
  }

  const finishWith = async (work: () => Promise<void>) => {
    setIsFinishing(true)
    try {
      await work()
    } finally {
      setIsFinishing(false)
    }
  }

  const handleSubmit = () => {
    const pressedAt = new Date()
    setHasTried(true)
    setNow(pressedAt)
    if (!product || (postsNow && (!product.active || isSoldOut))) {
      focusProduct()
      return
    }
    if (!text || isTooLong) {
      document.getElementById(captionId)?.focus()
      return
    }
    if (channelProblem) return
    if (isLater) {
      if (at && !timeProblem(at, pressedAt, isKm)) {
        void finishWith(() => handlePlan(at))
      }
      return
    }
    if (postsNow) setConfirmsPost(true)
    else void (hasCopied ? finishWith(handleMarkPosted) : handleCopy())
  }

  const submitLabel = planned
    ? isKm
      ? "រក្សាទុកការកែប្រែ"
      : "Save changes"
    : isLater
      ? network === "telegram"
        ? isKm
          ? "កំណត់ពេលផុស"
          : "Schedule post"
        : isKm
          ? "កំណត់ការរំលឹក"
          : "Set reminder"
      : isCopy
        ? hasCopied
          ? isKm
            ? "បានផុសហើយ"
            : "Mark as posted"
          : isKm
            ? `ចម្លងសម្រាប់ ${name}`
            : `Copy for ${name}`
        : isKm
          ? "ផុសទៅ Telegram"
          : "Post to Telegram"

  const saveStatus = planned ? (
    isKm ? (
      "ការកែប្រែមានប្រសិទ្ធភាពពេលអ្នករក្សាទុក"
    ) : (
      "Changes apply when you save"
    )
  ) : !product ? (
    isKm ? (
      "ជ្រើសផលិតផល ដើម្បីរក្សាទុកជាសេចក្តីព្រាង"
    ) : (
      "Choose a product to save this as a draft"
    )
  ) : autosave.hasFailed ? (
    <>
      {isKm ? "មិនបានរក្សាទុក" : "Not saved"}
      <Button
        variant="link"
        size="small"
        onClick={() => void autosave.saveNow()}
      >
        {isKm ? "ព្យាយាមម្តងទៀត" : "Try again"}
      </Button>
    </>
  ) : otherDraft ? (
    isKm ? (
      "មិនទាន់រក្សាទុក"
    ) : (
      "Not saved yet"
    )
  ) : autosave.status === "saving" ? (
    isKm ? (
      "កំពុងរក្សាទុក…"
    ) : (
      "Saving…"
    )
  ) : autosave.status === "saved" ? (
    <>
      <RiCheckLine className="size-4 shrink-0" aria-hidden />
      {isKm ? "បានរក្សាទុកក្នុងសេចក្តីព្រាង" : "Saved in Drafts"}
    </>
  ) : isKm ? (
    "រក្សាទុកជាសេចក្តីព្រាងពេលអ្នកសរសេរ"
  ) : (
    "Saves to Drafts as you write"
  )
  const productName = product ? (isKm && product.nameKm) || product.name : ""
  const photo = productPhoto(product ?? undefined)

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-4 md:p-6">
      <header className="flex flex-col gap-2">
        <ButtonNextLink
          variant="ghost"
          size="small"
          leadingIcon={RiArrowLeftLine}
          href={postsHref(planned || start.day ? "calendar" : "drafts")}
          className="-ms-2 self-start"
        >
          {isKm ? "ការផុស" : "Posts"}
        </ButtonNextLink>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h1
            className={cx(
              "text-title-1-medium text-text-primary",
              isKm && "leading-relaxed"
            )}
          >
            {planned
              ? isKm
                ? "កែការផុស"
                : "Edit post"
              : isKm
                ? "ការផុសថ្មី"
                : "New post"}
          </h1>
          <p
            role="status"
            className={cx(
              "flex min-h-8 items-center gap-1 text-body-2-regular text-text-secondary",
              isKm && "leading-relaxed"
            )}
          >
            {saveStatus}
          </p>
        </div>
      </header>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)]">
        <div className="flex min-w-0 flex-col gap-5">
          {planned && product ? (
            <section
              aria-label={isKm ? "ផលិតផល" : "Product"}
              className="flex items-center gap-3 rounded-2xl surface-card p-3"
            >
              <PostThumb src={photo} className="size-12" />
              <div
                className={cx(
                  "flex min-w-0 flex-1 flex-col",
                  isKm && "*:leading-relaxed"
                )}
              >
                <p className="truncate text-body-medium text-text-primary">
                  {productName}
                </p>
                <p className="text-body-2-regular text-text-secondary tabular-nums">
                  <ProductFacts
                    product={product}
                    currency={activeStore.currency}
                    isKm={isKm}
                  />
                </p>
              </div>
            </section>
          ) : (
            <section
              ref={productRef}
              aria-label={isKm ? "ផលិតផល" : "Product"}
              className={cx(CARD, "scroll-mt-20")}
            >
              <PostProductField
                products={products}
                currency={activeStore.currency}
                drafts={draftList.drafts}
                ownProductId={autosave.ownProductId}
                value={product}
                error={productError}
                isDisabled={generate.pending || isFinishing}
                isKm={isKm}
                onChange={handleProduct}
              />
              {otherDraft ? (
                <Notice isKm={isKm}>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p>
                      {isKm
                        ? `${productName} មានសេចក្តីព្រាងរួចហើយ។ ផលិតផលមួយរក្សាទុកសេចក្តីព្រាងបានតែមួយ។`
                        : `${productName} already has a draft. A product keeps one draft at a time.`}
                    </p>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="small"
                        onClick={() => openDraft(otherDraft)}
                      >
                        {isKm ? "បើកសេចក្តីព្រាងនោះ" : "Open that draft"}
                      </Button>
                      <Button
                        variant="secondary"
                        size="small"
                        disabled={!text || isTooLong}
                        onClick={() => void autosave.saveNow()}
                      >
                        {isKm ? "ជំនួសវា" : "Replace it"}
                      </Button>
                    </div>
                  </div>
                </Notice>
              ) : null}
            </section>
          )}

          <section className={CARD}>
            <Heading isKm={isKm}>{isKm ? "អត្ថបទ" : "Caption"}</Heading>
            <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
              <OptionSelect
                label={isKm ? "គោលបំណង" : "Goal"}
                options={CAPTION_GOALS}
                labels={GOAL_LABELS}
                value={options.goal}
                isKm={isKm}
                className="max-sm:col-span-2"
                onChange={(goal) => setOption({ goal })}
              />
              <OptionSelect
                label={isKm ? "ភាសា" : "Language"}
                options={CAPTION_LANGUAGES}
                labels={LANGUAGE_LABELS}
                value={options.language}
                isKm={isKm}
                onChange={(language) => setOption({ language })}
              />
              <OptionSelect
                label={isKm ? "របៀបសរសេរ" : "Tone"}
                options={CAPTION_TONES}
                labels={TONE_LABELS}
                value={options.tone}
                isKm={isKm}
                onChange={(tone) => setOption({ tone })}
              />
            </div>
            <Input
              label={isKm ? "អ្វីដែលត្រូវនិយាយ" : "Anything to mention"}
              hint={
                isKm
                  ? "មិនចាំបាច់។ AI មិនបង្កើតការបញ្ចុះតម្លៃដោយខ្លួនឯងទេ ដូច្នេះសូមសរសេរវានៅទីនេះ។"
                  : "Optional. AI is told not to make up offers, so write yours here."
              }
              placeholder={
                isKm
                  ? "ឧ. ទិញ 2 ថែម 1 រហូតដល់ថ្ងៃអាទិត្យ"
                  : "e.g. Buy 2 get 1 free until Sunday"
              }
              maxLength={CAPTION_NOTE_MAX_LENGTH}
              value={options.note}
              onChange={(note) => setOption({ note })}
            />
            <LabeledField
              label={isKm ? "ពាក្យរបស់អ្នក" : "Your words"}
              htmlFor={captionId}
            >
              {(labelId) => (
                <>
                  <div className="relative">
                    <Textarea
                      id={captionId}
                      aria-labelledby={labelId}
                      aria-describedby={`${captionId}-hint`}
                      className="leading-relaxed"
                      // Grows by itself. `autoResize` empties the field while
                      // it measures, and the page jumps under the pointer.
                      fieldClassName="pb-13 [&_textarea]:field-sizing-content [&_textarea]:max-h-96 [&_textarea]:min-h-28"
                      rows={5}
                      resize="none"
                      value={caption}
                      onChange={(next) => {
                        setCaption(next)
                        setHasCopied(false)
                      }}
                      isReadOnly={generate.pending}
                      isInvalid={captionError !== null}
                      validationBehavior="aria"
                      placeholder={
                        isKm
                          ? "សរសេរនៅទីនេះ ឬឱ្យ AI សរសេរ"
                          : "Write here, or let AI write it"
                      }
                    />
                    <div className="pointer-events-none absolute inset-x-2 bottom-2 flex items-center gap-2.5">
                      <LoadingButton
                        type="button"
                        variant="secondary"
                        size="small"
                        className="pointer-events-auto shrink-0"
                        leadingIcon={RiSparkling2Line}
                        isLoading={generate.pending}
                        disabled={!draftList.aiAvailable || remaining === 0}
                        onClick={() => void handleGenerate()}
                      >
                        {text
                          ? isKm
                            ? "សរសេរឡើងវិញដោយ AI"
                            : "Rewrite with AI"
                          : isKm
                            ? "សរសេរដោយ AI"
                            : "Write with AI"}
                      </LoadingButton>
                      <span
                        className={cx(
                          "min-w-0 truncate text-caption-1-regular text-text-secondary tabular-nums",
                          isKm && "leading-relaxed"
                        )}
                      >
                        {!draftList.aiAvailable ? (
                          isKm ? (
                            "មិនទាន់រៀបចំ"
                          ) : (
                            "Not set up yet"
                          )
                        ) : isKm ? (
                          <>
                            <span className="max-sm:hidden">នៅសល់ </span>
                            {remaining} ដង
                          </>
                        ) : (
                          <>
                            {remaining} left
                            <span className="max-sm:hidden"> today</span>
                          </>
                        )}
                      </span>
                      <span
                        className={cx(
                          "ms-auto shrink-0 pe-1 text-caption-1-regular tabular-nums",
                          isTooLong
                            ? "text-text-error-primary"
                            : "text-text-secondary"
                        )}
                      >
                        {text.length}/{CAPTION_MAX_LENGTH}
                      </span>
                    </div>
                  </div>
                  <p
                    id={`${captionId}-hint`}
                    className={cx(
                      "text-caption-1-medium",
                      captionError
                        ? "text-text-error-primary"
                        : "text-text-secondary",
                      isKm && "leading-relaxed"
                    )}
                  >
                    {captionError ??
                      (isKm
                        ? "តម្លៃ និងស្តុកត្រូវបានបន្ថែមខាងក្រោមដោយស្វ័យប្រវត្តិ។"
                        : "The price and stock are added below it automatically.")}
                  </p>
                </>
              )}
            </LabeledField>
          </section>

          <section className={CARD}>
            <Heading isKm={isKm}>
              {isKm ? "ទីកន្លែង និងពេលវេលា" : "Where and when"}
            </Heading>
            <PostScheduleFields
              value={schedule}
              onChange={(next) => {
                if (next.network !== network) setHasCopied(false)
                setSchedule(next)
                setNow(new Date())
              }}
              timeError={timeError}
              isPlanned={planned !== null}
              isKm={isKm}
            />
            {network !== "telegram" ? (
              <Input
                label={
                  isKm
                    ? "លេខសម្គាល់ការផុសខាងក្រៅ (FB / IG)"
                    : "FB / IG Post ID"
                }
                hint={
                  isKm
                    ? "មិនចាំបាច់ · ភ្ជាប់មតិ និងការឆ្លើយតបស្វ័យប្រវត្តិទៅការផុសនេះ"
                    : "Optional · Links comments and per-post auto-replies to this post"
                }
                placeholder={
                  isKm ? "ឧ. 1234567890_9876543210" : "e.g. 1234567890_9876543210"
                }
                maxLength={128}
                value={externalPostId}
                onChange={setExternalPostId}
              />
            ) : null}
            {channelProblem ? (
              <Notice isKm={isKm}>
                {channelProblem.text}{" "}
                <TextNextLink href="/settings/channels">
                  {channelProblem.link}
                </TextNextLink>
              </Notice>
            ) : null}
            {product && isLater && (isSoldOut || !product.active) ? (
              <Notice isKm={isKm}>
                {!product.active
                  ? isKm
                    ? `${productName} មិនទាន់ផ្សាយទេ។ សូមផ្សាយវា មុនពេលផុស។`
                    : `${productName} is not published. Publish it before this post goes out.`
                  : isKm
                    ? `${productName} អស់ស្តុក។ សូមបន្ថែមស្តុក មុនពេលផុស។`
                    : `${productName} is out of stock. Restock it before this post goes out.`}
              </Notice>
            ) : null}
            {repeat ? (
              <Notice isKm={isKm}>
                {isKm
                  ? `ផលិតផលនេះមានការផុសលើ ${name} នៅ ${formatPostDateTime(repeat.at, true)} រួចហើយ។`
                  : `This product already has a ${name} post on ${formatPostDateTime(repeat.at, false)}.`}
              </Notice>
            ) : null}
          </section>
        </div>

        <aside
          className={cx(CARD, "lg:sticky lg:top-5")}
          aria-label={isKm ? "មើលជាមុន" : "Preview"}
        >
          <Heading isKm={isKm}>
            {network === "telegram"
              ? isKm
                ? "មើលជាមុនក្នុង Telegram"
                : "Telegram preview"
              : isKm
                ? `អត្ថបទសម្រាប់ ${name}`
                : `Text for ${name}`}
          </Heading>
          <BroadcastPreview
            message={
              !text
                ? ""
                : !preview
                  ? text
                  : network === "telegram"
                    ? preview.telegramText
                    : preview.copyText
            }
            hasPhoto={photo !== null}
            photoSrc={photo}
            buttonLabel={
              network === "telegram" && preview ? preview.buttonText : null
            }
            isKm={isKm}
          />
          <LoadingButton
            type="button"
            className="w-full"
            isLoading={isFinishing && !confirmsPost}
            disabled={generate.pending}
            onClick={handleSubmit}
          >
            {submitLabel}
          </LoadingButton>
          {planned?.trackingToken ? (
            <Button
              type="button"
              variant="secondary"
              size="small"
              className="w-full"
              leadingIcon={RiLinkM}
              onClick={async () => {
                const url = storeTrackedPostLink(
                  activeStore.slug,
                  planned.trackingToken
                )
                try {
                  await navigator.clipboard.writeText(url)
                  toast.success(
                    isKm ? "បានចម្លងតំណតាមដាន" : "Tracked link copied",
                    { description: url }
                  )
                } catch {
                  toast.warning(
                    isKm ? "មិនអាចចម្លងតំណបានទេ" : "Could not copy link"
                  )
                }
              }}
            >
              {isKm ? "ចម្លងតំណតាមដាន" : "Copy tracked link"}
            </Button>
          ) : null}
          {planned ? (
            <ButtonNextLink
              variant="secondary"
              size="small"
              className="w-full"
              leadingIcon={RiReplyLine}
              href={autoReplyPostRuleHref({
                plannedPostId: planned.id,
                externalPostId:
                  externalPostId.trim() || planned.externalPostId || null,
              })}
            >
              {isKm ? "កំណត់ការឆ្លើយតបការផុស" : "Set post auto-reply"}
            </ButtonNextLink>
          ) : null}
          {hasTried && firstProblem ? (
            <p
              role="alert"
              className={cx(
                "text-center text-body-2-regular text-text-error-primary",
                isKm && "leading-relaxed"
              )}
            >
              {firstProblem}
            </p>
          ) : null}
        </aside>
      </div>

      <ConfirmModal
        isOpen={confirmsPost}
        onOpenChange={setConfirmsPost}
        title={isKm ? "ផុសទៅឆានែលឥឡូវនេះ?" : "Post to your channel now?"}
        description={
          isKm
            ? `អ្នកតាមដាន ${activeStore.telegramChannelId} នឹងឃើញវាភ្លាមៗ។`
            : `Everyone following ${activeStore.telegramChannelId} will see it right away.`
        }
        confirmLabel={isKm ? "ផុសឥឡូវនេះ" : "Post now"}
        cancelLabel={isKm ? "បោះបង់" : "Cancel"}
        isLoading={isFinishing}
        onConfirm={() => void finishWith(handleTelegram)}
      />
      <ConfirmModal
        isOpen={guard.isPrompting}
        variant="danger"
        onOpenChange={(open) => {
          if (!open) guard.stay()
        }}
        title={isKm ? "ចាកចេញដោយមិនរក្សាទុក?" : "Leave without saving?"}
        description={
          planned || product
            ? !planned && otherDraft
              ? isKm
                ? "ការផុសនេះមិនបានរក្សាទុកទេ ព្រោះផលិតផលមានសេចក្តីព្រាងផ្សេងរួចហើយ។"
                : "This post isn't saved, because the product already has another draft."
              : isKm
                ? "ការកែប្រែរបស់អ្នកនឹងបាត់បង់។"
                : "Your changes will be lost."
            : isKm
              ? "ការផុសនេះមិនទាន់មានផលិតផលទេ ដូច្នេះមិនអាចរក្សាទុកជាសេចក្តីព្រាងបានទេ។"
              : "This post has no product yet, so it can't be kept as a draft."
        }
        confirmLabel={isKm ? "ចាកចេញ" : "Leave"}
        cancelLabel={isKm ? "សរសេរបន្ត" : "Keep writing"}
        onConfirm={guard.leave}
      />
    </div>
  )
}
