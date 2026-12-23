"use client"

import * as React from "react"
import type {
  CustomerLabelColor,
  CustomerLabelDto,
  CustomerLabelPresetColor,
} from "@hangbong/contracts"
import { RiAddLine } from "@remixicon/react"

import { SearchMenu } from "@workspace/ui/components/base/dropdown/search-menu"
import {
  Popover,
  PopoverTrigger,
} from "@workspace/ui/components/base/popover/popover"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { cx } from "@workspace/ui/utils/cx"
import { toast } from "@/lib/toast"
import { containsKhmer } from "@/components/inbox/inbox-utils"
import { useUpdateCustomer } from "@/hooks"
import {
  findLabelByName,
  isPresetLabelColor,
  MAX_LABEL_NAME_LENGTH,
  MAX_LABELS_PER_CUSTOMER,
  MAX_LABELS_PER_STORE,
  searchLabels,
  toggleLabelId,
} from "@/lib/customer-labels"
import type { Locale } from "@/lib/hangbong-types"

const LABEL_DOT_CLASS: Record<CustomerLabelPresetColor, string> = {
  gray: "bg-neutral-400",
  blue: "bg-accent-500",
  green: "bg-green-500",
  amber: "bg-yellow-500",
  red: "bg-red-500",
  purple: "bg-purple-500",
}

export function LabelDot({
  color,
  className,
}: {
  color: CustomerLabelColor
  className?: string
}) {
  const preset = isPresetLabelColor(color)
  return (
    <span
      aria-hidden="true"
      data-slot="label-dot"
      className={cx(
        "size-2 shrink-0 rounded-full",
        // The hairline keeps near-white and near-black custom colors visible.
        preset ? LABEL_DOT_CLASS[color] : "ring-1 ring-border-button-default",
        className
      )}
      style={preset ? undefined : { backgroundColor: color }}
    />
  )
}

/** Colored dot with neutral text, so labels never read as a payment status. */
export function CustomerLabelText({
  label,
  className,
}: {
  label: Pick<CustomerLabelDto, "name" | "color">
  className?: string
}) {
  return (
    <span className={cx("inline-flex min-w-0 items-center gap-1.5", className)}>
      <LabelDot color={label.color} />
      <span
        className={cx(
          "truncate",
          containsKhmer(label.name) && "leading-relaxed"
        )}
      >
        {label.name}
      </span>
    </span>
  )
}

export function CustomerLabelChip({
  label,
  className,
}: {
  label: Pick<CustomerLabelDto, "name" | "color">
  className?: string
}) {
  return (
    <CustomerLabelText
      label={label}
      className={cx(
        "max-w-full rounded-full border border-border-button-default px-2 py-0.5 text-body-2-regular text-text-secondary",
        className
      )}
    />
  )
}

type LabelSelectionInput = {
  storeId: string
  customerId: string
  labels: readonly CustomerLabelDto[]
  availableLabels: readonly CustomerLabelDto[]
  isKm: boolean
  impersonationSessionId?: string
}

/**
 * Edits show at once and save together when the menu closes, so a filtered row
 * can't leave the list halfway through a change.
 */
function useCustomerLabelSelection({
  storeId,
  customerId,
  labels,
  availableLabels,
  isKm,
  impersonationSessionId,
}: LabelSelectionInput) {
  const updateCustomer = useUpdateCustomer(storeId)
  const [draft, setDraft] = React.useState<{
    ids: string[]
    /** Set once saved. The draft gives way when newer labels replace these. */
    replaces?: readonly CustomerLabelDto[]
  } | null>(null)
  const unsavedIdsRef = React.useRef<string[] | null>(null)
  const savingRef = React.useRef<Promise<void> | null>(null)
  const labelsRef = React.useRef(labels)

  const savedIds = labels.map((label) => label.id)
  const showDraft =
    draft !== null && (!draft.replaces || draft.replaces === labels)
  const selectedIds = showDraft ? draft.ids : savedIds
  const selectedLabels = selectedIds.flatMap((id) => {
    const label =
      availableLabels.find((item) => item.id === id) ??
      labels.find((item) => item.id === id)
    return label ? [label] : []
  })

  const toggle = (labelId: string) => {
    const next = toggleLabelId(selectedIds, labelId)
    unsavedIdsRef.current = next
    setDraft({ ids: next })
  }

  // The API replaces the whole set, so saves run one at a time, newest last.
  const runSaves = async () => {
    let saved = false
    while (unsavedIdsRef.current) {
      const labelIds: string[] = unsavedIdsRef.current
      unsavedIdsRef.current = null
      const result = await updateCustomer.mutate({
        customerId,
        patch: { labelIds },
        impersonationSessionId,
      })
      saved = result.ok
      if (!result.ok) {
        toast.error(isKm ? "មិនអាចរក្សាទុកស្លាកបានទេ" : "Could not save labels", {
          description: result.message,
        })
      }
    }
    savingRef.current = null
    // The refreshed list renders a moment later; dropping the draft now would
    // flash the old labels.
    setDraft((current) =>
      saved && current ? { ...current, replaces: labelsRef.current } : null
    )
  }

  const save = (): Promise<void> => {
    if (savingRef.current) return savingRef.current
    const unsaved = unsavedIdsRef.current
    if (!unsaved) return Promise.resolve()
    const unchanged =
      unsaved.length === savedIds.length &&
      unsaved.every((id) => savedIds.includes(id))
    if (unchanged) {
      unsavedIdsRef.current = null
      setDraft(null)
      return Promise.resolve()
    }
    savingRef.current = runSaves()
    return savingRef.current
  }

  // Leaving the page or losing the row with the menu open still saves.
  const saveRef = React.useRef(save)
  React.useEffect(() => {
    saveRef.current = save
    labelsRef.current = labels
  })
  React.useEffect(() => () => void saveRef.current(), [])

  return { selectedIds, selectedLabels, toggle, save }
}

