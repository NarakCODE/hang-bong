"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import {
  CUSTOMER_LABEL_COLORS,
  type CustomerLabelColor,
  type CustomerLabelDto,
  type CustomerLabelPresetColor,
  type UpdateCustomerLabelBody,
} from "@hangbong/contracts"
import { Add01Icon, Delete02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@workspace/ui/components/ui/button"
import {
  ColorPicker,
  ColorWheel,
} from "@workspace/ui/components/ui/color-picker"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/ui/popover"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"
import { toast } from "@workspace/ui/components/ui/toast"
import { cssColorToHex, type HexColor } from "@workspace/ui/lib/color"
import { LabelDot } from "@/components/dashboard/customer-labels"
import { DashboardQueryError } from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { SettingsGroup } from "@/components/dashboard/settings-group"
import { containsKhmer } from "@/components/inbox/inbox-utils"
import {
  useCreateCustomerLabel,
  useCustomerLabels,
  useDeleteCustomerLabel,
  useUpdateCustomerLabel,
} from "@/hooks"
import {
  findLabelByName,
  isPresetLabelColor,
  MAX_LABEL_NAME_LENGTH,
  MAX_LABELS_PER_STORE,
  nextLabelColor,
  searchLabels,
} from "@/lib/customer-labels"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { cn } from "@/lib/utils"

/** Search only earns its space once the list no longer fits at a glance. */
const SEARCH_THRESHOLD = 8

const ROW_CLASS = "flex min-h-13 items-center gap-3 px-4 py-2 sm:px-5"

const COLOR_NAMES: Record<
  CustomerLabelPresetColor,
  { en: string; km: string }
> = {
  gray: { en: "Gray", km: "ប្រផេះ" },
  blue: { en: "Blue", km: "ខៀវ" },
  green: { en: "Green", km: "បៃតង" },
  amber: { en: "Amber", km: "លឿងទុំ" },
  red: { en: "Red", km: "ក្រហម" },
  purple: { en: "Purple", km: "ស្វាយ" },
}

const PICKER_LABELS_KM = {
  hex: "កូដពណ៌ HEX",
  saturation: "ភាពដិត",
  brightness: "ពន្លឺ",
  hue: "ពណ៌",
}

const SELECTED_SWATCH_CLASS =
  "ring-2 ring-text-primary ring-offset-2 ring-offset-bg-primary"

/**
 * The row's dot. Presets apply in one click; a custom color applies when the
 * popover closes, so a drag is one save. Escape discards it.
 */
function LabelColorButton({
  color,
  ariaLabel,
  isKm,
  onCommit,
  onOpenChange,
  onCloseAutoFocus,
}: {
  color: CustomerLabelColor
  ariaLabel: string
  isKm: boolean
  onCommit: (color: CustomerLabelColor) => void | Promise<unknown>
  onOpenChange?: (open: boolean) => void
  onCloseAutoFocus?: (event: Event) => void
}) {
  const contentRef = React.useRef<HTMLDivElement | null>(null)
  const [open, setOpen] = React.useState(false)
  const [showCustom, setShowCustom] = React.useState(false)
  const [startHex, setStartHex] = React.useState<HexColor>("#000000")
  const [draft, setDraft] = React.useState<CustomerLabelColor | null>(null)
  const shown = draft ?? color
  const custom = isPresetLabelColor(shown) ? undefined : shown

  const changeOpen = (nextOpen: boolean) => {
    setOpen(nextOpen)
    onOpenChange?.(nextOpen)
  }

  const commit = async (next: CustomerLabelColor | null) => {
    changeOpen(false)
    if (next === null || next === color) {
      setDraft(null)
      return
    }
    setDraft(next)
    await onCommit(next)
    // A newer pick may already be showing.
    setDraft((current) => (current === next ? null : current))
  }

  const toggleCustom = () => {
    if (!showCustom && !custom) {
      // Start from the preset as the current theme renders it.
      const dot = contentRef.current?.querySelector(
        '[aria-pressed="true"] [data-slot="label-dot"]'
      )
      const hex = dot && cssColorToHex(getComputedStyle(dot).backgroundColor)
      if (hex) setStartHex(hex)
    }
    setShowCustom(!showCustom)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          void commit(draft)
          return
        }
        setShowCustom(!isPresetLabelColor(color))
        changeOpen(true)
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          mode="ghost"
          size="icon-sm"
          aria-label={ariaLabel}
          // Keeps a name being typed focused until the popover takes over.
          onMouseDown={(event) => event.preventDefault()}
          className="-ml-2 shrink-0"
        >
          <LabelDot color={shown} className="size-2.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        ref={contentRef}
        align="start"
        sideOffset={4}
        collisionPadding={12}
        aria-label={isKm ? "ពណ៌ស្លាក" : "Label color"}
        className="w-64"
        onEscapeKeyDown={(event) => {
          event.preventDefault()
          void commit(null)
        }}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          // Focusing the hex field on touch would raise the keyboard.
          const useHexField =
            custom && !window.matchMedia("(pointer: coarse)").matches
          contentRef.current
            ?.querySelector<HTMLElement>(
              useHexField ? "input" : '[aria-pressed="true"]'
            )
            ?.focus()
        }}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <div className="flex items-center justify-between">
          {CUSTOMER_LABEL_COLORS.map((option) => (
            <Button
              key={option}
              type="button"
              mode="ghost"
              size="icon-sm"
              onClick={() => void commit(option)}
              aria-label={
                isKm ? COLOR_NAMES[option].km : COLOR_NAMES[option].en
              }
              aria-pressed={shown === option}
            >
              <LabelDot
                color={option}
                className={cn(
                  "size-3.5",
                  shown === option && SELECTED_SWATCH_CLASS
                )}
              />
            </Button>
          ))}
          <Button
            type="button"
            mode="ghost"
            size="icon-sm"
            onClick={toggleCustom}
            aria-label={isKm ? "ពណ៌ផ្ទាល់ខ្លួន" : "Custom color"}
            aria-pressed={Boolean(custom)}
            aria-expanded={showCustom}
          >
            <ColorWheel
              color={custom}
              className={cn("size-4", custom && SELECTED_SWATCH_CLASS)}
            />
          </Button>
        </div>
        {showCustom ? (
          <ColorPicker
            value={custom ?? startHex}
            onValueChange={setDraft}
            onSubmit={(hex) => void commit(hex)}
            labels={isKm ? PICKER_LABELS_KM : undefined}
          />
        ) : null}
      </PopoverContent>
    </Popover>
  )
}

