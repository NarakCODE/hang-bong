"use client"

import * as React from "react"
import {
  MapPinIcon,
  SlidersHorizontalIcon
} from "lucide-react"

import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Card } from "@workspace/ui/components/ui/card"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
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
import { useDrawerStore } from "@workspace/ui/components/ui/drawer"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { SummaryMetricCard } from "@/components/dashboard/summary-primitives"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { containsKhmer } from "@/components/inbox/inbox-utils"
import { formatMoney, getUserAvatarUrl } from "@/lib/hangbong-types"
import type {
  CrmCustomerRecord,
  CustomerSavedAddress,
  StoreLoyaltyConfig,
} from "@/lib/static-mvp-helpers"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { LinkSquare02Icon, Add01Icon, Delete02Icon, Cancel01Icon } from "@hugeicons/core-free-icons";

type CustomerSegmentTab = "all" | "vip" | "repeat" | "blacklisted"

const ORDER_STATUS_BADGE: Record<string, { label: string; type: BadgeType }> = {
  paid: { label: "Paid", type: "green" },
  completed: { label: "Completed", type: "green" },
  preparing: { label: "Preparing", type: "blue" },
  shipped: { label: "Out for delivery", type: "cyan" },
  pending_payment: { label: "Pending QR", type: "amber" },
  awaiting_verification: { label: "Awaiting slip", type: "amber" },
  cancelled: { label: "Cancelled", type: "gray" },
  rejected: { label: "Rejected", type: "red" },
}

function fullCustomerName(customer: CrmCustomerRecord): string {
  const name = `${customer.firstName} ${customer.lastName}`.trim()
  return name || customer.telegramUsername || `Customer ${customer.telegramUserId}`
}