const CREATE_LABEL_ID = "create-label"

/** Searchable label menu. Creating a label happens in Settings. */
function CustomerLabelsMenu({
  children,
  selectedIds,
  availableLabels,
  isKm,
  onToggle,
  onSave,
  onCreateLabel,
}: {
  /** The trigger element. */
  children: React.ReactNode
  selectedIds: readonly string[]
  availableLabels: readonly CustomerLabelDto[]
  isKm: boolean
  onToggle: (labelId: string) => void
  onSave: () => Promise<void>
  onCreateLabel: (name?: string) => void
}) {
  const [open, setOpen] = React.useState(false)
  const [search, setSearch] = React.useState("")

  const trimmedSearch = search.trim()
  const matches = searchLabels(availableLabels, search)
  const customerFull = selectedIds.length >= MAX_LABELS_PER_CUSTOMER
  const storeFull = availableLabels.length >= MAX_LABELS_PER_STORE
  const newName =
    trimmedSearch && !findLabelByName(availableLabels, trimmedSearch)
      ? trimmedSearch
      : undefined

  const handleCreate = async () => {
    setOpen(false)
    // Leaving first could drop the refreshed list.
    await onSave()
    onCreateLabel(storeFull ? undefined : newName)
  }

  const note = customerFull
    ? isKm
      ? `អតិថិជនម្នាក់អាចមានស្លាកបានច្រើនបំផុត ${MAX_LABELS_PER_CUSTOMER}`
      : `A customer can have up to ${MAX_LABELS_PER_CUSTOMER} labels`
    : matches.length > 0
      ? null
      : trimmedSearch
        ? isKm
          ? "រកមិនឃើញស្លាកទេ"
          : "No matching labels"
        : isKm
          ? "មិនទាន់មានស្លាកទេ"
          : "No labels yet"

  const createLabel = storeFull
    ? isKm
      ? "គ្រប់គ្រងស្លាក"
      : "Manage labels"
    : newName
      ? isKm
        ? `បង្កើត “${newName}”`
        : `Create “${newName}”`
      : isKm
        ? "បង្កើតស្លាក"
        : "Create label"

  return (
    <PopoverTrigger
      isOpen={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (nextOpen) setSearch("")
        else void onSave()
      }}
    >
      {children}
      <Popover
        placement="bottom start"
        offset={4}
        aria-label={isKm ? "ស្លាក" : "Labels"}
        className="w-64 rounded-2xl p-1"
        dialogClassName="gap-1 p-0"
      >
        <SearchMenu
          aria-label={isKm ? "ស្លាក" : "Labels"}
          selectionMode="multiple"
          selectedIds={selectedIds}
          inputValue={search}
          onInputChange={setSearch}
          maxLength={MAX_LABEL_NAME_LENGTH}
          placeholder={isKm ? "ស្វែងរកស្លាក" : "Search labels"}
          clearLabel={isKm ? "សម្អាត" : "Clear search"}
          note={note}
          items={[
            ...availableLabels.map((label) => ({
              id: label.id,
              textValue: label.name,
              isDisabled: customerFull && !selectedIds.includes(label.id),
              content: (
                <>
                  <LabelDot color={label.color} />
                  <span className="min-w-0 flex-1 truncate text-body-medium">
                    {label.name}
                  </span>
                </>
              ),
            })),
            {
              id: CREATE_LABEL_ID,
              textValue: createLabel,
              isPinned: true,
              content: (
                <>
                  {storeFull ? null : (
                    <RiAddLine
                      aria-hidden="true"
                      className="size-4 shrink-0 text-foreground-icon-secondary"
                    />
                  )}
                  <span className="min-w-0 flex-1 truncate text-body-medium">
                    {createLabel}
                  </span>
                </>
              ),
            },
          ]}
          onAction={(id) => {
            if (id === CREATE_LABEL_ID) void handleCreate()
            else onToggle(id)
          }}
        />
      </Popover>
    </PopoverTrigger>
  )
}