type FinishReason = "enter" | "blur"

/** Name field that replaces the text in place. Enter or leaving it saves. */
function LabelNameInput({
  value,
  onChange,
  duplicate,
  readOnly = false,
  isKm,
  inputRef,
  errorId,
  ignoreBlur = false,
  onFinish,
  onCancel,
}: {
  value: string
  onChange: (value: string) => void
  duplicate: boolean
  readOnly?: boolean
  isKm: boolean
  inputRef: React.RefObject<HTMLInputElement | null>
  errorId: string
  ignoreBlur?: boolean
  onFinish: (reason: FinishReason) => void
  onCancel: () => void
}) {
  // Unmounting a focused field can fire blur, which would save twice.
  const doneRef = React.useRef(false)

  React.useEffect(() => {
    const input = inputRef.current
    if (!input) return
    input.focus()
    input.setSelectionRange(input.value.length, input.value.length)
  }, [inputRef])

  const finish = (reason: FinishReason) => {
    if (doneRef.current || duplicate) return
    doneRef.current = true
    onFinish(reason)
  }

  return (
    <Input
      ref={inputRef}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      readOnly={readOnly}
      maxLength={MAX_LABEL_NAME_LENGTH}
      placeholder={isKm ? "ឈ្មោះស្លាក" : "Label name"}
      aria-label={isKm ? "ឈ្មោះស្លាក" : "Label name"}
      aria-describedby={duplicate ? errorId : undefined}
      error={duplicate}
      enterKeyHint="done"
      onBlur={() => {
        // Switching browser tabs also blurs; keep editing in that case.
        if (ignoreBlur || !document.hasFocus()) return
        finish("blur")
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return
        if (event.key === "Enter") {
          event.preventDefault()
          finish("enter")
        } else if (event.key === "Escape" && !doneRef.current) {
          event.preventDefault()
          doneRef.current = true
          onCancel()
        }
      }}
    />
  )
}

