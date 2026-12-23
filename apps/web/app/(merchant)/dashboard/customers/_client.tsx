"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  CUSTOMER_STATUS_FILTERS,
  formatMinor,
  type CustomerDetailDto,
  type CustomerLabelDto,
  type CustomerStatusFilter,
  type CustomerSummaryDto,
} from "@hangbong/contracts"
import {
  RiArchiveLine,
  RiChat3Line,
  RiExternalLinkLine,
  RiInboxUnarchiveLine,
} from "@remixicon/react"

import {
  Drawer,
  DrawerBody,
  DrawerHeader,
} from "@workspace/ui/components/base/drawer/drawer"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import {
  Button,
  ButtonLink,
} from "@workspace/ui/components/base/buttons/button"
import { Input } from "@workspace/ui/components/base/input/input"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { cx } from "@workspace/ui/utils/cx"
import { toast } from "@/lib/toast"
import {
  DashboardInlineError,
  DashboardListSkeleton,
  DashboardQueryError,
} from "@/components/dashboard/dashboard-skeletons"
import { ConnectTelegramBotDialog } from "@/components/dashboard/connect-telegram-bot-dialog"
import {
  CustomerLabelsCell,
  CustomerLabelsField,
  CustomerLabelText,
} from "@/components/dashboard/customer-labels"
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
  useCustomerDetail,
  useCustomerLabels,
  useCustomers,
  useUpdateCustomer,
} from "@/hooks"
import {
  hasStorePermission,
  type Currency,
  type Locale,
} from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { rememberSettingsReturnHref } from "@/lib/settings-navigation"
import { PersonAvatar } from "@/components/ui/person-avatar"
import { ButtonNextLink } from "@/components/ui/links"
import { chipColor, type ChipTone } from "@/lib/chip-color"
import {
  DataTableCard,
  DataTableList,
  DataTableMessage,
  DataTableSearch,
  DataTableSkeleton,
} from "@/components/ui/data-table"
import { ListPagination } from "@/components/ui/list-pagination"

const PAGE_SIZE_OPTIONS = [10, 20, 50] as const

const ORDER_PAYMENT_BADGE: Record<
  string,
  { label: string; labelKm: string; type: ChipTone }
