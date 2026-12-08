"use client"

import * as React from "react"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Card } from "@workspace/ui/components/ui/card"
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { LinearProgress } from "@workspace/ui/components/ui/progress-bar"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { useStoreBilling } from "@/hooks"
import { formatMoney, type Currency } from "@/lib/hangbong-types"
import {
  matchCustomersToSegment,
  PLAN_CATALOG,
  type BroadcastCampaignRecord,
  type BroadcastSegmentFilter,
  type BroadcastStatus,
  type CrmCustomerRecord,
} from "@/lib/static-mvp-helpers"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { LinkSquare02Icon, Add01Icon, SentIcon } from "@hugeicons/core-free-icons";

const STATUS_META: Record<BroadcastStatus, { label: string; type: BadgeType }> =
  {
    draft: { label: "Draft", type: "gray" },
    scheduled: { label: "Scheduled", type: "blue" },
    sending: { label: "Sending", type: "amber" },
    paused: { label: "Paused", type: "orange" },
    completed: { label: "Completed", type: "green" },
    cancelled: { label: "Cancelled", type: "red" },
  }

const INACTIVE_DAY_OPTIONS = [
  { value: "any", label: "Any activity" },
  { value: "7", label: "7+ days inactive" },
  { value: "14", label: "14+ days inactive" },
  { value: "30", label: "30+ days inactive" },
] as const

function summarizeSegment(
  segment: BroadcastSegmentFilter,
  currency: Currency
): string {
  const parts: string[] = []
  if (segment.vipOnly) parts.push("VIP only")
  if (segment.tags.length > 0) parts.push(segment.tags.join(", "))
  if (segment.minSpendMinor > 0) {
    parts.push(`Min ${formatMoney(segment.minSpendMinor, currency)}`)
  }
  if (segment.inactiveDays !== null && segment.inactiveDays > 0) {
    parts.push(`${segment.inactiveDays}+ days inactive`)
  }
  if (segment.category) parts.push(segment.category)
  return parts.length > 0 ? parts.join(" · ") : "All active buyers"
}