function DuplicateNote({ id, isKm }: { id: string; isKm: boolean }) {
  return (
    <span
      id={id}
      role="alert"
      className="shrink-0 text-body-mini-regular text-red-emphasis"
    >
      {isKm ? "មានរួចហើយ" : "Already exists"}
    </span>
  )
}

function NewLabelRow({
  storeId,
  labels,
  initialName,
  isKm,
  onClose,
}: {
  storeId: string
  labels: readonly CustomerLabelDto[]
  initialName: string
  isKm: boolean
  onClose: (options: { focusButton: boolean }) => void
}) {
  const createLabel = useCreateCustomerLabel(storeId)
  const inputRef = React.useRef<HTMLInputElement | null>(null)
  const errorId = React.useId()
  const [name, setName] = React.useState(initialName)
  const [color, setColor] = React.useState<CustomerLabelColor>(() =>
    nextLabelColor(labels)
  )
  const [colorOpen, setColorOpen] = React.useState(false)
  // Changing it remounts the field, ready to retry after a failed save.
  const [attempt, setAttempt] = React.useState(0)
  const duplicate =
    !createLabel.pending && Boolean(findLabelByName(labels, name))

  const handleFinish = async (reason: FinishReason) => {
    const cleanName = name.trim()
    const focusButton = reason === "enter"
    if (!cleanName) {
      onClose({ focusButton })
      return
    }
    const result = await createLabel.mutate({ name: cleanName, color })
    if (!result.ok) {
      toast.error({
        heading: isKm ? "មិនអាចបង្កើតស្លាកបានទេ" : "Could not create label",
        description: result.message,
      })
      setAttempt((current) => current + 1)
      return
    }
    onClose({ focusButton })
    toast.success({
      heading: isKm ? `បានបង្កើតស្លាក “${cleanName}”` : `Created “${cleanName}”`,
    })
  }

  return (
    <div className={ROW_CLASS}>
      <LabelColorButton
        color={color}
        ariaLabel={isKm ? "ជ្រើសរើសពណ៌" : "Choose color"}
        isKm={isKm}
        onCommit={setColor}
        onOpenChange={setColorOpen}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          inputRef.current?.focus()
        }}
      />
      <div className="-ml-2 min-w-0 flex-1">
        <div className="max-w-72">
          <LabelNameInput
            key={attempt}
            value={name}
            onChange={setName}
            duplicate={duplicate}
            readOnly={createLabel.pending}
            isKm={isKm}
            inputRef={inputRef}
            errorId={errorId}
            ignoreBlur={colorOpen}
            onFinish={(reason) => void handleFinish(reason)}
            onCancel={() => onClose({ focusButton: true })}
          />
        </div>
      </div>
      {duplicate ? <DuplicateNote id={errorId} isKm={isKm} /> : null}
    </div>
  )
}

