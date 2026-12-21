"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  CUSTOMER_LABEL_COLORS,
  formatMinor,
  type CustomerDetailDto,
  type CustomerLabelColor,
  type CustomerLabelDto,
  type CustomerStatusFilter,
  type CustomerSummaryDto,
} from "@hangbong/contracts"
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  CheckIcon,
  MegaphoneIcon,
  MessageSquareIcon,
  PlusIcon,
  TagIcon,
  Trash2Icon,
} from "lucide-react"

import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Dialog } from "@workspace/ui/components/ui/dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { Pagination } from "@workspace/ui/components/ui/pagination"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import { Separator } from "@workspace/ui/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui/components/ui/sheet"
import { Skeleton, SkeletonText } from "@workspace/ui/components/ui/skeleton"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import {
  DashboardInlineError,
  DashboardListSkeleton,
  DashboardQueryError,
} from "@/components/dashboard/dashboard-skeletons"
import { ConnectTelegramBotDialog } from "@/components/dashboard/connect-telegram-bot-dialog"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { ChannelBadge } from "@/components/inbox/channel-badge"
import {
  containsKhmer,
  formatCustomerName,
  formatInboxRelativeTime,
  formatTelegramHandle,
  safeCustomerAvatar,
} from "@/components/inbox/inbox-utils"
import {
  useCreateCustomerLabel,
  useCustomerDetail,
  useCustomerLabels,
  useCustomers,
  useDeleteCustomerLabel,
  useUpdateCustomer,
} from "@/hooks"
import {
  hasStorePermission,
  type Currency,
  type Locale,
} from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { cn } from "@/lib/utils"

const PAGE_SIZE_OPTIONS = [10, 20, 50] as const

const ORDER_PAYMENT_BADGE: Record<string, { label: string; type: BadgeType }> =
  {
    paid: { label: "Paid", type: "green" },
    awaiting_verification: { label: "Awaiting slip", type: "amber" },
    partially_paid: { label: "Partially paid", type: "amber" },
    partially_refunded: { label: "Partial refund", type: "amber" },
    unpaid: { label: "Unpaid", type: "gray" },
    refunded: { label: "Refunded", type: "gray" },
    expired: { label: "Expired", type: "gray" },
    rejected: { label: "Rejected", type: "red" },
    failed: { label: "Failed", type: "red" },
  }

function resolveDisplayName(customer: CustomerSummaryDto): string {
  const tg =
    customer.primaryChannel?.provider === "telegram"
      ? customer.primaryChannel
      : customer.channels.find((channel) => channel.provider === "telegram")
  const parsedTgId = tg ? Number(tg.externalUserId) : Number.NaN
  const formatted = formatCustomerName({
    firstName: customer.firstName,
    lastName: customer.lastName,
    telegramUsername: tg?.username ?? null,
    telegramUserId: Number.isSafeInteger(parsedTgId) ? parsedTgId : null,
  })
  if (formatted !== "Customer") return formatted
  const fallbackDisplay = customer.primaryChannel?.displayName?.trim()
  if (fallbackDisplay) return fallbackDisplay
  if (customer.primaryChannel?.externalUserId) {
    return `Customer ${customer.primaryChannel.externalUserId}`
  }
  return "Customer"
}

function formatSpentTotals(
  customer: Pick<
    CustomerSummaryDto,
    "totalSpentUsdMinor" | "totalSpentKhrMinor"
  >,
  currency: Currency
): string {
  const hasUsd = customer.totalSpentUsdMinor > 0
  const hasKhr = customer.totalSpentKhrMinor > 0
  if (hasUsd && hasKhr) {
    return `${formatMinor(customer.totalSpentUsdMinor, "USD")} · ${formatMinor(customer.totalSpentKhrMinor, "KHR")}`
  }
  if (hasKhr) return formatMinor(customer.totalSpentKhrMinor, "KHR")
  if (hasUsd) return formatMinor(customer.totalSpentUsdMinor, "USD")
  return formatMinor(0, currency)
}

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—"
  const ts = Date.parse(iso)
  if (Number.isNaN(ts)) return "—"
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

const LABEL_SWATCH_CLASS: Record<CustomerLabelColor, string> = {
  gray: "border border-border-gray bg-bg-tertiary",
  blue: "bg-blue-base",
  green: "bg-green-base",
  amber: "bg-amber-base",
  red: "bg-red-base",
  purple: "bg-purple-base",
}

const LABEL_CHIP_CLASS: Record<CustomerLabelColor, string> = {
  gray: "border-border-gray bg-bg-tertiary text-text-secondary",
  blue: "border-blue-border bg-blue-muted-fill text-blue-emphasis",
  green: "border-green-border bg-green-muted-fill text-green-emphasis",
  amber: "border-amber-border bg-amber-muted-fill text-amber-emphasis",
  red: "border-red-border bg-red-muted-fill text-red-emphasis",
  purple: "border-purple-border bg-purple-muted-fill text-purple-emphasis",
}