function formatShortDate(iso: string | null): string {
  if (!iso) return "No orders yet"
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

function isRepeatCustomer(customer: CrmCustomerRecord): boolean {

  return (
    !customer.isBlacklisted &&
    (customer.orderCount >= 2 || customer.tags.includes("Repeat"))
  )
}

const DEFAULT_LOYALTY_CONFIG: StoreLoyaltyConfig = {
  enabled: false,
  earnPointsPerUsd: 10,
  redeemMinorPerPoint: 1,
  vipSpendThresholdMinor: 25000,
  cashbackPercent: 3,
}

export default function CustomersPage() {
  const { currency, locale, orders, ownerProfile } = useHangBong()
  const [customerOverrides, setCustomerOverrides] = React.useState<
    Record<string, Partial<CrmCustomerRecord>>
  >({})
  const [loyaltyConfig, setLoyaltyConfig] = React.useState<StoreLoyaltyConfig>(
    DEFAULT_LOYALTY_CONFIG
  )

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
      const orderEntry = {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        totalMinor: order.totalMinor,
        createdAt: order.createdAt,
      }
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
          isVip: spend >= loyaltyConfig.vipSpendThresholdMinor,
          isBlacklisted: false,
          blacklistReason: "",
          savedAddresses: order.address
            ? [
                {
                  id: `addr_${order.id}`,
                  label: "Delivery",
                  address: order.address,
                  deliveryNote: order.note ?? "",
                  lat: null,
                  lng: null,
                },
              ]
            : [],
          loyaltyPoints: 0,
          walletBalanceMinor: 0,
          lifetimeSpendMinor: spend,
          orderCount: 1,
          lastOrderAt: order.createdAt,
          purchasedCategories: [],
          loyaltyLedger: [],
          walletLedger: [],
          recentOrders: [orderEntry],
        })
      } else {
        existing.orderCount += 1
        existing.lifetimeSpendMinor += spend
        if (
          existing.lifetimeSpendMinor >= loyaltyConfig.vipSpendThresholdMinor
        ) {
          existing.isVip = true
        }
        if (!existing.phone && order.phone) existing.phone = order.phone
        if (
          order.createdAt &&
          (!existing.lastOrderAt || order.createdAt > existing.lastOrderAt)
        ) {
          existing.lastOrderAt = order.createdAt
        }
        if (existing.recentOrders.length < 10) {
          existing.recentOrders.push(orderEntry)
        }
      }
    }
    return Array.from(grouped.values()).map((base) => {
      const override = customerOverrides[base.id]
      return override ? { ...base, ...override } : base
    })
  }, [customerOverrides, loyaltyConfig.vipSpendThresholdMinor, orders])

  const updateCustomer = React.useCallback(
    (customerId: string, patch: Partial<CrmCustomerRecord>) => {
      setCustomerOverrides((prev) => ({
        ...prev,
        [customerId]: {
          ...(prev[customerId] ?? {}),
          ...patch,
        },
      }))
    },
    []
  )

  const addCustomerAddress = React.useCallback(
    (customerId: string, address: Omit<CustomerSavedAddress, "id">) => {
      const current = customers.find((c) => c.id === customerId)
      if (!current) return
      updateCustomer(customerId, {
        savedAddresses: [
          ...current.savedAddresses,
          {
            ...address,
            id: `addr_${Date.now().toString(36)}`,
          },
        ],
      })
    },
    [customers, updateCustomer]
  )

  const removeCustomerAddress = React.useCallback(
    (customerId: string, addressId: string) => {
      const current = customers.find((c) => c.id === customerId)
      if (!current) return
      updateCustomer(customerId, {
        savedAddresses: current.savedAddresses.filter((a) => a.id !== addressId),
      })
    },
    [customers, updateCustomer]
  )

  const adjustCustomerPoints = React.useCallback(
    (customerId: string, pointsDelta: number, reason: string) => {
      const current = customers.find((c) => c.id === customerId)
      if (!current) return
      const nextPoints = Math.max(0, current.loyaltyPoints + pointsDelta)
      updateCustomer(customerId, {
        loyaltyPoints: nextPoints,
        loyaltyLedger: [
          {
            id: `loy_${Date.now().toString(36)}`,
            pointsDelta,
            balanceAfter: nextPoints,
            reason: reason || "Manual adjustment",
            actorName: ownerProfile.name || "Store Owner",
            createdAt: new Date().toISOString(),
          },
          ...current.loyaltyLedger,
        ],
      })
    },
    [customers, ownerProfile.name, updateCustomer]
  )

  const adjustCustomerWallet = React.useCallback(
    (customerId: string, amountMinorDelta: number, reason: string) => {
      const current = customers.find((c) => c.id === customerId)
      if (!current) return
      const nextBalance = Math.max(
        0,
        current.walletBalanceMinor + amountMinorDelta
      )
      updateCustomer(customerId, {
        walletBalanceMinor: nextBalance,
        walletLedger: [
          {
            id: `wal_${Date.now().toString(36)}`,
            amountMinorDelta,
            balanceAfterMinor: nextBalance,
            reason: reason || "Manual store credit adjustment",
            actorName: ownerProfile.name || "Store Owner",
            createdAt: new Date().toISOString(),
          },
          ...current.walletLedger,
        ],
      })
    },
    [customers, ownerProfile.name, updateCustomer]
  )

  const toggleCustomerBlacklist = React.useCallback(
    (customerId: string, blacklisted: boolean, reason: string) => {
      updateCustomer(customerId, {
        isBlacklisted: blacklisted,
        blacklistReason: blacklisted ? reason : "",
      })
    },
    [updateCustomer]
  )

  const updateLoyaltyConfig = React.useCallback(
    (patch: Partial<StoreLoyaltyConfig>) => {
      setLoyaltyConfig((prev) => ({ ...prev, ...patch }))
    },
    []
  )

  const [segmentTab, setSegmentTab] = React.useState<CustomerSegmentTab>("all")
  const [searchQuery, setSearchQuery] = React.useState("")
  const [selectedTag, setSelectedTag] = React.useState<string>("all")

  const [selectedCustomerId, setSelectedCustomerId] = React.useState<
    string | null
  >(null)
  const [sheetOpen, setSheetOpen] = React.useState(false)
  const [lastViewedCustomer, setLastViewedCustomer] =
    React.useState<CrmCustomerRecord | null>(null)

  const [loyaltyDialogOpen, setLoyaltyDialogOpen] = React.useState(false)
  const [loyaltyEnabled, setLoyaltyEnabled] = React.useState(
    loyaltyConfig.enabled
  )
  const [earnPointsInput, setEarnPointsInput] = React.useState(
    String(loyaltyConfig.earnPointsPerUsd)
  )
  const [redeemMinorInput, setRedeemMinorInput] = React.useState(
    String(loyaltyConfig.redeemMinorPerPoint)
  )
  const [vipThresholdUsdInput, setVipThresholdUsdInput] = React.useState(
    (loyaltyConfig.vipSpendThresholdMinor / 100).toFixed(2)
  )
  const [cashbackInput, setCashbackInput] = React.useState(
    String(loyaltyConfig.cashbackPercent)
  )

  const [phoneDraft, setPhoneDraft] = React.useState("")
  const [newTagDraft, setNewTagDraft] = React.useState("")

  const [addressFormOpen, setAddressFormOpen] = React.useState(false)
  const [addrLabel, setAddrLabel] = React.useState("")
  const [addrText, setAddrText] = React.useState("")
  const [addrNote, setAddrNote] = React.useState("")
  const [addrLat, setAddrLat] = React.useState("")
  const [addrLng, setAddrLng] = React.useState("")

  const [pointsDeltaInput, setPointsDeltaInput] = React.useState("50")
  const [pointsReasonInput, setPointsReasonInput] = React.useState("")
  const [walletUsdInput, setWalletUsdInput] = React.useState("5.00")
  const [walletReasonInput, setWalletReasonInput] = React.useState("")

  const [blacklistDialogOpen, setBlacklistDialogOpen] = React.useState(false)
  const [blacklistReasonDraft, setBlacklistReasonDraft] = React.useState("")

  const activeCustomer = React.useMemo(() => {
    const found = selectedCustomerId
      ? customers.find((c) => c.id === selectedCustomerId) ?? null
      : null
    return found ?? lastViewedCustomer
  }, [customers, lastViewedCustomer, selectedCustomerId])

  const openCustomerSheet = (customer: CrmCustomerRecord) => {
    setSelectedCustomerId(customer.id)
    setLastViewedCustomer(customer)
    setPhoneDraft(customer.phone)
    setNewTagDraft("")
    setAddressFormOpen(false)
    setAddrLabel("")
    setAddrText("")
    setAddrNote("")
    setAddrLat("")
    setAddrLng("")
    setPointsDeltaInput("50")
    setPointsReasonInput("")
    setWalletUsdInput("5.00")
    setWalletReasonInput("")
    setBlacklistReasonDraft("")
    setSheetOpen(true)
  }

  const openLoyaltyDialog = () => {
    setLoyaltyEnabled(loyaltyConfig.enabled)
    setEarnPointsInput(String(loyaltyConfig.earnPointsPerUsd))
    setRedeemMinorInput(String(loyaltyConfig.redeemMinorPerPoint))
    setVipThresholdUsdInput(
      (loyaltyConfig.vipSpendThresholdMinor / 100).toFixed(2)
    )
    setCashbackInput(String(loyaltyConfig.cashbackPercent))
    setLoyaltyDialogOpen(true)
  }

  const allTags = React.useMemo(() => {
    const tagSet = new Set<string>()
    for (const customer of customers) {
      for (const tag of customer.tags) {
        if (tag.trim()) tagSet.add(tag.trim())
      }
    }
    return [...tagSet].sort((a, b) => a.localeCompare(b))
  }, [customers])

  const kpis = React.useMemo(() => {
    let vipCount = 0
    let totalPoints = 0
    let walletLiabilityMinor = 0
    for (const customer of customers) {
      if (customer.isVip && !customer.isBlacklisted) vipCount += 1
      totalPoints += customer.loyaltyPoints
      walletLiabilityMinor += customer.walletBalanceMinor
    }
    return {
      total: customers.length,
      vipCount,
      totalPoints,
      walletLiabilityMinor,
    }
  }, [customers])

  const segmentCounts = React.useMemo(() => {
    let vip = 0
    let repeat = 0
    let blacklisted = 0
    for (const c of customers) {
      if (c.isBlacklisted) blacklisted += 1
      else {
        if (c.isVip) vip += 1
        if (isRepeatCustomer(c)) repeat += 1
      }
    }
    return { all: customers.length, vip, repeat, blacklisted }
  }, [customers])

  const filteredCustomers = React.useMemo(() => {
    const needle = searchQuery.trim().toLowerCase()
    return customers.filter((customer) => {
      if (segmentTab === "vip" && (!customer.isVip || customer.isBlacklisted)) {
        return false
      }
      if (segmentTab === "repeat" && !isRepeatCustomer(customer)) {
        return false
      }
      if (segmentTab === "blacklisted" && !customer.isBlacklisted) {
        return false
      }
      if (selectedTag !== "all" && !customer.tags.includes(selectedTag)) {
        return false
      }
      if (!needle) return true
      const haystack = [
        customer.firstName,
        customer.lastName,
        customer.telegramUsername,
        customer.phone,
        ...customer.tags,
      ]
        .join(" ")
        .toLowerCase()
      return haystack.includes(needle)
    })
  }, [customers, searchQuery, segmentTab, selectedTag])

  const handleSaveLoyaltyRules = (event: React.FormEvent) => {
    event.preventDefault()
    const earnPoints = Math.max(0, Number.parseInt(earnPointsInput, 10) || 0)
    const redeemMinor = Math.max(0, Number.parseInt(redeemMinorInput, 10) || 0)
    const vipUsd = Number.parseFloat(vipThresholdUsdInput)
    const vipSpendThresholdMinor = Number.isFinite(vipUsd)
      ? Math.max(0, Math.round(vipUsd * 100))
      : loyaltyConfig.vipSpendThresholdMinor
    const cashbackPercent = Math.min(
      50,
      Math.max(0, Number.parseFloat(cashbackInput) || 0)
    )
    updateLoyaltyConfig({
      enabled: loyaltyEnabled,
      earnPointsPerUsd: earnPoints,
      redeemMinorPerPoint: redeemMinor,
      vipSpendThresholdMinor,
      cashbackPercent,
    })
    toast.success({ heading: "Loyalty rules updated" })
    setLoyaltyDialogOpen(false)
  }

  const handleSavePhone = () => {
    if (!activeCustomer) return
    updateCustomer(activeCustomer.id, { phone: phoneDraft.trim() })
    toast.success({ heading: "Phone number updated" })
  }

  const handleAddTag = (event: React.FormEvent) => {
    event.preventDefault()
    if (!activeCustomer) return
    const clean = newTagDraft.trim()
    if (!clean) return
    if (
      activeCustomer.tags.some(
        (existing) => existing.toLowerCase() === clean.toLowerCase()
      )
    ) {
      setNewTagDraft("")
      return
    }
    updateCustomer(activeCustomer.id, {
      tags: [...activeCustomer.tags, clean],
    })
    setNewTagDraft("")
  }

  const handleRemoveTag = (tagToRemove: string) => {
    if (!activeCustomer) return
    updateCustomer(activeCustomer.id, {
      tags: activeCustomer.tags.filter((tag) => tag !== tagToRemove),
    })
  }

  const handleAddAddress = (event: React.FormEvent) => {
    event.preventDefault()
    if (!activeCustomer) return
    const cleanLabel = addrLabel.trim()
    const cleanAddress = addrText.trim()
    if (!cleanLabel || !cleanAddress) {
      toast.warning({ heading: "Label and address are required" })
      return
    }
    const parsedLat = addrLat.trim() ? Number.parseFloat(addrLat.trim()) : null
    const parsedLng = addrLng.trim() ? Number.parseFloat(addrLng.trim()) : null
    addCustomerAddress(activeCustomer.id, {
      label: cleanLabel,
      address: cleanAddress,
      deliveryNote: addrNote.trim(),
      lat: parsedLat !== null && Number.isFinite(parsedLat) ? parsedLat : null,
      lng: parsedLng !== null && Number.isFinite(parsedLng) ? parsedLng : null,
    })
    toast.success({ heading: "Delivery address added" })
    setAddrLabel("")
    setAddrText("")
    setAddrNote("")
    setAddrLat("")
    setAddrLng("")
    setAddressFormOpen(false)
  }

  const handleAdjustPoints = (deltaOverride?: number) => {
    if (!activeCustomer) return
    const delta =
      deltaOverride ?? Number.parseInt(pointsDeltaInput.trim(), 10)
    if (!Number.isFinite(delta) || delta === 0) {
      toast.warning({ heading: "Enter a non-zero points adjustment" })
      return
    }
    const reason =
      pointsReasonInput.trim() ||
      (delta > 0 ? "Manual loyalty points reward" : "Manual points redemption")
    adjustCustomerPoints(activeCustomer.id, delta, reason)
    setPointsReasonInput("")
    toast.success({
      heading: `${delta > 0 ? "+" : ""}${delta} points applied`,
    })
  }

  const handleAdjustWallet = (direction: 1 | -1) => {
    if (!activeCustomer) return
    const parsedUsd = Number.parseFloat(walletUsdInput.trim())
    if (!Number.isFinite(parsedUsd) || parsedUsd <= 0) {
      toast.warning({ heading: "Enter a valid store credit amount" })
      return
    }
    const minorDelta = Math.round(parsedUsd * 100) * direction
    const reason =
      walletReasonInput.trim() ||
      (direction > 0 ? "Store credit reward" : "Store credit deduction")
    adjustCustomerWallet(activeCustomer.id, minorDelta, reason)
    setWalletReasonInput("")
    toast.success({
      heading:
        direction > 0
          ? `Granted ${formatMoney(Math.abs(minorDelta), currency)} credit`
          : `Deducted ${formatMoney(Math.abs(minorDelta), currency)} credit`,
    })
  }

  const handleConfirmBlacklist = () => {
    if (!activeCustomer) return
    const reason = blacklistReasonDraft.trim()
    if (!reason) {
      toast.warning({ heading: "Enter a reason for blacklisting this buyer" })
      return
    }
    toggleCustomerBlacklist(activeCustomer.id, true, reason)
    setBlacklistDialogOpen(false)
    setBlacklistReasonDraft("")
    toast.success({ heading: "Customer blacklisted" })
  }

  const handleRestoreBlacklist = () => {
    if (!activeCustomer) return
    toggleCustomerBlacklist(activeCustomer.id, false, "")
    toast.success({ heading: "Customer restored to active directory" })
  }

  const hasFilters =
    segmentTab !== "all" ||
    searchQuery.trim().length > 0 ||
    selectedTag !== "all"


  const CUSTOMER_DETAILS_DRAWER_ID = "dashboard-customer-details"
  const drawerWasOpenRef = React.useRef(false)
  const drawerProgrammaticCloseRef = React.useRef(false)

  const customerDrawerContent = activeCustomer ? (
    <div className="flex flex-col gap-6">
                <section className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar
                        src={getUserAvatarUrl(
                          activeCustomer.telegramUserId
                            ? String(activeCustomer.telegramUserId)
                            : activeCustomer.telegramUsername ||
                                fullCustomerName(activeCustomer)
                        )}
                        fallbackText={fullCustomerName(activeCustomer)}
                        imageAlt={fullCustomerName(activeCustomer)}
                        size={44}
                        className="rounded-full"
                      />
                      <div className="flex min-w-0 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            title={
                              activeCustomer.languageCode === "km"
                                ? "Khmer"
                                : "English"
                            }
                            type="gray"
                            size="micro"
                          />
                          {activeCustomer.isVip ? (
                            <Badge title="VIP" type="purple" size="micro" />
                          ) : null}
                          {activeCustomer.isBlacklisted ? (
                            <Badge
                              title="Blacklisted"
                              type="red"
                              size="micro"
                            />
                          ) : null}
                        </div>
                        <span className="font-mono text-body-mini-regular text-text-tertiary tabular-nums">
                          Telegram ID {activeCustomer.telegramUserId}
                        </span>
                      </div>
                    </div>
                    <Switch
                      title="VIP"
                      slim
                      checked={activeCustomer.isVip}
                      onCheckedChange={(checked) => {
                        updateCustomer(activeCustomer.id, { isVip: checked })
                        toast.success({
                          heading: checked
                            ? "Marked customer as VIP"
                            : "Removed VIP status",
                        })
                      }}
                    />
                  </div>

                  <div className="flex items-end gap-2">
                    <Input
                      label="Phone number"
                      value={phoneDraft}
                      onChange={(event) => setPhoneDraft(event.target.value)}
                      placeholder="012 345 678"
                      className="flex-1"
                    />
                    <Button
                      type="button"
                      mode="secondary"
                      size="regular"
                      onClick={handleSavePhone}
                    >
                      Save
                    </Button>
                  </div>

                  <div className="flex flex-col gap-2">
                    <span className="text-body-small-medium text-text-primary">
                      Tags
                    </span>
                    {activeCustomer.tags.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {activeCustomer.tags.map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex items-center gap-1 rounded-full border border-border-gray bg-bg-secondary px-2.5 py-0.5 text-body-mini-medium text-text-primary"
                          >
                            <span>{tag}</span>
                            <button
                              type="button"
                              aria-label={`Remove tag ${tag}`}
                              onClick={() => handleRemoveTag(tag)}
                              className="inline-flex size-4 cursor-pointer items-center justify-center rounded-full text-text-tertiary transition-colors duration-150 hover:bg-control-hover hover:text-text-primary"
                            >
                              <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" className="size-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-body-mini-regular text-text-tertiary">
                        No tags assigned yet.
                      </p>
                    )}
                    <form
                      onSubmit={handleAddTag}
                      className="flex items-center gap-2"
                    >
                      <Input
                        aria-label="Add customer tag"
                        placeholder="Add tag (e.g. Wholesale, BKK1)"
                        value={newTagDraft}
                        onChange={(event) => setNewTagDraft(event.target.value)}
                        size="small"
                        className="flex-1"
                      />
                      <Button type="submit" mode="secondary" size="small">
                        Add tag
                      </Button>
                    </form>
                  </div>
                </section>

                <Separator />

                <section className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-body-regular-medium text-text-primary">
                      Saved delivery addresses
                    </h2>
                    <Button
                      type="button"
                      mode="secondary"
                      size="small"
                      iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
                      onClick={() => setAddressFormOpen((open) => !open)}
                    >
                      {addressFormOpen ? "Close form" : "Add address"}
                    </Button>
                  </div>

                  {addressFormOpen ? (
                    <form
                      onSubmit={handleAddAddress}
                      className="flex flex-col gap-3 rounded-lg bg-bg-secondary p-3.5"
                    >
                      <Input
                        label="Label"
                        placeholder="Office (BKK1)"
                        value={addrLabel}
                        onChange={(event) => setAddrLabel(event.target.value)}
                      />
                      <Input
                        label="Street address"
                        placeholder="St 306, Boeung Keng Kang 1, Phnom Penh"
                        value={addrText}
                        onChange={(event) => setAddrText(event.target.value)}
                      />
                      <Input
                        label="Delivery note"
                        placeholder="Call reception upon arrival"
                        value={addrNote}
                        onChange={(event) => setAddrNote(event.target.value)}
                      />
                      <div className="grid grid-cols-2 items-start gap-2.5">
                        <Input
                          label="Latitude"
                          placeholder="11.5517"
                          value={addrLat}
                          onChange={(event) => setAddrLat(event.target.value)}
                        />
                        <Input
                          label="Longitude"
                          placeholder="104.9255"
                          value={addrLng}
                          onChange={(event) => setAddrLng(event.target.value)}
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          mode="ghost"
                          size="small"
                          onClick={() => setAddressFormOpen(false)}
                        >
                          Cancel
                        </Button>
                        <Button type="submit" mode="primary" size="small">
                          Save address
                        </Button>
                      </div>
                    </form>
                  ) : null}

                  {activeCustomer.savedAddresses.length === 0 ? (
                    <p className="text-body-mini-regular text-text-tertiary">
                      No saved delivery addresses yet.
                    </p>
                  ) : (
                    <div className="flex flex-col divide-y divide-border-gray">
                      {activeCustomer.savedAddresses.map((addr) => {
                        const hasCoords =
                          addr.lat !== null && addr.lng !== null
                        return (
                          <div
                            key={addr.id}
                            className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                          >
                            <div className="flex min-w-0 flex-1 flex-col gap-1">
                              <span className="text-body-small-medium text-text-primary">
                                {addr.label}
                              </span>
                              <p className="text-body-mini-regular text-text-secondary">
                                {addr.address}
                              </p>
                              {addr.deliveryNote ? (
                                <p className="text-body-mini-regular text-text-tertiary">
                                  Note: {addr.deliveryNote}
                                </p>
                              ) : null}
                              {hasCoords ? (
                                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                  <span className="inline-flex items-center gap-1 font-mono text-body-micro-regular text-text-tertiary tabular-nums">
                                    <MapPinIcon
                                      aria-hidden="true"
                                      className="size-3"
                                    />
                                    {addr.lat!.toFixed(4)},{" "}
                                    {addr.lng!.toFixed(4)}
                                  </span>
                                  <a
                                    href={`https://www.google.com/maps?q=${addr.lat},${addr.lng}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-body-micro-medium text-blue-emphasis hover:underline"
                                  >
                                    <span>Google Maps</span>
                                    <HugeiconsIcon icon={LinkSquare02Icon} strokeWidth={2} aria-hidden="true" className="size-3" />
                                  </a>
                                </div>
                              ) : null}
                            </div>
                            <Button
                              type="button"
                              mode="ghost"
                              size="icon-sm"
                              aria-label={`Remove ${addr.label}`}
                              onClick={() => {
                                removeCustomerAddress(
                                  activeCustomer.id,
                                  addr.id
                                )
                                toast.success({ heading: "Address removed" })
                              }}
                            >
                              <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5 text-red-emphasis" />
                            </Button>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </section>

                <Separator />

                <section className="flex flex-col gap-4">
                  <h2 className="text-body-regular-medium text-text-primary">
                    Loyalty points & store credit
                  </h2>

                  <div className="grid grid-cols-2 gap-3 rounded-lg bg-bg-secondary p-3.5">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-body-micro-regular text-text-tertiary">
                        Loyalty points
                      </span>
                      <span className="text-title-mini-medium text-text-primary tabular-nums">
                        {activeCustomer.loyaltyPoints.toLocaleString("en-US")}{" "}
                        pts
                      </span>
                      <span className="text-body-micro-regular text-text-secondary tabular-nums">
                        Worth{" "}
                        {formatMoney(
                          activeCustomer.loyaltyPoints *
                            loyaltyConfig.redeemMinorPerPoint,
                          currency
                        )}
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-body-micro-regular text-text-tertiary">
                        Store credit wallet
                      </span>
                      <span className="text-title-mini-medium text-text-primary tabular-nums">
                        {formatMoney(
                          activeCustomer.walletBalanceMinor,
                          currency
                        )}
                      </span>
                      <span className="text-body-micro-regular text-text-secondary tabular-nums">
                        {loyaltyConfig.cashbackPercent}% VIP cashback rate
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5 rounded-lg bg-bg-secondary p-3.5">
                    <span className="text-body-small-medium text-text-primary">
                      Adjust loyalty points
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {[50, 100, -50].map((preset) => (
                        <Button
                          key={preset}
                          type="button"
                          mode="secondary"
                          size="micro"
                          onClick={() => handleAdjustPoints(preset)}
                        >
                          {preset > 0 ? `+${preset} pts` : `${preset} pts`}
                        </Button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 items-start gap-2">
                      <Input
                        label="Points delta"
                        type="number"
                        value={pointsDeltaInput}
                        onChange={(event) =>
                          setPointsDeltaInput(event.target.value)
                        }
                        placeholder="50 or -50"
                      />
                      <Input
                        label="Reason"
                        value={pointsReasonInput}
                        onChange={(event) =>
                          setPointsReasonInput(event.target.value)
                        }
                        placeholder="Birthday bonus"
                      />
                    </div>
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        mode="secondary"
                        size="small"
                        onClick={() => handleAdjustPoints()}
                      >
                        Apply points
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5 rounded-lg bg-bg-secondary p-3.5">
                    <span className="text-body-small-medium text-text-primary">
                      Adjust store credit (USD)
                    </span>
                    <div className="grid grid-cols-2 items-start gap-2">
                      <Input
                        label="Amount (USD)"
                        type="number"
                        step="0.50"
                        min="0"
                        value={walletUsdInput}
                        onChange={(event) =>
                          setWalletUsdInput(event.target.value)
                        }
                        placeholder="5.00"
                      />
                      <Input
                        label="Reason"
                        value={walletReasonInput}
                        onChange={(event) =>
                          setWalletReasonInput(event.target.value)
                        }
                        placeholder="Delivery delay credit"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        mode="ghost"
                        size="small"
                        onClick={() => handleAdjustWallet(-1)}
                      >
                        Deduct credit
                      </Button>
                      <Button
                        type="button"
                        mode="secondary"
                        size="small"
                        onClick={() => handleAdjustWallet(1)}
                      >
                        Grant credit
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <span className="text-body-small-medium text-text-primary">
                      Points ledger
                    </span>
                    {activeCustomer.loyaltyLedger.length === 0 ? (
                      <p className="text-body-mini-regular text-text-tertiary">
                        No points entries recorded yet.
                      </p>
                    ) : (
                      <div className="flex flex-col divide-y divide-border-gray">
                        {activeCustomer.loyaltyLedger.slice(0, 6).map((entry) => (
                          <div
                            key={entry.id}
                            className="flex items-baseline justify-between gap-2 py-2 first:pt-0 last:pb-0"
                          >
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <span className="truncate text-body-mini-medium text-text-primary">
                                {entry.reason}
                              </span>
                              <span className="text-body-micro-regular text-text-tertiary">
                                {entry.actorName} ·{" "}
                                {formatShortDate(entry.createdAt)}
                              </span>
                            </div>
                            <div className="flex shrink-0 flex-col items-end">
                              <span
                                className={cn(
                                  "text-body-mini-medium tabular-nums",
                                  entry.pointsDelta >= 0
                                    ? "text-green-emphasis"
                                    : "text-red-emphasis"
                                )}
                              >
                                {entry.pointsDelta >= 0 ? "+" : ""}
                                {entry.pointsDelta} pts
                              </span>
                              <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                                Bal {entry.balanceAfter}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-2">
                    <span className="text-body-small-medium text-text-primary">
                      Store credit ledger
                    </span>
                    {activeCustomer.walletLedger.length === 0 ? (
                      <p className="text-body-mini-regular text-text-tertiary">
                        No store credit movements recorded yet.
                      </p>
                    ) : (
                      <div className="flex flex-col divide-y divide-border-gray">
                        {activeCustomer.walletLedger.slice(0, 6).map((entry) => (
                          <div
                            key={entry.id}
                            className="flex items-baseline justify-between gap-2 py-2 first:pt-0 last:pb-0"
                          >
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <span className="truncate text-body-mini-medium text-text-primary">
                                {entry.reason}
                              </span>
                              <span className="text-body-micro-regular text-text-tertiary">
                                {entry.actorName} ·{" "}
                                {formatShortDate(entry.createdAt)}
                              </span>
                            </div>
                            <div className="flex shrink-0 flex-col items-end">
                              <span
                                className={cn(
                                  "text-body-mini-medium tabular-nums",
                                  entry.amountMinorDelta >= 0
                                    ? "text-green-emphasis"
                                    : "text-red-emphasis"
                                )}
                              >
                                {entry.amountMinorDelta >= 0 ? "+" : "-"}
                                {formatMoney(
                                  Math.abs(entry.amountMinorDelta),
                                  currency
                                )}
                              </span>
                              <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                                Bal{" "}
                                {formatMoney(
                                  entry.balanceAfterMinor,
                                  currency
                                )}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>

                <Separator />

                <section className="flex flex-col gap-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-body-regular-medium text-text-primary">
                      Order history
                    </h2>
                    <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                      {activeCustomer.orderCount} total ·{" "}
                      {formatMoney(activeCustomer.lifetimeSpendMinor, currency)}
                    </span>
                  </div>
                  {activeCustomer.recentOrders.length === 0 ? (
                    <p className="text-body-mini-regular text-text-tertiary">
                      No recent orders recorded for this customer.
                    </p>
                  ) : (
                    <div className="flex flex-col divide-y divide-border-gray">
                      {activeCustomer.recentOrders.map((order) => {
                        const meta = ORDER_STATUS_BADGE[order.status] ?? {
                          label: order.status,
                          type: "gray" as const,
                        }
                        return (
                          <div
                            key={order.id}
                            className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                          >
                            <div className="flex min-w-0 flex-col gap-1">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-body-small-medium text-text-primary tabular-nums">
                                  #{order.orderNumber}
                                </span>
                                <Badge
                                  title={meta.label}
                                  type={meta.type}
                                  size="micro"
                                />
                              </div>
                              <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                                {formatShortDate(order.createdAt)}
                              </span>
                            </div>
                            <span className="text-body-small-medium text-text-primary tabular-nums">
                              {formatMoney(order.totalMinor, currency)}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </section>

                <Separator />

                <section className="flex flex-col gap-3 pb-2">
                  <h2 className="text-body-regular-medium text-text-primary">
                    Access & blacklist control
                  </h2>
                  {activeCustomer.isBlacklisted ? (
                    <div className="flex flex-col gap-3 rounded-lg bg-red-muted-fill p-3.5">
                      <div className="flex flex-col gap-1">
                        <span className="text-body-small-medium text-red-emphasis">
                          Customer is blacklisted
                        </span>
                        <p className="text-body-mini-regular text-red-emphasis">
                          {activeCustomer.blacklistReason ||
                            "Blocked from checkout and promotional broadcasts."}
                        </p>
                      </div>
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          mode="secondary"
                          size="small"
                          onClick={handleRestoreBlacklist}
                        >
                          Restore customer access
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3 rounded-lg bg-bg-secondary p-3.5">
                      <p className="text-body-mini-regular text-text-secondary">
                        Blacklisted buyers cannot place COD orders and are
                        excluded from broadcasts.
                      </p>
                      <Button
                        type="button"
                        mode="secondary"
                        size="small"
                        onClick={() => {
                          setBlacklistReasonDraft("")
                          setBlacklistDialogOpen(true)
                        }}
                      >
                        Blacklist
                      </Button>
                    </div>
                  )}
                </section>
    </div>
  ) : null

  React.useEffect(() => {
    if (!sheetOpen || !activeCustomer) {
      if (drawerWasOpenRef.current) {
        drawerWasOpenRef.current = false
        drawerProgrammaticCloseRef.current = true
        useDrawerStore.getState().closeDrawer(CUSTOMER_DETAILS_DRAWER_ID)
        drawerProgrammaticCloseRef.current = false
      }
      return
    }

    const header = {
      title: fullCustomerName(activeCustomer),
      headerEnd: (
        <span className="hidden text-body-mini-regular text-text-secondary sm:inline">
          {activeCustomer.telegramUsername} · Last order{" "}
          {formatShortDate(activeCustomer.lastOrderAt)}
        </span>
      ),
      showCloseButton: true,
    }

    const footer = {
      customRenderer: ({ closeDrawer }: { closeDrawer: () => void }) => (
        <div className="flex justify-end gap-2 border-t border-fill-quaternary p-4">
          <Button type="button" mode="secondary" onClick={closeDrawer}>
            Close
          </Button>
        </div>
      ),
    }

    if (!drawerWasOpenRef.current) {
      drawerWasOpenRef.current = true
      useDrawerStore.getState().openDrawer({
        id: CUSTOMER_DETAILS_DRAWER_ID,
        placement: "right",
        width: 800,
        header,
        content: customerDrawerContent,
        footer,
        onClose: () => {
          drawerWasOpenRef.current = false
          if (!drawerProgrammaticCloseRef.current) {
            setSheetOpen(false)
          }
        },
      })
    } else {
      useDrawerStore.getState().updateDrawer(CUSTOMER_DETAILS_DRAWER_ID, {
        width: 800,
        header,
        content: customerDrawerContent,
        footer,
      })
    }
  })

  React.useEffect(() => {
    return () => {
      if (drawerWasOpenRef.current) {
        drawerWasOpenRef.current = false
        drawerProgrammaticCloseRef.current = true
        useDrawerStore.getState().closeDrawer(CUSTOMER_DETAILS_DRAWER_ID)
        drawerProgrammaticCloseRef.current = false
      }
    }
  }, [])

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
              ? "អតិថិជន និងកម្មវិធីភក្ដីភាព"
              : "Customers & loyalty"}
          </h1>
          <Button
            type="button"
            mode="secondary"
            size="small"
            iconStart={<SlidersHorizontalIcon aria-hidden="true" />}
            onClick={openLoyaltyDialog}
          >
            Loyalty rules
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <SummaryMetricCard
            label="Total customers"
            value={kpis.total.toLocaleString("en-US")}
            hint={`${segmentCounts.repeat} repeat buyers`}
          />
          <SummaryMetricCard
            label="VIP buyers"
            value={kpis.vipCount.toLocaleString("en-US")}
            valueTone="green"
            hint={
              kpis.total > 0
                ? `${((kpis.vipCount / kpis.total) * 100).toFixed(0)}% of CRM base`
                : "High-value tier"
            }
          />
          <SummaryMetricCard
            label="Active loyalty points"
            value={`${kpis.totalPoints.toLocaleString("en-US")} pts`}
            hint="Redeemable balance"
          />
          <SummaryMetricCard
            label="Store credit liability"
            value={formatMoney(kpis.walletLiabilityMinor, currency)}
            hint="Customer wallet total"
          />
        </div>

        <div className="flex flex-col gap-3 border-b border-border-gray pb-3 md:flex-row md:items-center md:justify-between">
          <Tabs.Root
            value={segmentTab}
            onValueChange={(value) =>
              setSegmentTab(value as CustomerSegmentTab)
            }
          >
            <Tabs.List aria-label="Customer segments" className="gap-4">
              {(
                [
                  { id: "all", label: "All", count: segmentCounts.all },
                  { id: "vip", label: "VIP", count: segmentCounts.vip },
                  {
                    id: "repeat",
                    label: "Repeat",
                    count: segmentCounts.repeat,
                  },
                  {
                    id: "blacklisted",
                    label: "Blacklisted",
                    count: segmentCounts.blacklisted,
                  },
                ] as const
              ).map((tab) => (
                <Tabs.Trigger
                  key={tab.id}
                  value={tab.id}
                  className="h-9 gap-1.5"
                >
                  <span>{tab.label}</span>
                  <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-bg-tertiary px-1.5 py-0.5 text-body-micro-medium text-text-secondary tabular-nums">
                    {tab.count}
                  </span>
                </Tabs.Trigger>
              ))}
            </Tabs.List>
          </Tabs.Root>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <SearchField
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              size="small"
              placeholder="Search name, @handle, phone"
              clearLabel="Clear customer search"
              className="sm:w-60"
            />
            <Dropdown>
              <Dropdown.Trigger
                buttonWithChevron
                size="small"
                iconStart="tag"
                className="min-w-36"
              >
                {selectedTag === "all" ? "All tags" : selectedTag}
              </Dropdown.Trigger>
              <Dropdown.Content align="end" size={200}>
                <Dropdown.RadioGroup
                  value={selectedTag}
                  onValueChange={setSelectedTag}
                >
                  <Dropdown.RadioItem value="all">All tags</Dropdown.RadioItem>
                  {allTags.map((tag) => (
                    <Dropdown.RadioItem key={tag} value={tag}>
                      {tag}
                    </Dropdown.RadioItem>
                  ))}
                </Dropdown.RadioGroup>
              </Dropdown.Content>
            </Dropdown>
          </div>
        </div>

        {filteredCustomers.length === 0 ? (
          <Card className="border border-border-gray p-6 shadow-none">
            <EmptyState
              size="section"
              icon="user-plus"
              title="No customers match these filters"
              description="Try clearing the search query, tag filter, or segment tab."
              action={
                hasFilters ? (
                  <Button
                    type="button"
                    mode="secondary"
                    size="small"
                    onClick={() => {
                      setSegmentTab("all")
                      setSearchQuery("")
                      setSelectedTag("all")
                    }}
                  >
                    Reset filters
                  </Button>
                ) : undefined
              }
            />
          </Card>
        ) : (
          <>
            <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary md:hidden">
              {filteredCustomers.map((customer) => {
                const name = fullCustomerName(customer)
                return (
                  <button
                    key={customer.id}
                    type="button"
                    onClick={() => openCustomerSheet(customer)}
                    className="flex w-full cursor-pointer flex-col gap-3 p-3.5 text-left transition-none hover:bg-control-hover/40 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar
                          src={getUserAvatarUrl(
                            customer.telegramUserId
                              ? String(customer.telegramUserId)
                              : customer.telegramUsername || name
                          )}
                          fallbackText={name}
                          imageAlt={name}
                          size={36}
                          textSize="small"
                          className="rounded-full"
                        />
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span
                            className={cn(
                              "truncate text-body-small-medium text-text-primary",
                              containsKhmer(name) && "leading-relaxed"
                            )}
                          >
                            {name}
                          </span>
                          <span className="truncate font-mono text-body-mini-regular text-text-tertiary">
                            {customer.telegramUsername}
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {customer.isBlacklisted ? (
                          <Badge
                            title="Blacklisted"
                            type="red"
                            size="small"
                          />
                        ) : customer.isVip ? (
                          <Badge title="VIP" type="purple" size="small" />
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {customer.phone ? (
                        <span className="font-mono text-body-mini-regular text-text-secondary tabular-nums">
                          {customer.phone}
                        </span>
                      ) : null}
                      {customer.tags.slice(0, 3).map((tag) => (
                        <Badge
                          key={tag}
                          title={tag}
                          type="gray"
                          size="micro"
                        />
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-lg bg-bg-secondary p-2.5">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-body-micro-regular text-text-tertiary">
                          Orders & spend
                        </span>
                        <span className="text-body-small-medium text-text-primary tabular-nums">
                          {formatMoney(customer.lifetimeSpendMinor, currency)}
                        </span>
                        <span className="text-body-micro-regular text-text-secondary tabular-nums">
                          {customer.orderCount}{" "}
                          {customer.orderCount === 1 ? "order" : "orders"}
                        </span>
                      </div>
                      <div className="flex flex-col gap-0.5 text-right">
                        <span className="text-body-micro-regular text-text-tertiary">
                          Points & wallet
                        </span>
                        <span className="text-body-small-medium text-text-primary tabular-nums">
                          {customer.loyaltyPoints.toLocaleString("en-US")} pts
                        </span>
                        <span className="text-body-micro-regular text-text-secondary tabular-nums">
                          {formatMoney(customer.walletBalanceMinor, currency)}{" "}
                          credit
                        </span>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>

            <div className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary md:block">
              <table className="w-full table-fixed border-collapse text-left">
                <thead>
                  <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                    <th className="w-[28%] px-4 py-2.5 font-medium">
                      Customer
                    </th>
                    <th className="w-[28%] px-4 py-2.5 font-medium">
                      Contact & tags
                    </th>
                    <th className="w-[22%] px-4 py-2.5 text-right font-medium">
                      Orders & spend
                    </th>
                    <th className="w-[22%] px-4 py-2.5 text-right font-medium">
                      Points & wallet
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-gray">
                  {filteredCustomers.map((customer) => {
                    const name = fullCustomerName(customer)
                    return (
                      <tr
                        key={customer.id}
                        tabIndex={0}
                        role="button"
                        onClick={() => openCustomerSheet(customer)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault()
                            openCustomerSheet(customer)
                          }
                        }}
                        className="cursor-pointer transition-none hover:bg-control-hover/40 focus-visible:bg-control-hover/60 focus-visible:outline-none"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <Avatar
                              src={getUserAvatarUrl(
                                customer.telegramUserId
                                  ? String(customer.telegramUserId)
                                  : customer.telegramUsername || name
                              )}
                              fallbackText={name}
                              imageAlt={name}
                              size={36}
                              textSize="small"
                              className="rounded-full"
                            />
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <span
                                className={cn(
                                  "truncate text-body-small-medium text-text-primary",
                                  containsKhmer(name) && "leading-relaxed"
                                )}
                              >
                                {name}
                              </span>
                              <span className="truncate font-mono text-body-mini-regular text-text-tertiary">
                                {customer.telegramUsername}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col gap-1.5">
                            <span className="truncate font-mono text-body-mini-regular text-text-secondary tabular-nums">
                              {customer.phone || "No phone"}
                            </span>
                            <div className="flex flex-wrap items-center gap-1">
                              {customer.isBlacklisted ? (
                                <Badge
                                  title="Blacklisted"
                                  type="red"
                                  size="micro"
                                />
                              ) : null}
                              {customer.isVip ? (
                                <Badge
                                  title="VIP"
                                  type="purple"
                                  size="micro"
                                />
                              ) : null}
                              {customer.tags
                                .filter((t) => t !== "VIP")
                                .slice(0, 2)
                                .map((tag) => (
                                  <Badge
                                    key={tag}
                                    title={tag}
                                    type="gray"
                                    size="micro"
                                  />
                                ))}
                              {customer.tags.filter((t) => t !== "VIP").length >
                              2 ? (
                                <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                                  +
                                  {customer.tags.filter((t) => t !== "VIP")
                                    .length - 2}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex flex-col items-end gap-0.5">
                            <span className="text-body-small-medium text-text-primary tabular-nums">
                              {formatMoney(
                                customer.lifetimeSpendMinor,
                                currency
                              )}
                            </span>
                            <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                              {customer.orderCount}{" "}
                              {customer.orderCount === 1 ? "order" : "orders"}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex flex-col items-end gap-0.5">
                            <span className="text-body-small-medium text-text-primary tabular-nums">
                              {customer.loyaltyPoints.toLocaleString("en-US")}{" "}
                              pts
                            </span>
                            <span className="text-body-mini-regular text-text-secondary tabular-nums">
                              {formatMoney(
                                customer.walletBalanceMinor,
                                currency
                              )}{" "}
                              credit
                            </span>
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


      <ConfirmDialog
        open={blacklistDialogOpen}
        onOpenChange={setBlacklistDialogOpen}
        variant="destructive"
        overlayZIndex="drawer"
        title={
          activeCustomer
            ? `Blacklist ${fullCustomerName(activeCustomer)}?`
            : "Blacklist customer?"
        }
        description="This blocks the buyer from new orders and excludes them from all promotional broadcasts."
        confirmText="Blacklist customer"
        confirmDisabled={blacklistReasonDraft.trim().length === 0}
        onConfirm={handleConfirmBlacklist}
      >
        <Textarea
          label="Blacklist reason"
          placeholder="Refused multiple COD deliveries without notice"
          value={blacklistReasonDraft}
          onChange={(event) => setBlacklistReasonDraft(event.target.value)}
          rows={3}
        />
      </ConfirmDialog>

      <Dialog open={loyaltyDialogOpen} onOpenChange={setLoyaltyDialogOpen}>
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle>Loyalty & rewards rules</DialogTitle>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              Configure points earning, redemption rate, VIP spend threshold,
              and cashback.
            </DialogDescription>
          </DialogHeader>

          <DialogBody>
            <form
              id="loyalty-rules-form"
              onSubmit={handleSaveLoyaltyRules}
              className="flex flex-col gap-4"
            >
              <Switch
                title="Enable loyalty program"
                checked={loyaltyEnabled}
                onCheckedChange={setLoyaltyEnabled}
              />
              <div className="grid items-start gap-3 sm:grid-cols-2">
                <Input
                  label="Earn points per $1 USD"
                  type="number"
                  min="0"
                  value={earnPointsInput}
                  onChange={(event) => setEarnPointsInput(event.target.value)}
                  reserveFeedbackSpace
                />
                <Input
                  label="Redeem value (cents / point)"
                  type="number"
                  min="0"
                  value={redeemMinorInput}
                  onChange={(event) => setRedeemMinorInput(event.target.value)}
                  hint="1 cent per point = $1.00 per 100 pts"
                  reserveFeedbackSpace
                />
              </div>
              <div className="grid items-start gap-3 sm:grid-cols-2">
                <Input
                  label="VIP lifetime spend (USD)"
                  type="number"
                  step="1"
                  min="0"
                  value={vipThresholdUsdInput}
                  onChange={(event) =>
                    setVipThresholdUsdInput(event.target.value)
                  }
                  reserveFeedbackSpace
                />
                <Input
                  label="VIP wallet cashback (%)"
                  type="number"
                  step="0.5"
                  min="0"
                  max="50"
                  value={cashbackInput}
                  onChange={(event) => setCashbackInput(event.target.value)}
                  reserveFeedbackSpace
                />
              </div>
            </form>
          </DialogBody>

          <DialogFooter divider>
            <Button
              type="button"
              mode="ghost"
              onClick={() => setLoyaltyDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" form="loyalty-rules-form" mode="primary">
              Save rules
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