function LabelRow({
  storeId,
  label,
  labels,
  canEdit,
  isKm,
  onDelete,
}: {
  storeId: string
  label: CustomerLabelDto
  labels: readonly CustomerLabelDto[]
  canEdit: boolean
  isKm: boolean
  onDelete: (label: CustomerLabelDto) => void
}) {
  // One mutation per row, so quick edits to different labels never collide.
  const updateLabel = useUpdateCustomerLabel(storeId)
  const saveQueueRef = React.useRef<Promise<unknown>>(Promise.resolve())
  const inputRef = React.useRef<HTMLInputElement | null>(null)
  const nameButtonRef = React.useRef<HTMLButtonElement | null>(null)
  const errorId = React.useId()
  /** Text being edited, or null when the name is at rest. */
  const [draftName, setDraftName] = React.useState<string | null>(null)
  /** New name shown while it saves. */
  const [savingName, setSavingName] = React.useState<string | null>(null)

  const shownName = savingName ?? label.name
  const duplicate =
    draftName !== null && Boolean(findLabelByName(labels, draftName, label.id))

  const save = (patch: UpdateCustomerLabelBody): Promise<boolean> => {
    const run = saveQueueRef.current.then(async () => {
      const result = await updateLabel.mutate({ labelId: label.id, patch })
      if (!result.ok) {
        toast.error({
          heading: isKm ? "មិនអាចរក្សាទុកស្លាកបានទេ" : "Could not save label",
          description: result.message,
        })
      }
      return result.ok
    })
    saveQueueRef.current = run.catch(() => undefined)
    return run
  }

  const focusName = () =>
    window.requestAnimationFrame(() => nameButtonRef.current?.focus())

  const handleFinish = async (reason: FinishReason) => {
    const cleanName = draftName?.trim() ?? ""
    setDraftName(null)
    if (reason === "enter") focusName()
    if (!cleanName || cleanName === shownName) return
    setSavingName(cleanName)
    const saved = await save({ name: cleanName })
    setSavingName(null)
    if (!saved) {
      setDraftName(cleanName)
      return
    }
    // Moving to its new place in the list can drop focus from the row.
    if (reason === "enter" && document.activeElement === document.body) {
      focusName()
    }
  }

  const countText = customerCountText(label.customerCount, isKm)

  return (
    <div className={ROW_CLASS}>
      {canEdit ? (
        <LabelColorButton
          color={label.color}
          ariaLabel={
            isKm ? `ប្តូរពណ៌ ${shownName}` : `Change color of ${shownName}`
          }
          isKm={isKm}
          onCommit={(color) => save({ color })}
        />
      ) : (
        <LabelDot color={label.color} className="size-2.5" />
      )}
      {canEdit ? (
        <div className="-ml-2 min-w-0 flex-1">
          {draftName !== null ? (
            <div className="max-w-72">
              <LabelNameInput
                value={draftName}
                onChange={setDraftName}
                duplicate={duplicate}
                isKm={isKm}
                inputRef={inputRef}
                errorId={errorId}
                onFinish={(reason) => void handleFinish(reason)}
                onCancel={() => {
                  setDraftName(null)
                  focusName()
                }}
              />
            </div>
          ) : (
            <button
              ref={nameButtonRef}
              type="button"
              onClick={() => setDraftName(shownName)}
              aria-label={isKm ? `ប្តូរឈ្មោះ ${shownName}` : `Rename ${shownName}`}
              className={cn(
                "min-h-8 max-w-full cursor-text rounded-md border border-transparent px-3 text-left text-body-small-medium wrap-anywhere text-text-primary transition-none outline-none select-none hover:bg-control-hover focus-visible:ring-2 focus-visible:ring-ring",
                containsKhmer(shownName) && "leading-relaxed"
              )}
            >
              {shownName}
            </button>
          )}
        </div>
      ) : (
        <span
          className={cn(
            "ml-1.5 min-w-0 flex-1 text-body-small-medium wrap-anywhere text-text-primary",
            containsKhmer(shownName) && "leading-relaxed"
          )}
        >
          {shownName}
        </span>
      )}
      {duplicate ? (
        <DuplicateNote id={errorId} isKm={isKm} />
      ) : label.customerCount > 0 ? (
        <Link
          href={`/dashboard/customers?status=all&label=${label.id}`}
          aria-label={
            isKm
              ? `មើល${countText}ដែលមានស្លាក ${shownName}`
              : `View ${countText} labeled ${shownName}`
          }
          className="shrink-0 rounded-sm py-1 text-body-mini-regular text-text-secondary tabular-nums underline-offset-4 transition-colors duration-150 hover:text-text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {countText}
        </Link>
      ) : (
        <span className="shrink-0 text-body-mini-regular text-text-tertiary tabular-nums">
          {countText}
        </span>
      )}
      {canEdit ? (
        <Button
          type="button"
          mode="ghost"
          size="icon-sm"
          aria-label={isKm ? `លុបស្លាក ${shownName}` : `Delete ${shownName}`}
          onClick={() => onDelete(label)}
          className="-mr-1.5 shrink-0"
        >
          <HugeiconsIcon
            icon={Delete02Icon}
            strokeWidth={2}
            aria-hidden="true"
          />
        </Button>
      ) : null}
    </div>
  )
}

function customerCountText(count: number, isKm: boolean): string {
  if (isKm) return `អតិថិជន ${count} នាក់`
  return `${count} ${count === 1 ? "customer" : "customers"}`
}