function ManageLabelsDialog({
  storeId,
  open,
  onOpenChange,
  labels,
  canEdit,
  impersonationSessionId,
}: {
  storeId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  labels: readonly CustomerLabelDto[]
  canEdit: boolean
  impersonationSessionId?: string
}) {
  const createLabel = useCreateCustomerLabel(storeId)
  const deleteLabel = useDeleteCustomerLabel(storeId)
  const [name, setName] = React.useState("")
  const [color, setColor] = React.useState<CustomerLabelColor>("blue")

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault()
    const clean = name.trim()
    if (!clean || !canEdit || createLabel.pending) return
    const result = await createLabel.mutate({
      name: clean,
      color,
      impersonationSessionId,
    })
    if (!result.ok) {
      toast.error({
        heading: "Could not create label",
        description: result.message,
      })
      return
    }
    setName("")
    toast.success({ heading: `Created label "${result.data.name}"` })
  }

  const handleDelete = async (label: CustomerLabelDto) => {
    if (!canEdit || deleteLabel.pending) return
    const result = await deleteLabel.mutate({
      labelId: label.id,
      impersonationSessionId,
    })
    if (!result.ok) {
      toast.error({
        heading: "Could not delete label",
        description: result.message,
      })
      return
    }
    toast.success({ heading: `Deleted label "${label.name}"` })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content
        variant="structured"
        size="md"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
      >
        <Dialog.Header>
          <div className="flex items-start justify-between gap-3">
            <Dialog.Title>Customer labels</Dialog.Title>
            <Dialog.CloseButton />
          </div>
          <Dialog.Description>
            Tag customers to filter your directory and target Telegram
            broadcasts.
          </Dialog.Description>
        </Dialog.Header>
        <Dialog.Body className="flex flex-col gap-6">
          {canEdit ? (
            <form onSubmit={handleCreate} className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <Input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Label name (e.g. VIP, Wholesale)"
                  maxLength={40}
                  className="min-w-0 flex-1"
                />
                <Button
                  type="submit"
                  mode="primary"
                  className="shrink-0"
                  disabled={!name.trim()}
                  loading={{ isLoading: createLabel.pending }}
                  iconStart={<PlusIcon aria-hidden="true" />}
                >
                  Add
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1">
                  {CUSTOMER_LABEL_COLORS.map((candidate) => {
                    const selected = color === candidate
                    return (
                      <Button
                        key={candidate}
                        type="button"
                        mode="ghost"
                        size="icon-xs"
                        onClick={() => setColor(candidate)}
                        aria-label={`Select ${candidate} color`}
                        aria-pressed={selected}
                        className="shrink-0"
                      >
                        <span
                          className={cn(
                            "size-4 shrink-0 rounded-full",
                            LABEL_SWATCH_CLASS[candidate],
                            selected &&
                              "ring-2 ring-text-primary ring-offset-2 ring-offset-bg-primary"
                          )}
                        />
                      </Button>
                    )
                  })}
                </div>
                <span className="text-body-mini-regular text-text-secondary capitalize">
                  {color}
                </span>
              </div>
            </form>
          ) : null}

          {labels.length === 0 ? (
            <p className="text-body-small-regular text-text-tertiary">
              No labels yet. Create your first customer label above.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {labels.map((label) => (
                <div key={label.id} className="flex items-start gap-3">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span
                      className={cn(
                        "inline-flex w-fit max-w-full rounded-full border px-1.5 py-0.5 text-body-mini-medium",
                        LABEL_CHIP_CLASS[label.color]
                      )}
                    >
                      <span className="min-w-0 wrap-break-word">{label.name}</span>
                    </span>
                    <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                      {label.customerCount}{" "}
                      {label.customerCount === 1 ? "customer" : "customers"}
                    </span>
                  </div>
                  {canEdit ? (
                    <Button
                      type="button"
                      mode="destructive"
                      size="icon-xs"
                      className="shrink-0"
                      aria-label={`Delete label ${label.name}`}
                      disabled={deleteLabel.pending}
                      onClick={() => void handleDelete(label)}
                    >
                      <Trash2Icon aria-hidden="true" />
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </Dialog.Body>
      </Dialog.Content>
    </Dialog>
  )
}

function CustomerDetailSheet({
  storeId,
  initialCustomer,
  open,
  onOpenChange,
  canEdit,
  availableLabels,
  onOpenManageLabels,
  currency,
  locale,
  impersonationSessionId,
}: {
  storeId: string
  initialCustomer: CustomerSummaryDto | null
  open: boolean
  onOpenChange: (open: boolean) => void
  canEdit: boolean
  availableLabels: readonly CustomerLabelDto[]
  onOpenManageLabels: () => void
  currency: Currency
  locale: Locale
  impersonationSessionId?: string
}) {
  const customerId = initialCustomer?.id
  const detailQuery = useCustomerDetail(
    storeId,
    open ? customerId : undefined,
    {
      enabled: open && Boolean(storeId && customerId),
      impersonationSessionId,
    }
  )
  const updateCustomer = useUpdateCustomer(storeId)
  const detail: CustomerSummaryDto | CustomerDetailDto | null =
    detailQuery.data ?? initialCustomer

  const [firstName, setFirstName] = React.useState("")
  const [lastName, setLastName] = React.useState("")
  const [phone, setPhone] = React.useState("")
  const [notes, setNotes] = React.useState("")
  const [selectedLabelIds, setSelectedLabelIds] = React.useState<string[]>([])
  const [archiveConfirmOpen, setArchiveConfirmOpen] = React.useState(false)

  const detailLabelKey = (detail?.labels ?? [])
    .map((label) => label.id)
    .sort()
    .join(",")
  const syncKey = detail
    ? `${detail.id}:${detail.updatedAt}:${detail.firstName ?? ""}:${detail.lastName ?? ""}:${detail.phone ?? ""}:${detail.notes ?? ""}:${detailLabelKey}`
    : ""

  const [prevSyncKey, setPrevSyncKey] = React.useState("")
  if (detail && syncKey !== prevSyncKey) {
    setPrevSyncKey(syncKey)
    setFirstName(detail.firstName ?? "")
    setLastName(detail.lastName ?? "")
    setPhone(detail.phone ?? "")
    setNotes(detail.notes ?? "")
    setSelectedLabelIds((detail.labels ?? []).map((label) => label.id))
  }

  const normalizedSelectedLabels = React.useMemo(
    () => [...selectedLabelIds].sort().join(","),
    [selectedLabelIds]
  )

  const labelsDirty = Boolean(
    detail && normalizedSelectedLabels !== detailLabelKey
  )

  const isDirty = Boolean(
    detail &&
    (firstName.trim() !== (detail.firstName ?? "") ||
      lastName.trim() !== (detail.lastName ?? "") ||
      phone.trim() !== (detail.phone ?? "") ||
      notes.trim() !== (detail.notes ?? "") ||
      labelsDirty)
  )

  const toggleLabelId = (labelId: string) => {
    if (!canEdit) return
    setSelectedLabelIds((prev) =>
      prev.includes(labelId)
        ? prev.filter((id) => id !== labelId)
        : [...prev, labelId]
    )
  }

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!detail || !canEdit || updateCustomer.pending || !isDirty) return
    const nextFirst = firstName.trim()
    const nextLast = lastName.trim()
    const nextPhone = phone.trim()
    const nextNotes = notes.trim()
    const result = await updateCustomer.mutate({
      customerId: detail.id,
      patch: {
        ...(nextFirst !== (detail.firstName ?? "")
          ? { firstName: nextFirst || null }
          : {}),
        ...(nextLast !== (detail.lastName ?? "")
          ? { lastName: nextLast || null }
          : {}),
        ...(nextPhone !== (detail.phone ?? "")
          ? { phone: nextPhone || null }
          : {}),
        ...(nextNotes !== (detail.notes ?? "")
          ? { notes: nextNotes || null }
          : {}),
        ...(labelsDirty ? { labelIds: selectedLabelIds } : {}),
      },
      impersonationSessionId,
    })
    if (!result.ok) {
      toast.error({
        heading: "Could not save customer",
        description: result.message,
      })
      return
    }
    toast.success({ heading: "Customer saved" })
  }

  const handleArchiveToggle = async (archived: boolean) => {
    if (!detail || !canEdit || updateCustomer.pending) return
    const result = await updateCustomer.mutate({
      customerId: detail.id,
      patch: { archived },
      impersonationSessionId,
    })
    setArchiveConfirmOpen(false)
    if (!result.ok) {
      toast.error({
        heading: archived
          ? "Could not archive customer"
          : "Could not restore customer",
        description: result.message,
      })
      return
    }
    toast.success({
      heading: archived ? "Customer archived" : "Customer restored",
    })
  }

  const displayName = detail ? resolveDisplayName(detail) : "Customer"
  const primaryChannel = detail?.primaryChannel ?? null
  const tgHandle =
    primaryChannel?.provider === "telegram"
      ? formatTelegramHandle(primaryChannel.username)
      : null
  const recentOrders = detailQuery.data?.recentOrders ?? []
  const tgDirectUrl =
    primaryChannel?.provider === "telegram" && primaryChannel.username
      ? `https://t.me/${primaryChannel.username.replace(/^@+/, "")}`
      : null

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="w-full gap-0 p-0 sm:max-w-lg">
          <SheetHeader className="border-b border-border-gray px-5 py-4 pr-12">
            <div className="flex items-center gap-3">
              <Avatar
                src={safeCustomerAvatar(detail?.avatarUrl)}
                fallbackText={displayName}
                imageAlt={displayName}
                size={44}
                className="shrink-0 rounded-full"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <SheetTitle
                    className={cn(
                      "truncate text-body-regular-medium text-text-primary",
                      containsKhmer(displayName) && "leading-relaxed"
                    )}
                  >
                    {displayName}
                  </SheetTitle>
                  {detail?.archivedAt ? (
                    <Badge title="Archived" type="gray" size="micro" />
                  ) : null}
                  {detail?.profileCustomized ? (
                    <Badge title="Custom name" type="blue" size="micro" />
                  ) : null}
                </div>
                <SheetDescription className="flex flex-wrap items-center gap-1.5 text-body-mini-regular text-text-tertiary">
                  {tgHandle ? (
                    <span className="font-mono tabular-nums">{tgHandle}</span>
                  ) : null}
                  {primaryChannel ? (
                    <span className="font-mono tabular-nums">
                      {tgHandle ? "· " : ""}ID {primaryChannel.externalUserId}
                    </span>
                  ) : null}
                  {detail?.languageCode ? (
                    <span className="tabular-nums">
                      · {detail.languageCode.toUpperCase()}
                    </span>
                  ) : null}
                </SheetDescription>
              </div>
            </div>
          </SheetHeader>

          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-5 py-5">
            {detail ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  {detail.conversationId ? (
                    <Button
                      mode="secondary"
                      size="small"
                      href={`/dashboard/inbox?conversation=${encodeURIComponent(detail.conversationId)}`}
                      iconStart={<MessageSquareIcon aria-hidden="true" />}
                    >
                      Open chat
                    </Button>
                  ) : null}
                  {tgDirectUrl ? (
                    <Button
                      mode="secondary"
                      size="small"
                      iconEnd="external-link"
                      asChild
                    >
                      <a
                        href={tgDirectUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Telegram profile
                      </a>
                    </Button>
                  ) : null}
                </div>

                <div className="grid grid-cols-3 divide-x divide-border-gray rounded-xl bg-bg-secondary py-3.5">
                  <div className="flex min-w-0 flex-col gap-1 px-3">
                    <span className="text-body-micro-regular text-text-tertiary">
                      Orders
                    </span>
                    <span className="text-body-regular-medium text-text-primary tabular-nums">
                      {detail.orderCount}
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-col gap-1 px-3">
                    <span className="text-body-micro-regular text-text-tertiary">
                      Spent
                    </span>
                    <span className="truncate text-body-regular-medium text-text-primary tabular-nums">
                      {formatSpentTotals(detail, currency)}
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-col gap-1 px-3">
                    <span className="text-body-micro-regular text-text-tertiary">
                      Last seen
                    </span>
                    <span className="truncate text-body-regular-medium text-text-primary tabular-nums">
                      {formatShortDate(detail.lastInteractionAt)}
                    </span>
                  </div>
                </div>

                <form onSubmit={handleSave} className="flex flex-col gap-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label
                      htmlFor="customer-first-name"
                      className="flex flex-col gap-1.5 text-body-mini-medium text-text-secondary"
                    >
                      First name
                      <Input
                        id="customer-first-name"
                        value={firstName}
                        onChange={(event) => setFirstName(event.target.value)}
                        placeholder="First name"
                        maxLength={80}
                        disabled={!canEdit}
                      />
                    </label>
                    <label
                      htmlFor="customer-last-name"
                      className="flex flex-col gap-1.5 text-body-mini-medium text-text-secondary"
                    >
                      Last name
                      <Input
                        id="customer-last-name"
                        value={lastName}
                        onChange={(event) => setLastName(event.target.value)}
                        placeholder="Last name"
                        maxLength={80}
                        disabled={!canEdit}
                      />
                    </label>
                  </div>

                  <p className="text-body-micro-regular text-text-tertiary">
                    Editing a name keeps your custom label intact even when the
                    customer opens the Telegram bot with /start again.
                  </p>

                  <label
                    htmlFor="customer-phone"
                    className="flex flex-col gap-1.5 text-body-mini-medium text-text-secondary"
                  >
                    Phone
                    <Input
                      id="customer-phone"
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      placeholder="e.g. 012 345 678"
                      maxLength={32}
                      disabled={!canEdit}
                    />
                  </label>

                  <label
                    htmlFor="customer-notes"
                    className="flex flex-col gap-1.5 text-body-mini-medium text-text-secondary"
                  >
                    Notes
                    <Textarea
                      id="customer-notes"
                      value={notes}
                      onChange={(event) => setNotes(event.target.value)}
                      placeholder="Delivery preferences, VIP notes, sizing..."
                      rows={3}
                      maxLength={2000}
                      disabled={!canEdit}
                    />
                  </label>

                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-body-mini-medium text-text-secondary">
                        Labels
                      </span>
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={onOpenManageLabels}
                          className="text-text-link cursor-pointer text-body-micro-medium hover:underline"
                        >
                          Manage labels
                        </button>
                      ) : null}
                    </div>
                    {availableLabels.length === 0 ? (
                      <p className="text-body-micro-regular text-text-tertiary">
                        No labels created yet.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {availableLabels.map((label) => {
                          const selected = selectedLabelIds.includes(label.id)
                          return (
                            <button
                              key={label.id}
                              type="button"
                              disabled={!canEdit}
                              onClick={() => toggleLabelId(label.id)}
                              aria-pressed={selected}
                              className={cn(
                                "inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 transition-none disabled:cursor-default disabled:opacity-65",
                                selected
                                  ? "border-text-primary bg-control-selected"
                                  : "border-border-gray bg-bg-primary hover:bg-control-hover/60"
                              )}
                            >
                              {selected ? (
                                <CheckIcon
                                  aria-hidden="true"
                                  className="size-3 text-text-primary"
                                />
                              ) : null}
                              <Badge
                                title={label.name}
                                type={label.color}
                                size="micro"
                              />
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  {canEdit ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      {detail.archivedAt ? (
                        <Button
                          type="button"
                          mode="secondary"
                          size="small"
                          disabled={updateCustomer.pending}
                          iconStart={<ArchiveRestoreIcon aria-hidden="true" />}
                          onClick={() => void handleArchiveToggle(false)}
                        >
                          Restore customer
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          mode="secondary"
                          size="small"
                          disabled={updateCustomer.pending}
                          iconStart={<ArchiveIcon aria-hidden="true" />}
                          onClick={() => setArchiveConfirmOpen(true)}
                        >
                          Archive
                        </Button>
                      )}
                      <Button
                        type="submit"
                        mode="primary"
                        size="small"
                        disabled={!isDirty}
                        loading={{ isLoading: updateCustomer.pending }}
                      >
                        Save changes
                      </Button>
                    </div>
                  ) : null}
                </form>

                <Separator />

                <div className="flex flex-col gap-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-body-small-medium text-text-primary">
                      Connected channels
                    </h2>
                    <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                      {detail.channels.length}
                    </span>
                  </div>
                  {detail.channels.length === 0 ? (
                    <p className="text-body-mini-regular text-text-tertiary">
                      No channel contacts recorded yet.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {detail.channels.map((channel) => {
                        const handle =
                          channel.provider === "telegram"
                            ? formatTelegramHandle(channel.username)
                            : channel.username
                        return (
                          <div
                            key={channel.id}
                            className="flex items-center justify-between gap-3 rounded-lg bg-bg-secondary px-3 py-2.5"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <ChannelBadge
                                channel={channel.provider}
                                locale={locale}
                              />
                              <div className="flex min-w-0 flex-col">
                                <span className="truncate text-body-small-medium text-text-primary">
                                  {handle ?? channel.displayName ?? "Contact"}
                                </span>
                                <span className="truncate font-mono text-body-micro-regular text-text-tertiary tabular-nums">
                                  ID {channel.externalUserId}
                                </span>
                              </div>
                            </div>
                            <span className="shrink-0 text-body-micro-regular text-text-tertiary tabular-nums">
                              {formatShortDate(channel.lastInteractionAt)}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                <Separator />

                <div className="flex flex-col gap-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-body-small-medium text-text-primary">
                      Recent orders
                    </h2>
                    <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                      {detailQuery.loading && recentOrders.length === 0
                        ? "…"
                        : recentOrders.length}
                    </span>
                  </div>

                  {detailQuery.loading && recentOrders.length === 0 ? (
                    <div className="flex flex-col gap-2.5 py-1">
                      <Skeleton height="44px" />
                      <SkeletonText
                        variant="text-body-small-regular"
                        width="75%"
                      />
                    </div>
                  ) : recentOrders.length === 0 ? (
                    <p className="py-1 text-body-mini-regular text-text-tertiary">
                      No orders placed by this customer yet.
                    </p>
                  ) : (
                    <div className="flex flex-col divide-y divide-border-gray">
                      {recentOrders.map((order) => {
                        const badge = ORDER_PAYMENT_BADGE[
                          order.paymentStatus
                        ] ?? {
                          label: order.paymentStatus,
                          type: "gray" as const,
                        }
                        return (
                          <Link
                            key={order.id}
                            href={`/dashboard/orders/${encodeURIComponent(order.id)}`}
                            className="-mx-2 flex items-center justify-between gap-2 rounded-lg px-2 py-2.5 transition-none hover:bg-brand-tint-subtle"
                          >
                            <div className="flex min-w-0 flex-col gap-1">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-body-small-medium text-text-primary tabular-nums">
                                  #{order.orderNumber}
                                </span>
                                <Badge
                                  title={badge.label}
                                  type={badge.type}
                                  size="micro"
                                />
                              </div>
                              <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                                {formatShortDate(order.createdAt)}
                              </span>
                            </div>
                            <span className="shrink-0 text-body-small-medium text-text-primary tabular-nums">
                              {formatMinor(order.totalMinor, order.currency)}
                            </span>
                          </Link>
                        )
                      })}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-col gap-3 py-2">
                <Skeleton height="64px" />
                <SkeletonText variant="text-body-small-regular" width="80%" />
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={archiveConfirmOpen}
        onOpenChange={setArchiveConfirmOpen}
        title="Archive customer?"
        description="Archived customers stay in your order history and are hidden from the active customer list until restored."
        confirmText="Archive customer"
        cancelText="Cancel"
        variant="destructive"
        isLoading={updateCustomer.pending}
        onConfirm={() => void handleArchiveToggle(true)}
      />
    </>
  )
}

function CustomersWorkspaceInner() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const impersonation = useImpersonationSession()
  const { activeStore, role, locale, currency } = useHangBong()

  const canViewCustomers =
    Boolean(impersonation) || hasStorePermission(role, "customers:view")
  const canEditCustomers =
    !impersonation && hasStorePermission(role, "customers:edit")
  const canViewBroadcasts =
    !impersonation && hasStorePermission(role, "broadcasts:view")
  const canManageBot =
    !impersonation && hasStorePermission(role, "settings:bot")

  const [statusFilter, setStatusFilter] =
    React.useState<CustomerStatusFilter>("active")
  const [selectedLabelId, setSelectedLabelId] = React.useState<
    string | undefined
  >(undefined)
  const [manageLabelsOpen, setManageLabelsOpen] = React.useState(false)
  const [connectBotOpen, setConnectBotOpen] = React.useState(false)
  const [searchInput, setSearchInput] = React.useState("")
  const [debouncedQuery, setDebouncedQuery] = React.useState("")
  const [page, setPage] = React.useState(1)
  const [pageSize, setPageSize] = React.useState<number>(20)
  const [nowMs, setNowMs] = React.useState<number | null>(null)
  const [cachedSelected, setCachedSelected] =
    React.useState<CustomerSummaryDto | null>(null)

  const selectedCustomerId = searchParams.get("customer")

  React.useEffect(() => {
    const id = window.setTimeout(() => setNowMs(Date.now()), 0)
    return () => window.clearTimeout(id)
  }, [])

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = searchInput.trim()
      setDebouncedQuery((prev) => {
        if (prev !== next) setPage(1)
        return next
      })
    }, 220)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const labelsQuery = useCustomerLabels(activeStore.id, {
    enabled: Boolean(activeStore.id) && canViewCustomers,
    impersonationSessionId: impersonation?.id,
  })
  const storeLabels = React.useMemo(
    () => labelsQuery.data ?? [],
    [labelsQuery.data]
  )

  const customersQuery = useCustomers(
    activeStore.id,
    {
      page,
      limit: pageSize,
      q: debouncedQuery,
      status: statusFilter,
      labelId: selectedLabelId,
    },
    {
      enabled: Boolean(activeStore.id) && canViewCustomers,
      impersonationSessionId: impersonation?.id,
    }
  )

  const customers = React.useMemo(
    () => customersQuery.data?.data ?? [],
    [customersQuery.data?.data]
  )
  const meta = customersQuery.data?.meta
  const counts = meta?.counts ?? { all: 0, active: 0, archived: 0 }
  const totalItems = meta?.total ?? customers.length

  const selectedFromList = React.useMemo(() => {
    if (!selectedCustomerId) return null
    return (
      customers.find((customer) => customer.id === selectedCustomerId) ??
      (cachedSelected?.id === selectedCustomerId ? cachedSelected : null)
    )
  }, [cachedSelected, customers, selectedCustomerId])

  const setUrlCustomer = React.useCallback(
    (customer: CustomerSummaryDto | null) => {
      if (customer) setCachedSelected(customer)
      const params = new URLSearchParams(searchParams.toString())
      if (customer) {
        params.set("customer", customer.id)
      } else {
        params.delete("customer")
      }
      const nextQuery = params.toString()
      router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, {
        scroll: false,
      })
    },
    [pathname, router, searchParams]
  )

  const cleanBotHandle = activeStore.botUsername?.trim().replace(/^@+/, "")
  const botUrl =
    activeStore.botConnected && cleanBotHandle
      ? `https://t.me/${cleanBotHandle}`
      : null

  const copyBotLink = () => {
    if (!botUrl) return
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(botUrl)
    }
    toast.success({
      heading: locale === "km" ? "បានចម្លងតំណបូត" : "Bot link copied",
      description:
        locale === "km"
          ? "អ្នកណាដែលបើកបូត Telegram របស់អ្នក និងចុច /start នឹងត្រូវបានរក្សាទុកនៅទីនេះ។"
          : "Anyone who opens your Telegram bot and taps /start is saved here.",
    })
  }

  const isKm = locale === "km"

  if (!canViewCustomers) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          size="page"
          icon="lock"
          title={
            isKm
              ? "ទំព័រអតិថិជនត្រូវបានលាក់សម្រាប់តួនាទីនេះ"
              : "Customers are hidden for this role"
          }
          description={
            isKm
              ? "ប្តូរទៅម្ចាស់ហាង អ្នកគ្រប់គ្រង ឬអ្នកគិតលុយ ដើម្បីមើលព័ត៌មានអតិថិជន និងប្រវត្តិបញ្ជាទិញ។"
              : "Switch to owner, manager, or cashier to view customer profiles and order history."
          }
          action={
            <Button mode="primary" href="/dashboard/orders">
              {isKm ? "បើកការបញ្ជាទិញ" : "Open orders"}
            </Button>
          }
        />
      </div>
    )
  }

  const filterTabs: Array<{
    id: CustomerStatusFilter
    label: string
    count: number
  }> = [
    {
      id: "active",
      label: locale === "km" ? "សកម្ម" : "Active",
      count: counts.active,
    },
    {
      id: "archived",
      label: locale === "km" ? "បានរក្សាទុក" : "Archived",
      count: counts.archived,
    },
    {
      id: "all",
      label: locale === "km" ? "ទាំងអស់" : "All",
      count: counts.all,
    },
  ]

  const pageSizeSelector = (
    <Dropdown.Root>
      <Dropdown.Trigger
        buttonWithChevron
        aria-label={isKm ? "ចំនួនអតិថិជនក្នុងមួយទំព័រ" : "Customers per page"}
        className="min-w-24 justify-between tabular-nums"
      >
        {isKm ? `${pageSize} / ទំព័រ` : `${pageSize} / page`}
      </Dropdown.Trigger>
      <Dropdown.Content align="start" size={148}>
        <Dropdown.RadioGroup
          value={String(pageSize)}
          onValueChange={(next) => {
            const parsed = PAGE_SIZE_OPTIONS.find(
              (option) => String(option) === next
            )
            if (parsed) {
              setPageSize(parsed)
              setPage(1)
            }
          }}
        >
          {PAGE_SIZE_OPTIONS.map((option) => (
            <Dropdown.RadioItem
              key={option}
              value={String(option)}
              className="tabular-nums"
            >
              {isKm ? `${option} ក្នុងមួយទំព័រ` : `${option} per page`}
            </Dropdown.RadioItem>
          ))}
        </Dropdown.RadioGroup>
      </Dropdown.Content>
    </Dropdown.Root>
  )

  return (
    <>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-4 md:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h1
              className={cn(
                "text-title-mini-medium text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {isKm ? "អតិថិជន" : "Customers"}
            </h1>
            <p className="text-body-small-regular text-text-secondary">
              {canEditCustomers
                ? isKm
                  ? "អតិថិជនត្រូវបានរក្សាទុកដោយស្វ័យប្រវត្តិពេលចុច /start លើបូត Telegram។"
                  : "Saved automatically when buyers tap /start in your Telegram bot or place an order."
                : isKm
                  ? "ទិដ្ឋភាពអតិថិជនសម្រាប់មើលប៉ុណ្ណោះតាមតួនាទីរបស់អ្នក។"
                  : "Read-only customer view for your role."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {canEditCustomers || storeLabels.length > 0 ? (
              <Button
                type="button"
                mode="secondary"
                iconStart={<TagIcon aria-hidden="true" />}
                onClick={() => setManageLabelsOpen(true)}
              >
                {isKm ? "ស្លាក" : "Labels"}
              </Button>
            ) : null}
            {canViewBroadcasts ? (
              <Button
                type={activeStore.botConnected ? undefined : "button"}
                mode="secondary"
                disabled={!activeStore.botConnected}
                href={
                  activeStore.botConnected
                    ? "/dashboard/broadcasts?create=1"
                    : undefined
                }
                iconStart={<MegaphoneIcon aria-hidden="true" />}
              >
                {isKm ? "ផ្ញើសារជាក្រុម" : "Broadcast"}
              </Button>
            ) : null}
            {botUrl ? (
              <Button
                type="button"
                mode="secondary"
                iconStart="copy"
                onClick={copyBotLink}
              >
                {isKm ? "ចម្លងតំណបូត" : "Copy bot link"}
              </Button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="w-full sm:max-w-sm">
            <SearchField
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder={
                isKm
                  ? "ស្វែងរកឈ្មោះ @username លេខទូរសព្ទ លេខសម្គាល់..."
                  : "Search name, @username, phone, ID, notes"
              }
              clearLabel={isKm ? "សម្អាតការស្វែងរកអតិថិជន" : "Clear customer search"}
            />
          </div>

          <SegmentedToggleGroup.Root
            size="regular"
            value={statusFilter}
            onValueChange={(next) => {
              setStatusFilter(next as CustomerStatusFilter)
              setPage(1)
            }}
            aria-label={isKm ? "តម្រងស្ថានភាពអតិថិជន" : "Customer status filters"}
            className="w-full border-b border-border-gray pb-2"
          >
            {filterTabs.map((tab) => (
              <SegmentedToggleGroup.Item
                key={tab.id}
                value={tab.id}
                className="gap-1.5"
              >
                <span>{tab.label}</span>
                <span className="min-w-4 text-center text-body-mini-regular text-text-tertiary tabular-nums">
                  {tab.count}
                </span>
              </SegmentedToggleGroup.Item>
            ))}
          </SegmentedToggleGroup.Root>

          {storeLabels.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSelectedLabelId(undefined)
                  setPage(1)
                }}
                aria-pressed={!selectedLabelId}
                className={cn(
                  "cursor-pointer rounded-full border px-2.5 py-0.5 text-body-mini-medium transition-none",
                  !selectedLabelId
                    ? "border-text-primary bg-control-selected text-text-primary"
                    : "border-border-gray bg-bg-primary text-text-secondary hover:bg-control-hover/60"
                )}
              >
                {isKm ? "ស្លាកទាំងអស់" : "All labels"}
              </button>
              {storeLabels.map((label) => {
                const active = selectedLabelId === label.id
                return (
                  <button
                    key={label.id}
                    type="button"
                    onClick={() => {
                      setSelectedLabelId(active ? undefined : label.id)
                      setPage(1)
                    }}
                    aria-pressed={active}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2 py-0.5 transition-none",
                      active
                        ? "border-text-primary bg-control-selected"
                        : "border-border-gray bg-bg-primary hover:bg-control-hover/60"
                    )}
                  >
                    <Badge title={label.name} type={label.color} size="micro" />
                    <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                      {label.customerCount}
                    </span>
                  </button>
                )
              })}
            </div>
          ) : null}
        </div>

        {customersQuery.error && customers.length > 0 ? (
          <DashboardInlineError
            message={customersQuery.error.message}
            onRetry={() => void customersQuery.refresh()}
            retrying={customersQuery.refreshing}
          />
        ) : null}

        {customersQuery.loading ? (
          <DashboardListSkeleton
            label={isKm ? "កំពុងផ្ទុកអតិថិជន" : "Loading customers"}
            rows={6}
          />
        ) : customersQuery.error && customers.length === 0 ? (
          <DashboardQueryError
            title={isKm ? "មិនអាចផ្ទុកអតិថិជនបានទេ" : "Could not load customers"}
            message={customersQuery.error.message}
            onRetry={() => void customersQuery.refresh()}
            retrying={customersQuery.refreshing}
          />
        ) : customers.length === 0 ? (
          <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
            {debouncedQuery || statusFilter !== "active" || selectedLabelId ? (
              <EmptyState
                size="section"
                icon="search"
                title={isKm ? "រកមិនឃើញអតិថិជនដែលត្រូវគ្នាទេ" : "No matching customers"}
                description={
                  isKm
                    ? "សាកល្បងប្តូរតម្រងស្ថានភាព សម្អាតពាក្យស្វែងរក ឬកំណត់តម្រងស្លាកឡើងវិញ។"
                    : "Try switching the status tab, clearing your search query, or resetting the label filter."
                }
                action={
                  <Button
                    mode="secondary"
                    onClick={() => {
                      setSearchInput("")
                      setDebouncedQuery("")
                      setStatusFilter("active")
                      setSelectedLabelId(undefined)
                      setPage(1)
                    }}
                  >
                    {isKm ? "កំណត់តម្រងឡើងវិញ" : "Reset filters"}
                  </Button>
                }
              />
            ) : (
              <EmptyState
                size="section"
                icon="user-plus"
                title={isKm ? "មិនទាន់មានអតិថិជនទេ" : "No customers yet"}
                description={
                  botUrl
                    ? isKm
                      ? "អតិថិជនត្រូវបានរក្សាទុកដោយស្វ័យប្រវត្តិពេលបើកបូត Telegram របស់អ្នក និងចុច /start។"
                      : "Customers are saved here automatically as soon as they open your Telegram bot and tap /start."
                    : canManageBot || activeStore.botConnected
                      ? isKm
                        ? "ភ្ជាប់បូត Telegram របស់ហាងអ្នក ដើម្បីរក្សាទុកអតិថិជនដែលចុច /start ដោយស្វ័យប្រវត្តិ។"
                        : "Connect your store Telegram bot so customers who tap /start are captured automatically."
                      : isKm
                        ? "សុំឱ្យម្ចាស់ហាងភ្ជាប់បូត Telegram របស់ហាងអ្នក ដើម្បីរក្សាទុកអតិថិជនដែលចុច /start ដោយស្វ័យប្រវត្តិ។"
                        : "Ask a store owner to connect your store Telegram bot so customers who tap /start are captured automatically."
                }
                action={
                  botUrl ? (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <Button mode="primary" iconEnd="external-link" asChild>
                        <a
                          href={botUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {isKm ? "បើកបូត Telegram" : "Open Telegram bot"}
                        </a>
                      </Button>
                      <Button
                        mode="secondary"
                        iconStart="copy"
                        onClick={copyBotLink}
                      >
                        {isKm ? "ចម្លងតំណបូត" : "Copy bot link"}
                      </Button>
                    </div>
                  ) : !activeStore.botConnected ? (
                    canManageBot ? (
                      <Button
                        type="button"
                        mode="primary"
                        onClick={() => setConnectBotOpen(true)}
                      >
                        {isKm ? "ភ្ជាប់បូត Telegram" : "Connect Telegram bot"}
                      </Button>
                    ) : undefined
                  ) : (
                    <Button mode="primary" href="/settings/channels">
                      {isKm ? "ភ្ជាប់បូត Telegram" : "Connect Telegram bot"}
                    </Button>
                  )
                }
              />
            )}
          </div>
        ) : (
          <>
            {/* Compact mobile list (< md, verified cleanly down to 375px) */}
            <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary md:hidden">
              {customers.map((customer) => {
                const name = resolveDisplayName(customer)
                const primary = customer.primaryChannel
                const tgHandle =
                  primary?.provider === "telegram"
                    ? formatTelegramHandle(primary.username)
                    : null
                return (
                  <button
                    key={customer.id}
                    type="button"
                    onClick={() => setUrlCustomer(customer)}
                    className="flex w-full items-center gap-3 p-3.5 text-left transition-none hover:bg-brand-tint-subtle focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
                  >
                    <Avatar
                      src={safeCustomerAvatar(customer.avatarUrl)}
                      fallbackText={name}
                      imageAlt={name}
                      size={40}
                      className="shrink-0 rounded-full"
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            "min-w-0 truncate text-body-small-medium text-text-primary",
                            containsKhmer(name) && "leading-relaxed"
                          )}
                        >
                          {name}
                        </span>
                        <span className="shrink-0 text-body-small-medium text-text-primary tabular-nums">
                          {formatSpentTotals(customer, currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate font-mono text-body-mini-regular text-text-tertiary tabular-nums">
                          {tgHandle ??
                            customer.phone ??
                            (primary ? `ID ${primary.externalUserId}` : "—")}
                        </span>
                        <span className="shrink-0 text-body-mini-regular text-text-tertiary tabular-nums">
                          {customer.orderCount}{" "}
                          {isKm
                            ? "ការបញ្ជាទិញ"
                            : customer.orderCount === 1
                              ? "order"
                              : "orders"}{" "}
                          ·{" "}
                          {formatInboxRelativeTime(
                            customer.lastInteractionAt,
                            nowMs
                          ) || formatShortDate(customer.createdAt)}
                        </span>
                      </div>
                      {customer.labels.length > 0 ? (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {customer.labels.slice(0, 3).map((label) => (
                            <Badge
                              key={label.id}
                              title={label.name}
                              type={label.color}
                              size="micro"
                            />
                          ))}
                          {customer.labels.length > 3 ? (
                            <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                              +{customer.labels.length - 3}
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </button>
                )
              })}
            </div>

            {/* Desktop table (>= md) */}
            <div
              tabIndex={0}
              role="region"
              aria-label={isKm ? "តារាងអតិថិជន" : "Customers table"}
              className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:block"
            >
              <table className="w-full table-fixed border-collapse text-left">
                <colgroup>
                  <col className="w-[28%]" />
                  <col className="w-[18%]" />
                  <col className="w-[16%]" />
                  <col className="w-[10%]" />
                  <col className="w-[14%]" />
                  <col className="w-[14%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                    <th className="px-4 py-2.5 font-medium">
                      {isKm ? "អតិថិជន" : "Customer"}
                    </th>
                    <th className="px-4 py-2.5 font-medium">
                      {isKm ? "ឆានែល" : "Channel"}
                    </th>
                    <th className="px-4 py-2.5 font-medium">
                      {isKm ? "ទូរសព្ទ" : "Phone"}
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      {isKm ? "ការបញ្ជាទិញ" : "Orders"}
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      {isKm ? "សរុបចំណាយ" : "Total spent"}
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      {isKm ? "សកម្មភាពចុងក្រោយ" : "Last seen"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-gray">
                  {customers.map((customer) => {
                    const name = resolveDisplayName(customer)
                    const primary = customer.primaryChannel
                    const tgHandle =
                      primary?.provider === "telegram"
                        ? formatTelegramHandle(primary.username)
                        : null
                    const lastSeenText =
                      formatInboxRelativeTime(
                        customer.lastInteractionAt,
                        nowMs
                      ) || formatShortDate(customer.createdAt)
                    return (
                      <tr
                        key={customer.id}
                        className="relative transition-none hover:bg-brand-tint-subtle"
                      >
                        <td className="px-4 py-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <Avatar
                              src={safeCustomerAvatar(customer.avatarUrl)}
                              fallbackText={name}
                              imageAlt={name}
                              size={36}
                              className="shrink-0 rounded-full"
                            />
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setUrlCustomer(customer)}
                                  className={cn(
                                    "w-fit cursor-pointer truncate rounded-sm text-left text-body-small-medium text-text-primary after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                                    containsKhmer(name) && "leading-relaxed"
                                  )}
                                >
                                  {name}
                                </button>
                                {customer.archivedAt ? (
                                  <Badge
                                    title={isKm ? "បានរក្សាទុក" : "Archived"}
                                    type="gray"
                                    size="micro"
                                  />
                                ) : null}
                              </div>
                              {customer.labels.length > 0 ? (
                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                  {customer.labels.slice(0, 3).map((label) => (
                                    <Badge
                                      key={label.id}
                                      title={label.name}
                                      type={label.color}
                                      size="micro"
                                    />
                                  ))}
                                  {customer.labels.length > 3 ? (
                                    <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                                      +{customer.labels.length - 3}
                                    </span>
                                  ) : null}
                                </div>
                              ) : customer.notes ? (
                                <span className="truncate text-body-mini-regular text-text-tertiary">
                                  {customer.notes}
                                </span>
                              ) : customer.languageCode ? (
                                <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                                  Lang {customer.languageCode.toUpperCase()}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {primary ? (
                            <div className="flex min-w-0 flex-col gap-1">
                              <div className="flex items-center gap-1.5">
                                <ChannelBadge
                                  channel={primary.provider}
                                  locale={locale}
                                />
                                {tgHandle ? (
                                  <span className="truncate font-mono text-body-mini-regular text-text-secondary tabular-nums">
                                    {tgHandle}
                                  </span>
                                ) : null}
                              </div>
                              <span className="truncate font-mono text-body-micro-regular text-text-tertiary tabular-nums">
                                ID {primary.externalUserId}
                              </span>
                            </div>
                          ) : (
                            <span className="text-body-small-regular text-text-tertiary">
                              —
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-body-small-regular text-text-secondary tabular-nums">
                          {customer.phone ?? (
                            <span className="text-text-tertiary">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                          {customer.orderCount}
                        </td>
                        <td className="px-4 py-3 text-right text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                          {formatSpentTotals(customer, currency)}
                        </td>
                        <td className="px-4 py-3 text-right text-body-mini-regular whitespace-nowrap text-text-tertiary tabular-nums">
                          {lastSeenText}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <Pagination
              page={page}
              limit={pageSize}
              offset={(page - 1) * pageSize}
              totalItems={totalItems}
              onPageChange={setPage}
              isLoading={customersQuery.isPlaceholderData}
              showPageIndicatorBetweenArrows
              aria-label={isKm ? "ទំព័រអតិថិជន" : "Customers pagination"}
              className="flex-wrap"
              leftContent={pageSizeSelector}
            />
          </>
        )}
      </div>

      <CustomerDetailSheet
        storeId={activeStore.id}
        initialCustomer={selectedFromList}
        open={Boolean(selectedCustomerId)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setUrlCustomer(null)
        }}
        canEdit={canEditCustomers}
        availableLabels={storeLabels}
        onOpenManageLabels={() => setManageLabelsOpen(true)}
        currency={currency}
        locale={locale}
        impersonationSessionId={impersonation?.id}
      />

      <ManageLabelsDialog
        storeId={activeStore.id}
        open={manageLabelsOpen}
        onOpenChange={setManageLabelsOpen}
        labels={storeLabels}
        canEdit={canEditCustomers}
        impersonationSessionId={impersonation?.id}
      />

      <ConnectTelegramBotDialog
        open={connectBotOpen}
        onOpenChange={setConnectBotOpen}
        isKm={locale === "km"}
      />
    </>
  )
}

export default function CustomersPageClient() {
  return (
    <React.Suspense
      fallback={
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-4 md:p-6">
          <DashboardListSkeleton label="Loading customers" rows={6} />
        </div>
      }
    >
      <CustomersWorkspaceInner />
    </React.Suspense>
  )
}