> = {
  paid: { label: "Paid", labelKm: "បានបង់", type: "green" },
  awaiting_verification: {
    label: "Awaiting slip",
    labelKm: "រង់ចាំវិក្កយបត្រ",
    type: "amber",
  },
  partially_paid: {
    label: "Partially paid",
    labelKm: "បានបង់មួយផ្នែក",
    type: "amber",
  },
  partially_refunded: {
    label: "Partial refund",
    labelKm: "បានសងប្រាក់មួយផ្នែក",
    type: "amber",
  },
  unpaid: { label: "Unpaid", labelKm: "មិនទាន់បង់", type: "gray" },
  refunded: { label: "Refunded", labelKm: "បានសងប្រាក់", type: "gray" },
  expired: { label: "Expired", labelKm: "ផុតកំណត់", type: "gray" },
  rejected: { label: "Rejected", labelKm: "បានបដិសេធ", type: "red" },
  failed: { label: "Failed", labelKm: "បរាជ័យ", type: "red" },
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

function CustomerDetailSheet({
  storeId,
  initialCustomer,
  open,
  onOpenChange,
  canEdit,
  availableLabels,
  onCreateLabel,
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
  onCreateLabel: (name?: string) => void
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
  const [archiveConfirmOpen, setArchiveConfirmOpen] = React.useState(false)
  const [leaveConfirmOpen, setLeaveConfirmOpen] = React.useState(false)
  const [newLabelName, setNewLabelName] = React.useState<string>()

  // Only the form's own fields: saving a label must not reset unsaved edits.
  const syncKey = detail
    ? `${detail.id}:${detail.firstName ?? ""}:${detail.lastName ?? ""}:${detail.phone ?? ""}:${detail.notes ?? ""}`
    : ""

  const [prevSyncKey, setPrevSyncKey] = React.useState("")
  if (detail && syncKey !== prevSyncKey) {
    setPrevSyncKey(syncKey)
    setFirstName(detail.firstName ?? "")
    setLastName(detail.lastName ?? "")
    setPhone(detail.phone ?? "")
    setNotes(detail.notes ?? "")
  }

  const isDirty = Boolean(
    detail &&
    (firstName.trim() !== (detail.firstName ?? "") ||
      lastName.trim() !== (detail.lastName ?? "") ||
      phone.trim() !== (detail.phone ?? "") ||
      notes.trim() !== (detail.notes ?? ""))
  )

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
      },
      impersonationSessionId,
    })
    if (!result.ok) {
      toast.error(
        isKm ? "មិនអាចរក្សាទុកព័ត៌មានអតិថិជនបានទេ" : "Could not save customer",
        {
          description: result.message,
        }
      )
      return
    }
    toast.success(isKm ? "បានរក្សាទុកព័ត៌មានអតិថិជន" : "Customer saved")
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
      toast.error(
        archived
          ? isKm
            ? "មិនអាចដាក់អតិថិជនក្នុងបណ្ណសារបានទេ"
            : "Could not archive customer"
          : isKm
            ? "មិនអាចស្តារអតិថិជនបានទេ"
            : "Could not restore customer",
        {
          description: result.message,
        }
      )
      return
    }
    toast.success(
      archived
        ? isKm
          ? "បានដាក់អតិថិជនក្នុងបណ្ណសារ"
          : "Customer archived"
        : isKm
          ? "បានស្តារអតិថិជនវិញ"
          : "Customer restored"
    )
  }

  const isKm = locale === "km"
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
      <Drawer size="lg" isOpen={open} onOpenChange={onOpenChange}>
        <DrawerHeader
          title={
            <span className="flex min-w-0 items-center gap-3">
              <PersonAvatar
                name={displayName}
                src={safeCustomerAvatar(detail?.avatarUrl)}
                size="lg"
                className="size-11"
              />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="min-w-0 truncate text-headline-medium leading-relaxed">
                    {displayName}
                  </span>
                  {detail?.archivedAt ? (
                    <Chip variant="caption" color="soft">
                      {isKm ? "បានរក្សាទុក" : "Archived"}
                    </Chip>
                  ) : null}
                  {detail?.profileCustomized ? (
                    <Chip variant="caption" color="blue">
                      {isKm ? "ឈ្មោះកំណត់ផ្ទាល់" : "Custom name"}
                    </Chip>
                  ) : null}
                </span>
                <span className="flex flex-wrap items-center gap-1.5 text-body-2-regular text-text-tertiary">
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
                </span>
              </span>
            </span>
          }
          closeLabel={isKm ? "បិទ" : "Close"}
        />
        <DrawerBody className="flex flex-col gap-5">
          {detail ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {detail.conversationId ? (
                  <ButtonNextLink
                    variant="secondary"
                    size="small"
                    leadingIcon={RiChat3Line}
                    href={`/dashboard/inbox?conversation=${encodeURIComponent(detail.conversationId)}`}
                  >
                    {isKm ? "បើកជជែក" : "Open chat"}
                  </ButtonNextLink>
                ) : null}
                {tgDirectUrl ? (
                  <ButtonLink
                    variant="secondary"
                    size="small"
                    trailingIcon={RiExternalLinkLine}
                    href={tgDirectUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {isKm ? "ប្រវត្តិរូប Telegram" : "Telegram profile"}
                  </ButtonLink>
                ) : null}
              </div>

              <div className="grid grid-cols-3 divide-x divide-separator-border rounded-xl bg-background-secondary-default py-3.5">
                <div className="flex min-w-0 flex-col gap-1 px-3">
                  <span className="text-caption-1-regular text-text-tertiary">
                    {isKm ? "ការបញ្ជាទិញ" : "Orders"}
                  </span>
                  <span className="text-headline-medium text-text-primary tabular-nums">
                    {detail.orderCount}
                  </span>
                </div>
                <div className="flex min-w-0 flex-col gap-1 px-3">
                  <span className="text-caption-1-regular text-text-tertiary">
                    {isKm ? "សរុប" : "Spent"}
                  </span>
                  <span className="truncate text-headline-medium text-text-primary tabular-nums">
                    {formatSpentTotals(detail, currency)}
                  </span>
                </div>
                <div className="flex min-w-0 flex-col gap-1 px-3">
                  <span className="text-caption-1-regular text-text-tertiary">
                    {isKm ? "សកម្មភាពចុងក្រោយ" : "Last seen"}
                  </span>
                  <span className="truncate text-headline-medium text-text-primary tabular-nums">
                    {formatShortDate(detail.lastInteractionAt)}
                  </span>
                </div>
              </div>

              <CustomerLabelsField
                key={detail.id}
                storeId={storeId}
                customerId={detail.id}
                labels={detail.labels}
                availableLabels={availableLabels}
                canEdit={canEdit}
                locale={locale}
                impersonationSessionId={impersonationSessionId}
                onCreateLabel={(name) => {
                  if (!isDirty) {
                    onCreateLabel(name)
                    return
                  }
                  setNewLabelName(name)
                  setLeaveConfirmOpen(true)
                }}
              />

              <form onSubmit={handleSave} className="flex flex-col gap-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label
                    htmlFor="customer-first-name"
                    className="flex flex-col gap-1.5 text-body-2-medium text-text-secondary"
                  >
                    {isKm ? "នាមខ្លួន" : "First name"}
                    <Input
                      id="customer-first-name"
                      value={firstName}
                      placeholder={isKm ? "នាមខ្លួន" : "First name"}
                      maxLength={80}
                      isDisabled={!canEdit}
                      onChange={(value) => setFirstName(value)}
                    />
                  </label>
                  <label
                    htmlFor="customer-last-name"
                    className="flex flex-col gap-1.5 text-body-2-medium text-text-secondary"
                  >
                    {isKm ? "នាមត្រកូល" : "Last name"}
                    <Input
                      id="customer-last-name"
                      value={lastName}
                      placeholder={isKm ? "នាមត្រកូល" : "Last name"}
                      maxLength={80}
                      isDisabled={!canEdit}
                      onChange={(value) => setLastName(value)}
                    />
                  </label>
                </div>

                <p className="text-caption-1-regular text-text-tertiary">
                  {isKm
                    ? "ឈ្មោះដែលអ្នកកែនឹងមិនប្តូរទេ ទោះបីអតិថិជនបើកបូត Telegram ដោយចុច /start ម្តងទៀតក៏ដោយ។"
                    : "A name you edit stays the same even when the customer opens the Telegram bot with /start again."}
                </p>

                <label
                  htmlFor="customer-phone"
                  className="flex flex-col gap-1.5 text-body-2-medium text-text-secondary"
                >
                  {isKm ? "ទូរសព្ទ" : "Phone"}
                  <Input
                    id="customer-phone"
                    value={phone}
                    placeholder={isKm ? "ឧ. 012 345 678" : "e.g. 012 345 678"}
                    maxLength={32}
                    isDisabled={!canEdit}
                    onChange={(value) => setPhone(value)}
                  />
                </label>

                <label
                  htmlFor="customer-notes"
                  className="flex flex-col gap-1.5 text-body-2-medium text-text-secondary"
                >
                  {isKm ? "កំណត់ចំណាំ" : "Notes"}
                  <Textarea
                    id="customer-notes"
                    value={notes}
                    placeholder={
                      isKm
                        ? "ចំណូលចិត្តដឹកជញ្ជូន កំណត់ចំណាំ VIP ទំហំ..."
                        : "Delivery preferences, VIP notes, sizing..."
                    }
                    rows={3}
                    maxLength={2000}
                    isDisabled={!canEdit}
                    onChange={(value) => setNotes(value)}
                  />
                </label>

                {canEdit ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {detail.archivedAt ? (
                      <Button
                        variant="secondary"
                        size="small"
                        leadingIcon={RiInboxUnarchiveLine}
                        type="button"
                        disabled={updateCustomer.pending}
                        onClick={() => void handleArchiveToggle(false)}
                      >
                        {isKm ? "ស្តារអតិថិជន" : "Restore customer"}
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        size="small"
                        leadingIcon={RiArchiveLine}
                        type="button"
                        disabled={updateCustomer.pending}
                        onClick={() => setArchiveConfirmOpen(true)}
                      >
                        {isKm ? "ដាក់ក្នុងបណ្ណសារ" : "Archive"}
                      </Button>
                    )}
                    <LoadingButton
                      size="small"
                      isLoading={updateCustomer.pending}
                      type="submit"
                      disabled={!isDirty}
                    >
                      {isKm ? "រក្សាទុកការផ្លាស់ប្តូរ" : "Save changes"}
                    </LoadingButton>
                  </div>
                ) : null}
              </form>

              <div
                role="separator"
                className="h-px w-full shrink-0 bg-separator-border"
              />

              <div className="flex flex-col gap-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-body-medium text-text-primary">
                    {isKm ? "ឆានែលដែលបានភ្ជាប់" : "Connected channels"}
                  </h2>
                  <span className="text-body-2-regular text-text-tertiary tabular-nums">
                    {detail.channels.length}
                  </span>
                </div>
                {detail.channels.length === 0 ? (
                  <p className="text-body-2-regular text-text-tertiary">
                    {isKm
                      ? "មិនទាន់មានទំនាក់ទំនងពីឆានែលណាមួយទេ។"
                      : "No channel contacts recorded yet."}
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
                          className="flex items-center justify-between gap-3 rounded-lg bg-background-secondary-default px-3 py-2.5"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <ChannelBadge
                              channel={channel.provider}
                              locale={locale}
                            />
                            <div className="flex min-w-0 flex-col">
                              <span className="truncate text-body-medium text-text-primary">
                                {handle ?? channel.displayName ?? "Contact"}
                              </span>
                              <span className="truncate font-mono text-caption-1-regular text-text-tertiary tabular-nums">
                                ID {channel.externalUserId}
                              </span>
                            </div>
                          </div>
                          <span className="shrink-0 text-caption-1-regular text-text-tertiary tabular-nums">
                            {formatShortDate(channel.lastInteractionAt)}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              <div
                role="separator"
                className="h-px w-full shrink-0 bg-separator-border"
              />

              <div className="flex flex-col gap-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-body-medium text-text-primary">
                    {isKm ? "ការបញ្ជាទិញថ្មីៗ" : "Recent orders"}
                  </h2>
                  <span className="text-body-2-regular text-text-tertiary tabular-nums">
                    {detailQuery.loading && recentOrders.length === 0
                      ? "…"
                      : recentOrders.length}
                  </span>
                </div>

                {detailQuery.loading && recentOrders.length === 0 ? (
                  <div className="flex flex-col gap-2.5 py-1">
                    <Skeleton style={{ height: "44px" }} />
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{ width: "75%" }}
                    />
                  </div>
                ) : recentOrders.length === 0 ? (
                  <p className="py-1 text-body-2-regular text-text-tertiary">
                    {isKm
                      ? "អតិថិជននេះមិនទាន់មានការបញ្ជាទិញទេ។"
                      : "No orders placed by this customer yet."}
                  </p>
                ) : (
                  <div className="flex flex-col divide-y divide-separator-border">
                    {recentOrders.map((order) => {
                      const badge = ORDER_PAYMENT_BADGE[
                        order.paymentStatus
                      ] ?? {
                        label: order.paymentStatus,
                        labelKm: order.paymentStatus,
                        type: "gray" as const,
                      }
                      return (
                        <Link
                          key={order.id}
                          href={`/dashboard/orders/${encodeURIComponent(order.id)}`}
                          className="-mx-2 flex items-center justify-between gap-2 rounded-lg px-2 py-2.5 transition-none hover:bg-background-secondary-default"
                        >
                          <div className="flex min-w-0 flex-col gap-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-body-medium text-text-primary tabular-nums">
                                #{order.orderNumber}
                              </span>
                              <Chip
                                variant="caption"
                                color={chipColor(badge.type)}
                              >
                                {isKm ? badge.labelKm : badge.label}
                              </Chip>
                            </div>
                            <span className="text-caption-1-regular text-text-tertiary tabular-nums">
                              {formatShortDate(order.createdAt)}
                            </span>
                          </div>
                          <span className="shrink-0 text-body-medium text-text-primary tabular-nums">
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
              <Skeleton style={{ height: "64px" }} />
              <Skeleton
                shape="text"
                className="h-3.5"
                style={{ width: "80%" }}
              />
            </div>
          )}
        </DrawerBody>{" "}
      </Drawer>

      <ConfirmModal
        variant="danger"
        isOpen={archiveConfirmOpen}
        onOpenChange={setArchiveConfirmOpen}
        title={isKm ? "ដាក់អតិថិជនក្នុងបណ្ណសារ?" : "Archive customer?"}
        description={
          isKm
            ? "អតិថិជនក្នុងបណ្ណសារនៅតែមានក្នុងប្រវត្តិបញ្ជាទិញ ហើយត្រូវបានលាក់ពីបញ្ជីអតិថិជនសកម្មរហូតដល់ស្តារវិញ។"
            : "Archived customers stay in your order history and are hidden from the active customer list until restored."
        }
        confirmLabel={isKm ? "ដាក់ក្នុងបណ្ណសារ" : "Archive customer"}
        cancelLabel={isKm ? "បោះបង់" : "Cancel"}
        isLoading={updateCustomer.pending}
        onConfirm={() => void handleArchiveToggle(true)}
      />

      <ConfirmModal
        variant="danger"
        isOpen={leaveConfirmOpen}
        onOpenChange={setLeaveConfirmOpen}
        title={isKm ? "ចាកចេញដោយមិនរក្សាទុក?" : "Leave without saving?"}
        description={
          isKm
            ? "ការគ្រប់គ្រងស្លាកបើកក្នុងការកំណត់។ ការផ្លាស់ប្តូរឈ្មោះ ទូរសព្ទ និងកំណត់ចំណាំដែលមិនទាន់រក្សាទុកនឹងបាត់បង់។"
            : "Labels are managed in Settings. Your unsaved name, phone, and note changes will be lost."
        }
        confirmLabel={isKm ? "ចាកចេញ" : "Leave"}
        cancelLabel={isKm ? "បន្តកែសម្រួល" : "Keep editing"}
        onConfirm={() => onCreateLabel(newLabelName)}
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
  const canManageBot =
    !impersonation && hasStorePermission(role, "settings:bot")

  const [connectBotOpen, setConnectBotOpen] = React.useState(false)
  const [searchInput, setSearchInput] = React.useState("")
  const [debouncedQuery, setDebouncedQuery] = React.useState("")
  const [page, setPage] = React.useState(1)
  const [pageSize, setPageSize] = React.useState<number>(20)
  const [nowMs, setNowMs] = React.useState<number | null>(null)
  const [cachedSelected, setCachedSelected] =
    React.useState<CustomerSummaryDto | null>(null)

  const selectedCustomerId = searchParams.get("customer")
  const statusParam = searchParams.get("status")
  const statusFilter =
    CUSTOMER_STATUS_FILTERS.find((status) => status === statusParam) ?? "active"
  const selectedLabelId = searchParams.get("label") ?? undefined

  // Filters live in the URL so Settings can link to a label's customers.
  const setFilters = (next: {
    status?: CustomerStatusFilter
    labelId?: string | null
  }) => {
    const params = new URLSearchParams(searchParams.toString())
    if (next.status === "active") params.delete("status")
    else if (next.status) params.set("status", next.status)
    if (next.labelId === null) params.delete("label")
    else if (next.labelId) params.set("label", next.labelId)
    const query = params.toString()
    window.history.replaceState(
      null,
      "",
      query ? `${pathname}?${query}` : pathname
    )
    setPage(1)
  }

  const openCreateLabel = (name = "") => {
    // "Back to app" in Settings returns to this view.
    rememberSettingsReturnHref(`${pathname}?${searchParams.toString()}`)
    router.push(`/settings/labels?${new URLSearchParams({ new: name })}`)
  }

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
  // A deleted label must not keep filtering the list. Until labels load, trust
  // the URL so a linked filter doesn't flash the full list first.
  const activeLabelId =
    !labelsQuery.data ||
    storeLabels.some((label) => label.id === selectedLabelId)
      ? selectedLabelId
      : undefined

  const customersQuery = useCustomers(
    activeStore.id,
    {
      page,
      limit: pageSize,
      q: debouncedQuery,
      status: statusFilter,
      labelId: activeLabelId,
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

  const isKm = locale === "km"

  if (!canViewCustomers) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          figure="no-files"
          size="page"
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
          actions={
            <ButtonNextLink size="small" href="/dashboard/orders">
              {isKm ? "បើកការបញ្ជាទិញ" : "Open orders"}
            </ButtonNextLink>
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
    <Select
      aria-label={isKm ? "ចំនួនអតិថិជនក្នុងមួយទំព័រ" : "Customers per page"}
      className="min-w-24 justify-between tabular-nums"
      selectedKey={String(pageSize)}
      onSelectionChange={(key) => {
        const next = String(key)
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
        <SelectItem
          id={String(option)}
          key={option}
          textValue={isKm ? `${option} ក្នុងមួយទំព័រ` : `${option} per page`}
        >
          {isKm ? `${option} ក្នុងមួយទំព័រ` : `${option} per page`}
        </SelectItem>
      ))}
    </Select>
  )

  return (
    <>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-4 md:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h1
              className={cx(
                "text-title-1-medium text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {isKm ? "អតិថិជន" : "Customers"}
            </h1>
            <p className="text-body-regular text-text-secondary">
              {canEditCustomers
                ? isKm
                  ? "អតិថិជនត្រូវបានរក្សាទុកដោយស្វ័យប្រវត្តិពេលចុច /start លើបូត Telegram។"
                  : "Saved automatically when buyers tap /start in your Telegram bot or place an order."
                : isKm
                  ? "ទិដ្ឋភាពអតិថិជនសម្រាប់មើលប៉ុណ្ណោះតាមតួនាទីរបស់អ្នក។"
                  : "Read-only customer view for your role."}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <SegmentedControl
            className="max-w-full self-start overflow-x-auto"
            aria-label={isKm ? "តម្រងស្ថានភាពអតិថិជន" : "Customer status filters"}
            selectedKeys={[statusFilter]}
            onSelectionChange={(keys) => {
              const [next] = keys
              if (next != null)
                setFilters({ status: next as CustomerStatusFilter })
            }}
          >
            {filterTabs.map((tab) => (
              <SegmentedControlItem key={tab.id} id={tab.id}>
                <span>{tab.label}</span>
                <span className="ms-1 text-body-2-regular text-text-tertiary tabular-nums">
                  {tab.count}
                </span>
              </SegmentedControlItem>
            ))}
          </SegmentedControl>

          {storeLabels.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFilters({ labelId: null })}
                aria-pressed={!activeLabelId}
                className={cx(
                  "cursor-pointer rounded-full border px-2.5 py-0.5 text-body-2-medium transition-none",
                  !activeLabelId
                    ? "border-transparent bg-button-ghost-background text-button-ghost-foreground"
                    : "border-border-button-default bg-background-full text-text-secondary hover:bg-background-secondary-default/60"
                )}
              >
                {isKm ? "ស្លាកទាំងអស់" : "All labels"}
              </button>
              {storeLabels.map((label) => {
                const active = activeLabelId === label.id
                return (
                  <button
                    key={label.id}
                    type="button"
                    onClick={() =>
                      setFilters({ labelId: active ? null : label.id })
                    }
                    aria-pressed={active}
                    className={cx(
                      "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2 py-0.5 transition-none",
                      active
                        ? "border-transparent bg-button-ghost-background"
                        : "border-border-button-default bg-background-full hover:bg-background-secondary-default/60"
                    )}
                  >
                    <CustomerLabelText
                      label={label}
                      className="text-body-2-regular text-text-secondary"
                    />
                    <span className="text-caption-1-regular text-text-tertiary tabular-nums">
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

        <DataTableCard
          label={isKm ? "លទ្ធផលសរុប" : "Total results"}
          count={
            isKm
              ? `${totalItems} នាក់`
              : `${totalItems} ${totalItems === 1 ? "customer" : "customers"}`
          }
          countLoading={customersQuery.loading}
          isBusy={customersQuery.isPlaceholderData}
          search={
            <DataTableSearch
              value={searchInput}
              placeholder={isKm ? "ស្វែងរកអតិថិជន" : "Search customers"}
              aria-label={
                isKm
                  ? "ស្វែងរកឈ្មោះ @username លេខទូរសព្ទ លេខសម្គាល់..."
                  : "Search name, @username, phone, ID, notes"
              }
              clearLabel={
                isKm ? "សម្អាតការស្វែងរកអតិថិជន" : "Clear customer search"
              }
              onChange={(value) => setSearchInput(value)}
            />
          }
          footer={
            customers.length > 0 ? (
              <ListPagination
                page={page}
                limit={pageSize}
                totalItems={totalItems}
                onPageChange={setPage}
                isLoading={customersQuery.isPlaceholderData}
                aria-label={isKm ? "ទំព័រអតិថិជន" : "Customers pagination"}
                leftContent={pageSizeSelector}
              />
            ) : undefined
          }
        >
          {customersQuery.loading ? (
            <DataTableSkeleton
              label={isKm ? "កំពុងផ្ទុកអតិថិជន" : "Loading customers"}
              columns={6}
            />
          ) : customersQuery.error && customers.length === 0 ? (
            <DashboardQueryError
              title={isKm ? "មិនអាចផ្ទុកអតិថិជនបានទេ" : "Could not load customers"}
              message={customersQuery.error.message}
              onRetry={() => void customersQuery.refresh()}
              retrying={customersQuery.refreshing}
              framed={false}
            />
          ) : customers.length === 0 ? (
            <DataTableMessage>
              {debouncedQuery || statusFilter !== "active" || activeLabelId ? (
                <EmptyState
                  figure="no-results"
                  size="section"
                  title={
                    isKm ? "រកមិនឃើញអតិថិជនដែលត្រូវគ្នាទេ" : "No matching customers"
                  }
                  description={
                    isKm
                      ? "សាកល្បងប្តូរតម្រងស្ថានភាព សម្អាតពាក្យស្វែងរក ឬកំណត់តម្រងស្លាកឡើងវិញ។"
                      : "Try switching the status tab, clearing your search query, or resetting the label filter."
                  }
                  actions={
                    <Button
                      variant="secondary"
                      size="small"
                      onClick={() => {
                        setSearchInput("")
                        setDebouncedQuery("")
                        setFilters({ status: "active", labelId: null })
                      }}
                    >
                      {isKm ? "កំណត់តម្រងឡើងវិញ" : "Reset filters"}
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  figure="no-files"
                  size="section"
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
                  actions={
                    botUrl ? (
                      <ButtonLink
                        size="small"
                        trailingIcon={RiExternalLinkLine}
                        href={botUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {isKm ? "បើកបូត Telegram" : "Open Telegram bot"}
                      </ButtonLink>
                    ) : !activeStore.botConnected ? (
                      canManageBot ? (
                        <Button
                          size="small"
                          type="button"
                          onClick={() => setConnectBotOpen(true)}
                        >
                          {isKm ? "ភ្ជាប់បូត Telegram" : "Connect Telegram bot"}
                        </Button>
                      ) : undefined
                    ) : (
                      <ButtonNextLink size="small" href="/settings/channels">
                        {isKm ? "ភ្ជាប់បូត Telegram" : "Connect Telegram bot"}
                      </ButtonNextLink>
                    )
                  }
                />
              )}
            </DataTableMessage>
          ) : (
            <>
              {/* Compact mobile list (< md, verified cleanly down to 375px) */}
              <DataTableList className="md:hidden">
                {customers.map((customer) => {
                  const name = resolveDisplayName(customer)
                  const primary = customer.primaryChannel
                  const tgHandle =
                    primary?.provider === "telegram"
                      ? formatTelegramHandle(primary.username)
                      : null
                  return (
                    <div
                      key={customer.id}
                      className="relative flex items-center gap-3 px-3 py-3.5 transition-none hover:bg-background-secondary-default"
                    >
                      <PersonAvatar
                        name={name}
                        src={safeCustomerAvatar(customer.avatarUrl)}
                        size="lg"
                        className="size-10"
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setUrlCustomer(customer)}
                            className={cx(
                              "min-w-0 cursor-pointer truncate text-left text-body-medium text-text-primary outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-border-focus-ring focus-visible:after:ring-inset",
                              containsKhmer(name) && "leading-relaxed"
                            )}
                          >
                            {name}
                          </button>
                          <span className="shrink-0 text-body-medium text-text-primary tabular-nums">
                            {formatSpentTotals(customer, currency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="min-w-0 truncate font-mono text-body-2-regular text-text-tertiary tabular-nums">
                            {tgHandle ??
                              customer.phone ??
                              (primary ? `ID ${primary.externalUserId}` : "—")}
                          </span>
                          <span className="shrink-0 text-body-2-regular text-text-tertiary tabular-nums">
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
                        <CustomerLabelsCell
                          storeId={activeStore.id}
                          customerId={customer.id}
                          customerName={name}
                          labels={customer.labels}
                          availableLabels={storeLabels}
                          canEdit={canEditCustomers}
                          locale={locale}
                          impersonationSessionId={impersonation?.id}
                          onCreateLabel={openCreateLabel}
                          alwaysShowAdd
                        />
                      </div>
                    </div>
                  )
                })}
              </DataTableList>

              {/* Desktop table (>= md) */}
              <div className="hidden md:block">
                <Table
                  aria-label={isKm ? "តារាងអតិថិជន" : "Customers table"}
                  className="w-full min-w-184 table-fixed"
                >
                  <TableHeader>
                    <TableColumn isRowHeader className="w-1/5">
                      {isKm ? "អតិថិជន" : "Customer"}
                    </TableColumn>
                    <TableColumn className="w-[14%]">
                      {isKm ? "ស្លាក" : "Labels"}
                    </TableColumn>
                    <TableColumn className="w-[18%]">
                      {isKm ? "ឆានែល" : "Channel"}
                    </TableColumn>
                    <TableColumn className="w-[15%]">
                      {isKm ? "ទូរសព្ទ" : "Phone"}
                    </TableColumn>
                    <TableColumn className="w-[9%] text-end">
                      {isKm ? "ការបញ្ជាទិញ" : "Orders"}
                    </TableColumn>
                    <TableColumn className="w-[12%] text-end">
                      {isKm ? "សរុបចំណាយ" : "Total spent"}
                    </TableColumn>
                    <TableColumn className="w-[12%] text-end">
                      {isKm ? "ឃើញចុងក្រោយ" : "Last seen"}
                    </TableColumn>
                  </TableHeader>
                  <TableBody>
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
                        <TableRow
                          key={customer.id}
                          id={customer.id}
                          onAction={() => setUrlCustomer(customer)}
                          className="group/row cursor-pointer hover:bg-background-secondary-default"
                        >
                          <TableCell>
                            <div className="flex min-w-0 items-center gap-3">
                              <PersonAvatar
                                name={name}
                                src={safeCustomerAvatar(customer.avatarUrl)}
                                size="lg"
                              />
                              <div className="flex min-w-0 flex-col gap-0.5">
                                <div className="flex min-w-0 items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setUrlCustomer(customer)}
                                    className={cx(
                                      "w-fit cursor-pointer truncate rounded-sm text-left text-body-medium text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none",
                                      containsKhmer(name) && "leading-relaxed"
                                    )}
                                  >
                                    {name}
                                  </button>
                                  {customer.archivedAt ? (
                                    <Chip variant="caption" color="soft">
                                      {isKm ? "បានរក្សាទុក" : "Archived"}
                                    </Chip>
                                  ) : null}
                                </div>
                                {customer.notes ? (
                                  <span className="truncate text-body-2-regular text-text-tertiary">
                                    {customer.notes}
                                  </span>
                                ) : customer.languageCode ? (
                                  <span className="text-body-2-regular text-text-tertiary tabular-nums">
                                    Lang {customer.languageCode.toUpperCase()}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <CustomerLabelsCell
                              storeId={activeStore.id}
                              customerId={customer.id}
                              customerName={name}
                              labels={customer.labels}
                              availableLabels={storeLabels}
                              canEdit={canEditCustomers}
                              locale={locale}
                              impersonationSessionId={impersonation?.id}
                              onCreateLabel={openCreateLabel}
                            />
                          </TableCell>
                          <TableCell>
                            {primary ? (
                              <div className="flex min-w-0 flex-col gap-1">
                                <div className="flex items-center gap-1.5">
                                  <ChannelBadge
                                    channel={primary.provider}
                                    locale={locale}
                                  />
                                  {tgHandle ? (
                                    <span className="truncate font-mono text-body-2-regular text-text-secondary tabular-nums">
                                      {tgHandle}
                                    </span>
                                  ) : null}
                                </div>
                                <span className="truncate font-mono text-caption-1-regular text-text-tertiary tabular-nums">
                                  ID {primary.externalUserId}
                                </span>
                              </div>
                            ) : (
                              <span className="text-body-regular text-text-tertiary">
                                —
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {customer.phone ?? (
                              <span className="text-text-tertiary">—</span>
                            )}
                          </TableCell>
                          <TableCell className="text-end whitespace-nowrap tabular-nums">
                            {customer.orderCount}
                          </TableCell>
                          <TableCell className="text-end whitespace-nowrap">
                            <Chip
                              variant="subtle"
                              color="gray"
                              className="tabular-nums"
                            >
                              {formatSpentTotals(customer, currency)}
                            </Chip>
                          </TableCell>
                          <TableCell className="text-end whitespace-nowrap tabular-nums">
                            {lastSeenText}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </DataTableCard>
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
        onCreateLabel={openCreateLabel}
        currency={currency}
        locale={locale}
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