export default function SettingsLabelsPageClient() {
  const { activeStore, role, locale } = useHangBong()
  const impersonation = useImpersonationSession()
  const isKm = locale === "km"
  const canEdit = !impersonation && hasStorePermission(role, "customers:edit")

  const labelsQuery = useCustomerLabels(activeStore.id, {
    impersonationSessionId: impersonation?.id,
  })
  const deleteLabel = useDeleteCustomerLabel(activeStore.id)
  const labels = labelsQuery.data ?? []

  // `?new=name` opens a new row, used by "Create label" on a customer.
  const pathname = usePathname()
  const requestedName = useSearchParams().get("new")

  const [search, setSearch] = React.useState("")
  // A number so each new label gets a fresh, focused row.
  const [createKey, setCreateKey] = React.useState<number | null>(
    requestedName === null ? null : 0
  )
  const [createName, setCreateName] = React.useState(
    requestedName?.slice(0, MAX_LABEL_NAME_LENGTH) ?? ""
  )
  const [deleteOpen, setDeleteOpen] = React.useState(false)
  // Kept after closing so the dialog text doesn't blank out as it animates away.
  const [deleteTarget, setDeleteTarget] =
    React.useState<CustomerLabelDto | null>(null)
  const newButtonRef = React.useRef<HTMLButtonElement | null>(null)

  const showSearch = labels.length >= SEARCH_THRESHOLD
  const activeSearch = showSearch ? search.trim() : ""
  const visibleLabels = searchLabels(labels, activeSearch)
  const atLimit = labels.length >= MAX_LABELS_PER_STORE
  // Waits for the list so the color and duplicate check are right.
  const creating =
    createKey !== null && canEdit && !atLimit && Boolean(labelsQuery.data)

  React.useEffect(() => {
    // Used once, so a refresh doesn't open the row again.
    if (requestedName !== null) window.history.replaceState(null, "", pathname)
  }, [requestedName, pathname])

  const openCreate = (name = "") => {
    setCreateName(name)
    setCreateKey((key) => (key ?? 0) + 1)
  }

  const closeCreate = (key: number, focusButton: boolean) => {
    // A slow save must not close a newer row.
    setCreateKey((current) => (current === key ? null : current))
    if (focusButton) {
      // With no labels, the button only mounts once the row is gone.
      window.requestAnimationFrame(() => newButtonRef.current?.focus())
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget || !canEdit) return
    const result = await deleteLabel.mutate({ labelId: deleteTarget.id })
    if (!result.ok) {
      toast.error({
        heading: isKm ? "មិនអាចលុបស្លាកបានទេ" : "Could not delete label",
        description: result.message,
      })
      return
    }
    setDeleteOpen(false)
    toast.success({
      heading: isKm
        ? `បានលុបស្លាក “${deleteTarget.name}”`
        : `Deleted “${deleteTarget.name}”`,
    })
  }

  const newLabelButton = (
    <Button
      ref={newButtonRef}
      type="button"
      mode="secondary"
      size="small"
      iconStart={
        <HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />
      }
      onClick={() => openCreate()}
    >
      {isKm ? "បន្ថែមស្លាក" : "New label"}
    </Button>
  )

  if (labelsQuery.error && !labelsQuery.data) {
    return (
      <DashboardQueryError
        title={isKm ? "មិនអាចផ្ទុកស្លាកបានទេ" : "Could not load labels"}
        message={labelsQuery.error.message}
        onRetry={() => void labelsQuery.refresh()}
        retrying={labelsQuery.refreshing}
      />
    )
  }

  const isEmpty = Boolean(labelsQuery.data) && labels.length === 0

  return (
    <div id="settings-labels" className="flex flex-col gap-4">
      <SettingsGroup
        description={
          <span className={cn(isKm && "leading-relaxed")}>
            {isKm
              ? "មានតែក្រុមការងាររបស់អ្នកទេដែលមើលឃើញស្លាក។ ប្រើវាដើម្បីច្រោះអតិថិជន និងជ្រើសរើសអ្នកទទួលសារជាក្រុម។"
              : "Private to your team. Use them to filter customers and target broadcasts."}
          </span>
        }
        action={canEdit && !isEmpty && !atLimit ? newLabelButton : null}
        footer={
          canEdit && atLimit
            ? isKm
              ? `អ្នកបានប្រើស្លាកអស់ចំនួន ${MAX_LABELS_PER_STORE} ហើយ។ សូមលុបស្លាកមួយ ដើម្បីបន្ថែមថ្មី។`
              : `You have all ${MAX_LABELS_PER_STORE} labels in use. Delete one to add another.`
            : undefined
        }
      >
        {showSearch ? (
          <div className="px-4 py-2.5 sm:px-5">
            <SearchField
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={isKm ? "ស្វែងរកស្លាក" : "Search labels"}
              aria-label={isKm ? "ស្វែងរកស្លាក" : "Search labels"}
              clearLabel={isKm ? "សម្អាតការស្វែងរក" : "Clear search"}
            />
          </div>
        ) : null}

        {creating ? (
          <NewLabelRow
            key={createKey}
            storeId={activeStore.id}
            labels={labels}
            initialName={createName}
            isKm={isKm}
            onClose={({ focusButton }) => closeCreate(createKey, focusButton)}
          />
        ) : null}

        {!labelsQuery.data ? (
          <SkeletonGroup
            label={isKm ? "កំពុងផ្ទុកស្លាក" : "Loading labels"}
            className="divide-y divide-border-gray"
          >
            {["72px", "104px", "88px", "120px"].map((width) => (
              <div key={width} className={ROW_CLASS}>
                <Skeleton width="10px" height="10px" className="rounded-full" />
                <div className="min-w-0 flex-1">
                  <SkeletonText
                    variant="text-body-small-medium"
                    width={width}
                  />
                </div>
                <SkeletonText variant="text-body-mini-regular" width="68px" />
              </div>
            ))}
          </SkeletonGroup>
        ) : isEmpty ? (
          creating ? null : (
            <div className="px-4 py-6 sm:px-5">
              <EmptyState
                size="inline"
                icon="tag"
                title={isKm ? "មិនទាន់មានស្លាកទេ" : "No labels yet"}
                description={
                  isKm
                    ? "ចាប់ផ្តើមជាមួយក្រុមដែលអ្នកស្គាល់ស្រាប់ ដូចជា VIP ឬលក់ដុំ។"
                    : "Start with groups you already know, like VIP or Wholesale."
                }
                action={canEdit ? newLabelButton : undefined}
              />
            </div>
          )
        ) : visibleLabels.length === 0 ? (
          <div className="px-4 py-6 sm:px-5">
            <EmptyState
              size="inline"
              icon="search"
              title={
                isKm
                  ? `រកមិនឃើញស្លាក “${activeSearch}”`
                  : `No labels match “${activeSearch}”`
              }
              action={
                canEdit && !atLimit && !creating ? (
                  <Button
                    type="button"
                    mode="secondary"
                    size="small"
                    onClick={() => {
                      openCreate(activeSearch.slice(0, MAX_LABEL_NAME_LENGTH))
                      setSearch("")
                    }}
                  >
                    {isKm ? "បង្កើតស្លាកនេះ" : "Create label"}
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          visibleLabels.map((label) => (
            <LabelRow
              key={label.id}
              storeId={activeStore.id}
              label={label}
              labels={labels}
              canEdit={canEdit}
              isKm={isKm}
              onDelete={(target) => {
                setDeleteTarget(target)
                setDeleteOpen(true)
              }}
            />
          ))
        )}
      </SettingsGroup>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        variant="destructive"
        title={
          isKm
            ? `លុបស្លាក “${deleteTarget?.name ?? ""}”?`
            : `Delete “${deleteTarget?.name ?? ""}”?`
        }
        description={
          deleteTarget && deleteTarget.customerCount > 0
            ? isKm
              ? `ស្លាកនេះនឹងត្រូវដកចេញពីអតិថិជន ${deleteTarget.customerCount} នាក់។ សកម្មភាពនេះមិនអាចត្រឡប់វិញបានទេ។`
              : `It will be removed from ${customerCountText(deleteTarget.customerCount, isKm)}. This can’t be undone.`
            : isKm
              ? "មិនមានអតិថិជនណាប្រើស្លាកនេះទេ។ សកម្មភាពនេះមិនអាចត្រឡប់វិញបានទេ។"
              : "No customers have this label. This can’t be undone."
        }
        confirmText={isKm ? "លុបស្លាក" : "Delete label"}
        cancelText={isKm ? "បោះបង់" : "Cancel"}
        isLoading={deleteLabel.pending}
        onCloseAutoFocus={(event) => {
          // After a delete, the button that opened this is gone.
          if (labels.some((label) => label.id === deleteTarget?.id)) return
          event.preventDefault()
          newButtonRef.current?.focus()
        }}
        onConfirm={() => void handleDelete()}
      />
    </div>
  )
}