type CustomerLabelsProps = {
  storeId: string
  customerId: string
  labels: readonly CustomerLabelDto[]
  availableLabels: readonly CustomerLabelDto[]
  canEdit: boolean
  locale: Locale
  impersonationSessionId?: string
  onCreateLabel: (name?: string) => void
}

const MAX_ROW_LABELS = 2

/** A customer's labels in a list row. The whole cell opens the label menu. */
export function CustomerLabelsCell({
  customerName,
  alwaysShowAdd = false,
  canEdit,
  locale,
  onCreateLabel,
  ...input
}: CustomerLabelsProps & {
  customerName: string
  /** Shows "Add label" at rest instead of only on row hover. */
  alwaysShowAdd?: boolean
}) {
  const isKm = locale === "km"
  const { selectedIds, selectedLabels, toggle, save } =
    useCustomerLabelSelection({ ...input, isKm })

  const chips = (
    <>
      {selectedLabels.slice(0, MAX_ROW_LABELS).map((label, index) => (
        <CustomerLabelChip
          key={label.id}
          label={label}
          // The last chip gives way first, so a short name isn't cut to "V…".
          className={
            index === 0 && selectedLabels.length > 1
              ? "max-w-3/5 shrink-0"
              : undefined
          }
        />
      ))}
      {selectedLabels.length > MAX_ROW_LABELS ? (
        <span className="shrink-0 text-body-2-regular text-text-tertiary tabular-nums">
          +{selectedLabels.length - MAX_ROW_LABELS}
        </span>
      ) : null}
    </>
  )

  if (!canEdit) {
    if (selectedLabels.length > 0) {
      return <div className="flex min-w-0 items-center gap-1">{chips}</div>
    }
    return alwaysShowAdd ? null : (
      <span className="text-body-regular text-text-tertiary">—</span>
    )
  }

  const names = selectedLabels.map((label) => label.name).join(", ")

  return (
    <CustomerLabelsMenu
      selectedIds={selectedIds}
      availableLabels={input.availableLabels}
      isKm={isKm}
      onToggle={toggle}
      onSave={save}
      onCreateLabel={onCreateLabel}
    >
      <button
        type="button"
        aria-label={
          names
            ? isKm
              ? `ស្លាករបស់ ${customerName}៖ ${names}`
              : `Labels for ${customerName}: ${names}`
            : isKm
              ? `បន្ថែមស្លាកឱ្យ ${customerName}`
              : `Add label to ${customerName}`
        }
        className="group/labels relative z-10 -mx-1.5 flex min-h-8 w-[calc(100%+0.75rem)] min-w-0 cursor-pointer items-center gap-1 rounded-md px-1.5 text-left transition-none outline-none hover:bg-background-secondary-default focus-visible:ring-2 focus-visible:ring-border-focus-ring"
      >
        {selectedLabels.length > 0 ? (
          chips
        ) : (
          <>
            {alwaysShowAdd ? null : (
              <span className="text-body-regular text-text-tertiary group-hover/row:hidden group-focus-visible/labels:hidden group-aria-expanded/labels:hidden pointer-coarse:hidden">
                —
              </span>
            )}
            <span
              className={cx(
                "items-center gap-1 text-body-2-regular text-text-secondary",
                alwaysShowAdd
                  ? "inline-flex"
                  : "hidden group-hover/row:inline-flex group-focus-visible/labels:inline-flex group-data-[state=open]/labels:inline-flex pointer-coarse:inline-flex"
              )}
            >
              <RiAddLine aria-hidden="true" className="size-3.5" />
              {isKm ? "បន្ថែមស្លាក" : "Add label"}
            </span>
          </>
        )}
      </button>
    </CustomerLabelsMenu>
  )
}

/**
 * A customer's labels in the detail panel. Mount with `key={customerId}` so a
 * pending save never leaks to another customer.
 */
export function CustomerLabelsField({
  canEdit,
  locale,
  onCreateLabel,
  ...input
}: CustomerLabelsProps) {
  const isKm = locale === "km"
  const { selectedIds, selectedLabels, toggle, save } =
    useCustomerLabelSelection({ ...input, isKm })

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-body-2-medium text-text-secondary">
        {isKm ? "ស្លាក" : "Labels"}
      </span>
      <div className="flex min-h-7 flex-wrap items-center gap-1.5">
        {selectedLabels.map((label) => (
          <CustomerLabelChip key={label.id} label={label} />
        ))}
        {canEdit ? (
          <CustomerLabelsMenu
            selectedIds={selectedIds}
            availableLabels={input.availableLabels}
            isKm={isKm}
            onToggle={toggle}
            onSave={save}
            onCreateLabel={onCreateLabel}
          >
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiAddLine}
              type="button"
            >
              {isKm ? "បន្ថែមស្លាក" : "Add label"}
            </Button>
          </CustomerLabelsMenu>
        ) : selectedLabels.length === 0 ? (
          <span className="text-body-regular text-text-tertiary">
            {isKm ? "គ្មានស្លាក" : "No labels"}
          </span>
        ) : null}
      </div>
    </div>
  )
}