function formatCampaignDate(iso: string | null): string {
  if (!iso) return ""
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function deliveryProgressPercent(campaign: BroadcastCampaignRecord): number {
  if (campaign.totalRecipients <= 0) return 0
  const processed =
    campaign.sentCount + campaign.failedCount + campaign.blockedCount
  return Math.min(100, Math.round((processed / campaign.totalRecipients) * 100))
}

export default function BroadcastsPage() {
  const { activeStore, currency, locale, orders } = useHangBong()
  const billingQuery = useStoreBilling(activeStore.id)
  const activePlanDef = React.useMemo(() => {
    const planCode = billingQuery.data?.entitlement.plan ?? "starter"
    if (planCode === "pro" || planCode === "growth") return PLAN_CATALOG[1]!
    return PLAN_CATALOG[0]!
  }, [billingQuery.data?.entitlement.plan])

  const [broadcasts, setBroadcasts] = React.useState<BroadcastCampaignRecord[]>(
    []
  )
  const [broadcastsUsedThisMonth, setBroadcastsUsedThisMonth] =
    React.useState(0)

  const customers = React.useMemo<CrmCustomerRecord[]>(() => {
    const grouped = new Map<string, CrmCustomerRecord>()
    for (const order of orders) {
      const key =
        order.telegramUserId != null
          ? `tg_${order.telegramUserId}`
          : order.telegramHandle
            ? `handle_${order.telegramHandle}`
            : `name_${order.customerName || order.id}`
      const existing = grouped.get(key)
      const [firstName = "Customer", ...rest] = (
        order.customerName || "Customer"
      )
        .trim()
        .split(/\s+/)
      const lastName = rest.join(" ")
      const isCounted =
        order.status !== "rejected" && order.status !== "expired"
      const spend = isCounted ? order.totalMinor : 0
      if (!existing) {
        grouped.set(key, {
          id: key,
          telegramUserId: order.telegramUserId ?? 0,
          telegramUsername: order.telegramHandle || "",
          firstName,
          lastName,
          phone: order.phone || "",
          languageCode: order.customerLanguage === "km" ? "km" : "en",
          tags: [],
          isVip: spend >= 25000,
          isBlacklisted: false,
          blacklistReason: "",
          savedAddresses: [],
          loyaltyPoints: 0,
          walletBalanceMinor: 0,
          lifetimeSpendMinor: spend,
          orderCount: 1,
          lastOrderAt: order.createdAt,
          purchasedCategories: [],
          loyaltyLedger: [],
          walletLedger: [],
          recentOrders: [],
        })
      } else {
        existing.orderCount += 1
        existing.lifetimeSpendMinor += spend
        if (existing.lifetimeSpendMinor >= 25000) existing.isVip = true
        if (
          order.createdAt &&
          (!existing.lastOrderAt || order.createdAt > existing.lastOrderAt)
        ) {
          existing.lastOrderAt = order.createdAt
        }
      }
    }
    return Array.from(grouped.values())
  }, [orders])

  const createBroadcast = React.useCallback(
    (
      input: Omit<
        BroadcastCampaignRecord,
        "id" | "createdAt" | "sentCount" | "failedCount" | "blockedCount"
      >
    ): BroadcastCampaignRecord => {
      const created: BroadcastCampaignRecord = {
        ...input,
        id: `bc_${Date.now().toString(36)}`,
        sentCount: 0,
        failedCount: 0,
        blockedCount: 0,
        createdAt: new Date().toISOString(),
      }
      setBroadcasts((prev) => [created, ...prev])
      setBroadcastsUsedThisMonth((prev) => prev + 1)
      return created
    },
    []
  )

  const updateBroadcastStatus = React.useCallback(
    (id: string, patch: Partial<BroadcastCampaignRecord>) => {
      setBroadcasts((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
      )
    },
    []
  )

  const [createOpen, setCreateOpen] = React.useState(false)
  const [name, setName] = React.useState("")
  const [vipOnly, setVipOnly] = React.useState(false)
  const [selectedTags, setSelectedTags] = React.useState<string[]>([])
  const [minSpendUsd, setMinSpendUsd] = React.useState("")
  const [inactiveDaysStr, setInactiveDaysStr] = React.useState("any")
  const [categoryStr, setCategoryStr] = React.useState("any")
  const [messageEn, setMessageEn] = React.useState("")
  const [messageKm, setMessageKm] = React.useState("")
  const [buttonLabel, setButtonLabel] = React.useState("")
  const [buttonUrl, setButtonUrl] = React.useState("")
  const [scheduledAt, setScheduledAt] = React.useState("")
  const [previewLang, setPreviewLang] = React.useState<"en" | "km">("en")

  const broadcastsRef = React.useRef(broadcasts)
  React.useEffect(() => {
    broadcastsRef.current = broadcasts
  }, [broadcasts])

  const hasSending = broadcasts.some((item) => item.status === "sending")

  React.useEffect(() => {
    if (!hasSending) return
    const timer = window.setInterval(() => {
      for (const campaign of broadcastsRef.current) {
        if (campaign.status !== "sending") continue
        const total = Math.max(1, campaign.totalRecipients)
        const processed =
          campaign.sentCount + campaign.failedCount + campaign.blockedCount
        const remaining = total - processed
        if (remaining <= 0) {
          updateBroadcastStatus(campaign.id, { status: "completed" })
          continue
        }
        const batchSize = Math.min(remaining, Math.max(2, Math.ceil(total / 6)))
        let addFailed = 0
        let addBlocked = 0
        if (total >= 10 && remaining > 2) {
          if (processed % 11 === 0) addBlocked = 1
          else if (processed % 17 === 0) addFailed = 1
        }
        const addSent = Math.max(0, batchSize - addFailed - addBlocked)
        const nextSent = campaign.sentCount + addSent
        const nextFailed = campaign.failedCount + addFailed
        const nextBlocked = campaign.blockedCount + addBlocked
        const done = nextSent + nextFailed + nextBlocked >= total
        updateBroadcastStatus(campaign.id, {
          sentCount: nextSent,
          failedCount: nextFailed,
          blockedCount: nextBlocked,
          status: done ? "completed" : "sending",
        })
        if (done) {
          toast.success({
            heading: `Broadcast "${campaign.name}" completed`,
          })
        }
      }
    }, 850)
    return () => window.clearInterval(timer)
  }, [hasSending, updateBroadcastStatus])

  const availableTags = React.useMemo(() => {
    const set = new Set<string>(["VIP", "Repeat", "Phnom Penh", "Wholesale"])
    for (const c of customers) {
      for (const tag of c.tags) {
        if (tag.trim()) set.add(tag.trim())
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [customers])

  const availableCategories = React.useMemo(() => {
    const set = new Set<string>()
    for (const c of customers) {
      for (const cat of c.purchasedCategories) {
        if (cat.trim()) set.add(cat.trim())
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [customers])

  const blacklistedCount = React.useMemo(
    () => customers.filter((c) => c.isBlacklisted).length,
    [customers]
  )

  const draftSegment = React.useMemo<BroadcastSegmentFilter>(() => {
    const parsedSpend = Number.parseFloat(minSpendUsd)
    const minSpendMinor =
      Number.isFinite(parsedSpend) && parsedSpend > 0
        ? Math.round(parsedSpend * 100)
        : 0
    const inactiveDays =
      inactiveDaysStr === "any"
        ? null
        : Number.parseInt(inactiveDaysStr, 10) || null
    return {
      vipOnly,
      tags: selectedTags,
      minSpendMinor,
      inactiveDays,
      category: categoryStr === "any" ? null : categoryStr,
    }
  }, [categoryStr, inactiveDaysStr, minSpendUsd, selectedTags, vipOnly])

  const matchedCustomers = React.useMemo(
    () => matchCustomersToSegment(customers, draftSegment),
    [customers, draftSegment]
  )

  const quotaMax = Math.max(1, activePlanDef.maxBroadcastsPerMonth)
  const quotaUsed = broadcastsUsedThisMonth
  const quotaPercent = Math.min(100, Math.round((quotaUsed / quotaMax) * 100))
  const quotaExhausted = quotaUsed >= quotaMax

  const resetForm = () => {
    setName("")
    setVipOnly(false)
    setSelectedTags([])
    setMinSpendUsd("")
    setInactiveDaysStr("any")
    setCategoryStr("any")
    setMessageEn("")
    setMessageKm("")
    setButtonLabel("")
    setButtonUrl(
      activeStore.slug
        ? `https://t.me/${activeStore.slug}_bot?start=catalog`
        : ""
    )
    setScheduledAt("")
    setPreviewLang("en")
  }

  const openCreateDialog = () => {
    resetForm()
    setCreateOpen(true)
  }

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    )
  }

  const handleSubmitBroadcast = (mode: "draft" | "send") => {
    const cleanName = name.trim()
    const cleanEn = messageEn.trim()
    const cleanKm = messageKm.trim()
    if (!cleanName) {
      toast.warning({ heading: "Campaign name is required" })
      return
    }
    if (!cleanEn && !cleanKm) {
      toast.warning({
        heading: "Write at least an English or Khmer broadcast message",
      })
      return
    }
    if (mode === "send" && quotaExhausted) {
      toast.warning({
        heading: "Monthly broadcast quota reached",
        description: `Your ${activePlanDef.name} plan allows ${quotaMax} broadcasts per month.`,
      })
      return
    }
    const targetCount = matchedCustomers.length
    if (mode === "send" && targetCount === 0) {
      toast.warning({
        heading: "No active customers match this segment",
        description: "Broaden the audience filters before sending.",
      })
      return
    }
    const isoSchedule = scheduledAt ? new Date(scheduledAt).toISOString() : null
    const status: BroadcastStatus =
      mode === "send" ? "sending" : isoSchedule ? "scheduled" : "draft"

    createBroadcast({
      name: cleanName,
      segment: draftSegment,
      messageEn: cleanEn,
      messageKm: cleanKm,
      buttonLabel: buttonLabel.trim(),
      buttonUrl: buttonUrl.trim(),
      status,
      totalRecipients: targetCount,
      scheduledAt: mode === "send" ? null : isoSchedule,
    })

    toast.success({
      heading:
        mode === "send"
          ? `Sending "${cleanName}" to ${targetCount} buyers`
          : status === "scheduled"
            ? `Scheduled "${cleanName}"`
            : `Saved "${cleanName}" as draft`,
    })
    setCreateOpen(false)
  }

  const handleStartSending = (campaign: BroadcastCampaignRecord) => {
    if (campaign.totalRecipients <= 0) {
      toast.warning({ heading: "This campaign has no matched recipients" })
      return
    }
    if (
      (campaign.status === "draft" || campaign.status === "scheduled") &&
      quotaExhausted
    ) {
      toast.warning({
        heading: "Monthly broadcast quota reached",
        description: `Upgrade your plan to send more than ${quotaMax} broadcasts per month.`,
      })
      return
    }
    updateBroadcastStatus(campaign.id, { status: "sending" })
    toast.info({ heading: `Started delivering "${campaign.name}"` })
  }

  const inactiveLabel =
    INACTIVE_DAY_OPTIONS.find((opt) => opt.value === inactiveDaysStr)?.label ??
    "Any activity"

  const previewBody =
    previewLang === "km"
      ? messageKm.trim() ||
        messageEn.trim() ||
        "សារផ្សព្វផ្សាយ Telegram នឹងបង្ហាញនៅទីនេះ។"
      : messageEn.trim() ||
        messageKm.trim() ||
        "Your Telegram promotional message preview appears here."

  return (
    <>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-4 md:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h1
            className={cn(
              "text-title-mini-medium text-text-primary",
              locale === "km" && "leading-relaxed"
            )}
          >
            {locale === "km"
              ? "ការផ្សព្វផ្សាយតាម Telegram"
              : "Promotional broadcasts"}
          </h1>
          <Button
            type="button"
            mode="primary"
            size="small"
            iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
            onClick={openCreateDialog}
          >
            New broadcast
          </Button>
        </div>

        <Card className="flex flex-col gap-2.5 border border-border-gray p-4 shadow-none">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="text-body-small-medium text-text-primary">
                Monthly broadcast quota
              </span>
              <Badge title={activePlanDef.name} type="blue" size="micro" />
            </div>
            <span className="text-body-small-medium text-text-primary tabular-nums">
              {quotaUsed} / {quotaMax} sent this month
            </span>
          </div>
          <LinearProgress
            value={quotaPercent}
            size="md"
            label="Monthly broadcast quota"
            fill={quotaPercent >= 90 ? "bg-amber-base" : "bg-fill-primary"}
          />
          <span className="text-body-mini-regular text-text-tertiary">
            Rate-limited Telegram delivery automatically skips blacklisted
            buyers ({blacklistedCount} excluded).
          </span>
        </Card>

        {broadcasts.length === 0 ? (
          <Card className="border border-border-gray p-6 shadow-none">
            <EmptyState
              size="section"
              icon="share"
              title="No broadcast campaigns yet"
              description="Segment VIP or inactive buyers and send bilingual Telegram announcements."
              action={
                <Button
                  type="button"
                  mode="secondary"
                  size="small"
                  onClick={openCreateDialog}
                >
                  Create first broadcast
                </Button>
              }
            />
          </Card>
        ) : (
          <>
            <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary md:hidden">
              {broadcasts.map((campaign) => {
                const statusMeta = STATUS_META[campaign.status]
                const pct = deliveryProgressPercent(campaign)
                return (
                  <div
                    key={campaign.id}
                    className="flex flex-col gap-3 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate text-body-small-medium text-text-primary">
                          {campaign.name}
                        </span>
                        <span className="text-body-mini-regular text-text-secondary">
                          {summarizeSegment(campaign.segment, currency)}
                        </span>
                      </div>
                      <Badge
                        title={statusMeta.label}
                        type={statusMeta.type}
                        size="small"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <LinearProgress
                        value={pct}
                        size="sm"
                        label={`Delivery progress for ${campaign.name}`}
                        fill={
                          campaign.status === "completed"
                            ? "bg-green-base"
                            : campaign.status === "paused"
                              ? "bg-amber-base"
                              : "bg-fill-primary"
                        }
                      />
                      <div className="flex flex-wrap items-center justify-between gap-1 text-body-micro-regular text-text-tertiary tabular-nums">
                        <span>
                          {campaign.sentCount} sent · {campaign.failedCount}{" "}
                          failed · {campaign.blockedCount} blocked
                        </span>
                        <span>
                          {campaign.totalRecipients} targeted ({pct}%)
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {(campaign.status === "draft" ||
                        campaign.status === "scheduled") && (
                        <>
                          <Button
                            type="button"
                            mode="ghost"
                            size="small"
                            onClick={() =>
                              updateBroadcastStatus(campaign.id, {
                                status: "cancelled",
                              })
                            }
                          >
                            Cancel
                          </Button>
                          <Button
                            type="button"
                            mode="secondary"
                            size="small"
                            onClick={() => handleStartSending(campaign)}
                          >
                            Send now
                          </Button>
                        </>
                      )}
                      {campaign.status === "sending" && (
                        <>
                          <Button
                            type="button"
                            mode="ghost"
                            size="small"
                            onClick={() =>
                              updateBroadcastStatus(campaign.id, {
                                status: "cancelled",
                              })
                            }
                          >
                            Cancel
                          </Button>
                          <Button
                            type="button"
                            mode="secondary"
                            size="small"
                            onClick={() =>
                              updateBroadcastStatus(campaign.id, {
                                status: "paused",
                              })
                            }
                          >
                            Pause
                          </Button>
                        </>
                      )}
                      {campaign.status === "paused" && (
                        <>
                          <Button
                            type="button"
                            mode="ghost"
                            size="small"
                            onClick={() =>
                              updateBroadcastStatus(campaign.id, {
                                status: "cancelled",
                              })
                            }
                          >
                            Cancel
                          </Button>
                          <Button
                            type="button"
                            mode="secondary"
                            size="small"
                            onClick={() => handleStartSending(campaign)}
                          >
                            Resume
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary md:block">
              <table className="w-full table-fixed border-collapse text-left">
                <thead>
                  <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                    <th className="w-[25%] px-4 py-2.5 font-medium">
                      Campaign
                    </th>
                    <th className="w-[21%] px-4 py-2.5 font-medium">
                      Segment
                    </th>
                    <th className="w-[12%] px-4 py-2.5 font-medium">Status</th>
                    <th className="w-[24%] px-4 py-2.5 font-medium">
                      Delivery progress
                    </th>
                    <th className="w-[18%] px-4 py-2.5 text-right font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-gray">
                  {broadcasts.map((campaign) => {
                    const statusMeta = STATUS_META[campaign.status]
                    const pct = deliveryProgressPercent(campaign)
                    return (
                      <tr
                        key={campaign.id}
                        className="transition-none hover:bg-control-hover/40"
                      >
                        <td className="px-4 py-3">
                          <div className="flex flex-col gap-0.5">
                            <span className="truncate text-body-small-medium text-text-primary">
                              {campaign.name}
                            </span>
                            <span className="truncate text-body-micro-regular text-text-tertiary tabular-nums">
                              {campaign.scheduledAt &&
                              campaign.status === "scheduled"
                                ? `Scheduled ${formatCampaignDate(campaign.scheduledAt)}`
                                : formatCampaignDate(campaign.createdAt)}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="line-clamp-2 text-body-mini-regular text-text-secondary">
                            {summarizeSegment(campaign.segment, currency)}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            title={statusMeta.label}
                            type={statusMeta.type}
                            size="small"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center gap-2">
                              <LinearProgress
                                value={pct}
                                size="sm"
                                label={`Delivery progress for ${campaign.name}`}
                                fill={
                                  campaign.status === "completed"
                                    ? "bg-green-base"
                                    : campaign.status === "paused"
                                      ? "bg-amber-base"
                                      : "bg-fill-primary"
                                }
                              />
                              <span className="min-w-8 text-right text-body-micro-medium text-text-secondary tabular-nums">
                                {pct}%
                              </span>
                            </div>
                            <span className="truncate text-body-micro-regular text-text-tertiary tabular-nums">
                              {campaign.sentCount}/{campaign.totalRecipients}{" "}
                              sent · {campaign.failedCount} failed ·{" "}
                              {campaign.blockedCount} blocked
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {(campaign.status === "draft" ||
                              campaign.status === "scheduled") && (
                              <>
                                <Button
                                  type="button"
                                  mode="secondary"
                                  size="micro"
                                  onClick={() => handleStartSending(campaign)}
                                >
                                  Send now
                                </Button>
                                <Button
                                  type="button"
                                  mode="ghost"
                                  size="micro"
                                  onClick={() =>
                                    updateBroadcastStatus(campaign.id, {
                                      status: "cancelled",
                                    })
                                  }
                                >
                                  Cancel
                                </Button>
                              </>
                            )}
                            {campaign.status === "sending" && (
                              <>
                                <Button
                                  type="button"
                                  mode="secondary"
                                  size="micro"
                                  onClick={() =>
                                    updateBroadcastStatus(campaign.id, {
                                      status: "paused",
                                    })
                                  }
                                >
                                  Pause
                                </Button>
                                <Button
                                  type="button"
                                  mode="ghost"
                                  size="micro"
                                  onClick={() =>
                                    updateBroadcastStatus(campaign.id, {
                                      status: "cancelled",
                                    })
                                  }
                                >
                                  Cancel
                                </Button>
                              </>
                            )}
                            {campaign.status === "paused" && (
                              <>
                                <Button
                                  type="button"
                                  mode="secondary"
                                  size="micro"
                                  onClick={() => handleStartSending(campaign)}
                                >
                                  Resume
                                </Button>
                                <Button
                                  type="button"
                                  mode="ghost"
                                  size="micro"
                                  onClick={() =>
                                    updateBroadcastStatus(campaign.id, {
                                      status: "cancelled",
                                    })
                                  }
                                >
                                  Cancel
                                </Button>
                              </>
                            )}
                            {(campaign.status === "completed" ||
                              campaign.status === "cancelled") && (
                              <span className="text-body-mini-regular text-text-tertiary">
                                —
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent
          variant="structured"
          size="lg"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle>New promotional broadcast</DialogTitle>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              Build a targeted audience segment and compose a bilingual Telegram
              announcement.
            </DialogDescription>
          </DialogHeader>

          <DialogBody className="flex max-h-[68vh] flex-col gap-5 overflow-y-auto">
            <Input
              label="Campaign name"
              placeholder="Weekend fresh roast drop"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />

            <div className="flex flex-col gap-3 rounded-lg bg-bg-secondary p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-body-small-medium text-text-primary">
                  Audience segment builder
                </span>
                <div className="flex items-center gap-2">
                  <Badge
                    title={`${matchedCustomers.length} matched`}
                    type={matchedCustomers.length > 0 ? "blue" : "amber"}
                    size="small"
                    className="tabular-nums"
                  />
                </div>
              </div>

              <p className="text-body-mini-regular text-text-tertiary">
                Blacklisted customers ({blacklistedCount}) are always excluded
                from broadcast delivery.
              </p>

              <Switch
                title="VIP buyers only"
                slim
                checked={vipOnly}
                onCheckedChange={setVipOnly}
              />

              <div className="flex flex-col gap-1.5">
                <span className="text-body-mini-medium text-text-secondary">
                  Match any customer tag
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {availableTags.map((tag) => {
                    const active = selectedTags.includes(tag)
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleTag(tag)}
                        className={cn(
                          "cursor-pointer rounded-full border px-2.5 py-1 text-body-mini-medium transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-ring",
                          active
                            ? "border-blue-border bg-blue-muted-fill text-blue-emphasis"
                            : "border-border-gray bg-bg-primary text-text-secondary hover:bg-control-hover"
                        )}
                      >
                        {tag}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid items-start gap-3 sm:grid-cols-3">
                <Input
                  label="Min lifetime spend (USD)"
                  type="number"
                  min="0"
                  step="5"
                  placeholder="0"
                  value={minSpendUsd}
                  onChange={(event) => setMinSpendUsd(event.target.value)}
                  reserveFeedbackSpace
                />

                <div className="flex flex-col gap-2">
                  <span className="text-body-small-medium text-text-primary">
                    Inactive period
                  </span>
                  <Dropdown>
                    <Dropdown.Trigger
                      fullSizeAndButtonWithChevronToTheRight
                      size="regular"
                    >
                      {inactiveLabel}
                    </Dropdown.Trigger>
                    <Dropdown.Content fullWidth>
                      <Dropdown.RadioGroup
                        value={inactiveDaysStr}
                        onValueChange={setInactiveDaysStr}
                      >
                        {INACTIVE_DAY_OPTIONS.map((opt) => (
                          <Dropdown.RadioItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </Dropdown.RadioItem>
                        ))}
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown>
                </div>

                <div className="flex flex-col gap-2">
                  <span className="text-body-small-medium text-text-primary">
                    Past category
                  </span>
                  <Dropdown>
                    <Dropdown.Trigger
                      fullSizeAndButtonWithChevronToTheRight
                      size="regular"
                    >
                      {categoryStr === "any" ? "Any category" : categoryStr}
                    </Dropdown.Trigger>
                    <Dropdown.Content fullWidth>
                      <Dropdown.RadioGroup
                        value={categoryStr}
                        onValueChange={setCategoryStr}
                      >
                        <Dropdown.RadioItem value="any">
                          Any category
                        </Dropdown.RadioItem>
                        {availableCategories.map((cat) => (
                          <Dropdown.RadioItem key={cat} value={cat}>
                            {cat}
                          </Dropdown.RadioItem>
                        ))}
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-body-small-medium text-text-primary">
                Message
              </span>
              <div className="flex flex-col gap-2.5">
                <Textarea
                  label={
                    <span className="text-body-mini-medium text-text-secondary">
                      English
                    </span>
                  }
                  placeholder="Fresh Mondulkiri harvest just arrived. Use code WELCOME10 for 10% off."
                  value={messageEn}
                  onChange={(event) => setMessageEn(event.target.value)}
                  rows={3}
                />
                <Textarea
                  label={
                    <span className="text-body-mini-medium text-text-secondary">
                      Khmer
                    </span>
                  }
                  placeholder="កាហ្វេមណ្ឌលគិរីលីងថ្មីទើបមកដល់។ ប្រើកូដ WELCOME10 ដើម្បីទទួលបានបញ្ចុះតម្លៃ ១០%។"
                  value={messageKm}
                  onChange={(event) => setMessageKm(event.target.value)}
                  rows={3}
                  contentClassName="leading-relaxed"
                />
              </div>
            </div>

            <div className="grid items-start gap-3 sm:grid-cols-3">
              <Input
                label="Inline CTA label (optional)"
                placeholder="Shop new roast"
                value={buttonLabel}
                onChange={(event) => setButtonLabel(event.target.value)}
                reserveFeedbackSpace
              />
              <Input
                label="CTA URL (optional)"
                placeholder="https://t.me/yourstore_bot"
                value={buttonUrl}
                onChange={(event) => setButtonUrl(event.target.value)}
                reserveFeedbackSpace
              />
              <Input
                label="Schedule (optional)"
                type="datetime-local"
                value={scheduledAt}
                onChange={(event) => setScheduledAt(event.target.value)}
                hint="Used when saving as scheduled"
                reserveFeedbackSpace
              />
            </div>

            <Separator />

            <div className="flex flex-col gap-2.5 rounded-xl bg-bg-secondary p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-body-small-medium text-text-primary">
                  Telegram message preview
                </span>
                <Dropdown>
                  <Dropdown.Trigger buttonWithChevron size="micro">
                    {previewLang === "en" ? "English" : "Khmer"}
                  </Dropdown.Trigger>
                  <Dropdown.Content align="end" size={140}>
                    <Dropdown.RadioGroup
                      value={previewLang}
                      onValueChange={(val) =>
                        setPreviewLang(val as "en" | "km")
                      }
                    >
                      <Dropdown.RadioItem value="en">
                        English
                      </Dropdown.RadioItem>
                      <Dropdown.RadioItem value="km">Khmer</Dropdown.RadioItem>
                    </Dropdown.RadioGroup>
                  </Dropdown.Content>
                </Dropdown>
              </div>

              <div className="flex max-w-md flex-col gap-2 rounded-xl bg-bg-primary p-3.5">
                <span className="text-body-mini-medium text-blue-emphasis">
                  {activeStore.name || "Store bot"}
                </span>
                <p
                  className={cn(
                    "whitespace-pre-wrap text-body-small-regular text-text-primary",
                    previewLang === "km" && "leading-relaxed"
                  )}
                >
                  {previewBody}
                </p>
                {buttonLabel.trim() ? (
                  <div className="flex items-center justify-center gap-1.5 rounded-lg bg-blue-muted-fill px-3 py-2 text-body-mini-medium text-blue-emphasis">
                    <span className="truncate">{buttonLabel.trim()}</span>
                    <HugeiconsIcon icon={LinkSquare02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5 shrink-0" />
                  </div>
                ) : null}
              </div>
            </div>
          </DialogBody>

          <DialogFooter divider>
            <Button
              type="button"
              mode="ghost"
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              mode="secondary"
              onClick={() => handleSubmitBroadcast("draft")}
            >
              Save draft
            </Button>
            <Button
              type="button"
              mode="primary"
              iconStart={<HugeiconsIcon icon={SentIcon} strokeWidth={2} aria-hidden="true" />}
              onClick={() => handleSubmitBroadcast("send")}
            >
              Send broadcast
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
