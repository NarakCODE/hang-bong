"use client"

import * as React from "react"
import type { StorePermission } from "@hangbong/contracts"

const OWNER_DEFAULT_PERMISSIONS: readonly StorePermission[] = [
  "analytics:view",
  "orders:view",
  "orders:view_all",
  "orders:verify_payment",
  "payment:verify",
  "orders:fulfill",
  "orders:cancel",
  "orders:override_delivery_fee",
  "inbox:view",
  "inbox:reply",
  "catalog:view",
  "catalog:edit",
  "inventory:adjust",
  "builder:edit",
  "team:view",
  "team:invite_all",
  "team:invite_below_manager",
  "settings:bot",
  "settings:channels",
  "settings:delivery",
  "settings:payment",
  "settings:billing",
  "finance:view",
  "finance:refund",
  "finance:export",
]

const MANAGER_DEFAULT_PERMISSIONS: readonly StorePermission[] = [
  "analytics:view",
  "orders:view",
  "orders:view_all",
  "orders:verify_payment",
  "payment:verify",
  "orders:fulfill",
  "orders:cancel",
  "orders:override_delivery_fee",
  "inbox:view",
  "inbox:reply",
  "catalog:view",
  "catalog:edit",
  "inventory:adjust",
  "builder:edit",
  "team:view",
  "team:invite_below_manager",
  "settings:delivery",
  "finance:view",
  "finance:refund",
  "finance:export",
]

import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  PLAN_CATALOG,
  computeCashierShiftExpectedCash,
  type ActivityCategory,
  type BillingCycle,
  type BranchSummaryRecord,
  type BroadcastCampaignRecord,
  type CashierShiftRecord,
  type CrmCustomerRecord,
  type CustomStoreRoleRecord,
  type CustomerSavedAddress,
  type FaqRuleRecord,
  type InternalNoteRecord,
  type InventoryTransferItem,
  type InventoryTransferRecord,
  type OrderEditOverride,
  type PosOrderRecord,
  type ProductCatalogExtras,
  type PromotionRule,
  type StockMovementRecord,
  type StoreActivityLogRecord,
  type StoreLoyaltyConfig,
  type SubscriptionPlanId,
  type SubscriptionState,
} from "@/lib/static-mvp-helpers"

interface StaticMvpSnapshot {
  promotions: PromotionRule[]
  productExtras: Record<string, ProductCatalogExtras>
  stockMovements: StockMovementRecord[]
  orderEdits: Record<string, OrderEditOverride>
  posOrders: PosOrderRecord[]
  customers: CrmCustomerRecord[]
  loyaltyConfig: StoreLoyaltyConfig
  broadcasts: BroadcastCampaignRecord[]
  faqRules: FaqRuleRecord[]
  internalNotes: InternalNoteRecord[]
  assignments: Record<string, string>
  customRoles: CustomStoreRoleRecord[]
  staffCustomRoleMap: Record<string, string | null>
  shifts: CashierShiftRecord[]
  activityLogs: StoreActivityLogRecord[]
  branches: BranchSummaryRecord[]
  transfers: InventoryTransferRecord[]
  subscription: SubscriptionState
  lowStockAutoAlertEnabled: boolean
  backInStockSubscribers: Record<string, number>
}

const STORAGE_VERSION = "v1"

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}

function isoHoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3_600_000).toISOString()
}

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString()
}

function isoDaysFromNow(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString()
}

function createInitialSnapshot(
  storeId: string,
  storeName: string,
  storeSlug: string
): StaticMvpSnapshot {
  return {
    promotions: [
      {
        id: "promo_welcome10",
        code: "WELCOME10",
        name: "Welcome 10% off first order",
        type: "percent",
        discountValue: 1000,
        minSpendMinor: 1000,
        maxDiscountMinor: 500,
        usageLimit: 200,
        usageCount: 38,
        perCustomerLimit: 1,
        targetCategoryIds: [],
        targetProductIds: [],
        startsAt: isoDaysAgo(14),
        endsAt: isoDaysFromNow(45),
        active: true,
        createdAt: isoDaysAgo(14),
      },
      {
        id: "promo_ppfree",
        code: "PP2OFF",
        name: "$2 voucher for Phnom Penh orders",
        type: "fixed",
        discountValue: 200,
        minSpendMinor: 1500,
        maxDiscountMinor: null,
        usageLimit: 100,
        usageCount: 24,
        perCustomerLimit: 2,
        targetCategoryIds: [],
        targetProductIds: [],
        startsAt: isoDaysAgo(7),
        endsAt: isoDaysFromNow(21),
        active: true,
        createdAt: isoDaysAgo(7),
      },
      {
        id: "promo_flash",
        code: null,
        name: "Weekend flash sale (15% off)",
        type: "flash_sale",
        discountValue: 1500,
        minSpendMinor: 2000,
        maxDiscountMinor: 1500,
        usageLimit: null,
        usageCount: 19,
        perCustomerLimit: null,
        targetCategoryIds: [],
        targetProductIds: [],
        startsAt: isoDaysAgo(1),
        endsAt: isoDaysFromNow(2),
        active: false,
        createdAt: isoDaysAgo(3),
      },
      {
        id: "promo_bundle3",
        code: null,
        name: "Buy 3+ items bundle ($3 off)",
        type: "bundle",
        discountValue: 300,
        minSpendMinor: 1500,
        maxDiscountMinor: null,
        usageLimit: null,
        usageCount: 14,
        perCustomerLimit: null,
        bundleMinQty: 3,
        targetCategoryIds: [],
        targetProductIds: [],
        startsAt: isoDaysAgo(10),
        endsAt: null,
        active: true,
        createdAt: isoDaysAgo(10),
      },
    ],
    productExtras: {},
    stockMovements: [
      {
        id: "mov_1",
        storeId,
        productId: "demo_p1",
        variantId: "demo_v1",
        productName: "Mondulkiri Arabica Roast",
        variantTitle: "500g Whole Bean",
        sku: "MK-ARB-500",
        movementType: "restock",
        qtyDelta: 40,
        resultingStockQty: 52,
        unitCostMinor: 620,
        refLabel: "PO-2026-041",
        note: "Supplier batch from Sen Monorom",
        actorName: "Sopheak Chann",
        createdAt: isoHoursAgo(26),
      },
      {
        id: "mov_2",
        storeId,
        productId: "demo_p2",
        variantId: "demo_v2",
        productName: "Iced Matcha Oat Latte",
        variantTitle: "Large 22oz",
        sku: "MTC-OAT-L",
        movementType: "pos_sale",
        qtyDelta: -4,
        resultingStockQty: 18,
        unitCostMinor: 145,
        refLabel: "POS-84102",
        note: "Counter quick sale",
        actorName: "Dara Sok",
        createdAt: isoHoursAgo(5),
      },
      {
        id: "mov_3",
        storeId,
        productId: "demo_p3",
        variantId: "demo_v3",
        productName: "Ceramic Pour-Over Dripper",
        variantTitle: "Matte White",
        sku: "DRP-WHT-01",
        movementType: "transfer_out",
        qtyDelta: -6,
        resultingStockQty: 4,
        unitCostMinor: 850,
        refLabel: "TRF-2026-009",
        note: "Sent to Toul Kork branch",
        actorName: "Sopheak Chann",
        createdAt: isoHoursAgo(3),
      },
    ],
    orderEdits: {},
    posOrders: [
      {
        id: "pos_ord_1",
        orderNumber: "POS-84102",
        storeId,
        source: "pos",
        createdAt: isoHoursAgo(5),
        status: "paid",
        customerId: "cust_1",
        customerName: "Chanthou Meas",
        paymentMethod: "cash",
        subtotalMinor: 1560,
        discountMinor: 0,
        deliveryFeeMinor: 0,
        totalMinor: 1560,
        tenderedMinor: 2000,
        changeMinor: 440,
        promoCode: null,
        cashierName: "Dara Sok",
        items: [
          {
            id: "pos_line_1",
            productId: "demo_p2",
            variantId: "demo_v2",
            name: "Iced Matcha Oat Latte",
            variantTitle: "Large 22oz",
            sku: "MTC-OAT-L",
            quantity: 4,
            unitPriceMinor: 390,
            unitCostMinor: 145,
            modifierSummary: "Less ice, Oat milk",
          },
        ],
      },
      {
        id: "pos_ord_2",
        orderNumber: "POS-84118",
        storeId,
        source: "pos",
        createdAt: isoHoursAgo(2),
        status: "paid",
        customerId: null,
        customerName: "Walk-in customer",
        paymentMethod: "aba_payway",
        subtotalMinor: 2400,
        discountMinor: 240,
        deliveryFeeMinor: 0,
        totalMinor: 2160,
        tenderedMinor: 2160,
        changeMinor: 0,
        promoCode: "WELCOME10",
        cashierName: "Dara Sok",
        items: [
          {
            id: "pos_line_2",
            productId: "demo_p1",
            variantId: "demo_v1",
            name: "Mondulkiri Arabica Roast",
            variantTitle: "500g Whole Bean",
            sku: "MK-ARB-500",
            quantity: 2,
            unitPriceMinor: 1200,
            unitCostMinor: 620,
          },
        ],
      },
    ],
    customers: [
      {
        id: "cust_1",
        telegramUserId: 582910344,
        telegramUsername: "@chanthou_m",
        firstName: "Chanthou",
        lastName: "Meas",
        phone: "012 845 920",
        languageCode: "km",
        tags: ["VIP", "Phnom Penh", "Wholesale"],
        isVip: true,
        isBlacklisted: false,
        blacklistReason: "",
        savedAddresses: [
          {
            id: "addr_1",
            label: "Office (BKK1)",
            address: "St 306, Sangkat Boeung Keng Kang 1, Phnom Penh",
            deliveryNote: "Call reception upon arrival",
            lat: 11.5517,
            lng: 104.9255,
          },
        ],
        loyaltyPoints: 480,
        walletBalanceMinor: 1250,
        lifetimeSpendMinor: 48200,
        orderCount: 14,
        lastOrderAt: isoHoursAgo(5),
        purchasedCategories: ["Coffee", "Equipment"],
        loyaltyLedger: [
          {
            id: "loy_1",
            pointsDelta: 150,
            balanceAfter: 480,
            reason: "Order #HB-90412 reward",
            actorName: "System",
            createdAt: isoDaysAgo(2),
          },
        ],
        walletLedger: [
          {
            id: "wal_1",
            amountMinorDelta: 500,
            balanceAfterMinor: 1250,
            reason: "VIP monthly cashback reward",
            actorName: "Sopheak Chann",
            createdAt: isoDaysAgo(4),
          },
        ],
        recentOrders: [
          {
            id: "ord_hist_1",
            orderNumber: "HB-90412",
            status: "completed",
            totalMinor: 3800,
            createdAt: isoDaysAgo(2),
          },
          {
            id: "ord_hist_2",
            orderNumber: "POS-84102",
            status: "paid",
            totalMinor: 1560,
            createdAt: isoHoursAgo(5),
          },
        ],
      },
      {
        id: "cust_2",
        telegramUserId: 604128911,
        telegramUsername: "@visal_k",
        firstName: "Visal",
        lastName: "Keo",
        phone: "096 412 7701",
        languageCode: "en",
        tags: ["Repeat", "Toul Kork"],
        isVip: false,
        isBlacklisted: false,
        blacklistReason: "",
        savedAddresses: [
          {
            id: "addr_2",
            label: "Home",
            address: "St 315, Boeung Kak 2, Toul Kork, Phnom Penh",
            deliveryNote: "Leave with security guard",
            lat: 11.5761,
            lng: 104.8973,
          },
        ],
        loyaltyPoints: 190,
        walletBalanceMinor: 0,
        lifetimeSpendMinor: 16400,
        orderCount: 5,
        lastOrderAt: isoDaysAgo(6),
        purchasedCategories: ["Coffee", "Drinks"],
        loyaltyLedger: [
          {
            id: "loy_2",
            pointsDelta: 65,
            balanceAfter: 190,
            reason: "Order #HB-89904 reward",
            actorName: "System",
            createdAt: isoDaysAgo(6),
          },
        ],
        walletLedger: [],
        recentOrders: [
          {
            id: "ord_hist_3",
            orderNumber: "HB-89904",
            status: "completed",
            totalMinor: 2150,
            createdAt: isoDaysAgo(6),
          },
        ],
      },
      {
        id: "cust_3",
        telegramUserId: 718293041,
        telegramUsername: "@sreyneang_p",
        firstName: "Sreyneang",
        lastName: "Phan",
        phone: "077 509 312",
        languageCode: "km",
        tags: ["VIP", "Siem Reap"],
        isVip: true,
        isBlacklisted: false,
        blacklistReason: "",
        savedAddresses: [
          {
            id: "addr_3",
            label: "Provincial bus pickup",
            address: "Vireak Buntham Express, Wat Bo Rd, Siem Reap",
            deliveryNote: "Send bus receipt photo in Telegram",
            lat: 13.3633,
            lng: 103.8564,
          },
        ],
        loyaltyPoints: 620,
        walletBalanceMinor: 2500,
        lifetimeSpendMinor: 61500,
        orderCount: 11,
        lastOrderAt: isoDaysAgo(18),
        purchasedCategories: ["Coffee", "Accessories"],
        loyaltyLedger: [],
        walletLedger: [],
        recentOrders: [
          {
            id: "ord_hist_4",
            orderNumber: "HB-88411",
            status: "completed",
            totalMinor: 7400,
            createdAt: isoDaysAgo(18),
          },
        ],
      },
      {
        id: "cust_4",
        telegramUserId: 842119022,
        telegramUsername: "@fake_cod_buyer",
        firstName: "Bora",
        lastName: "Nhem",
        phone: "089 110 229",
        languageCode: "km",
        tags: ["COD risk"],
        isVip: false,
        isBlacklisted: true,
        blacklistReason: "Refused 3 consecutive COD deliveries without notice",
        savedAddresses: [],
        loyaltyPoints: 0,
        walletBalanceMinor: 0,
        lifetimeSpendMinor: 0,
        orderCount: 3,
        lastOrderAt: isoDaysAgo(35),
        purchasedCategories: [],
        loyaltyLedger: [],
        walletLedger: [],
        recentOrders: [],
      },
    ],
    loyaltyConfig: {
      enabled: true,
      earnPointsPerUsd: 10,
      redeemMinorPerPoint: 1,
      vipSpendThresholdMinor: 25000,
      cashbackPercent: 3,
    },
    broadcasts: [
      {
        id: "bc_1",
        name: "VIP weekend fresh roast drop",
        segment: {
          vipOnly: true,
          tags: ["VIP"],
          minSpendMinor: 20000,
          inactiveDays: null,
          category: null,
        },
        messageEn:
          "Fresh Mondulkiri harvest just arrived. Use WELCOME10 before Sunday for 10% off.",
        messageKm:
          "កាហ្វេមណ្ឌលគិរីលីងថ្មីទើបមកដល់។ ប្រើកូដ WELCOME10 មុនថ្ងៃអាទិត្យដើម្បីទទួលបានបញ្ចុះតម្លៃ ១០%។",
        buttonLabel: "Shop new roast",
        buttonUrl: `https://t.me/${storeSlug}_bot?start=catalog`,
        status: "completed",
        totalRecipients: 42,
        sentCount: 39,
        failedCount: 1,
        blockedCount: 2,
        scheduledAt: null,
        createdAt: isoDaysAgo(3),
      },
      {
        id: "bc_2",
        name: "Win-back 14+ day inactive buyers",
        segment: {
          vipOnly: false,
          tags: [],
          minSpendMinor: 0,
          inactiveDays: 14,
          category: null,
        },
        messageEn:
          "We miss you. Take $2 off your next Phnom Penh order with code PP2OFF.",
        messageKm:
          "នឹកអតិថិជន! ទទួលបានការបញ្ចុះតម្លៃ $2 សម្រាប់ការបញ្ជាទិញបន្ទាប់ជាមួយកូដ PP2OFF។",
        buttonLabel: "Claim voucher",
        buttonUrl: `https://t.me/${storeSlug}_bot?start=catalog`,
        status: "draft",
        totalRecipients: 18,
        sentCount: 0,
        failedCount: 0,
        blockedCount: 0,
        scheduledAt: isoDaysFromNow(1),
        createdAt: isoHoursAgo(4),
      },
    ],
    faqRules: [
      {
        id: "faq_1",
        title: "Delivery fee & timing",
        keywords: ["delivery", "shipping", "ដឹកជញ្ជូន", "ថ្លៃដឹក", "ship"],
        matchMode: "contains",
        replyTextEn:
          "Phnom Penh delivery is $1.50 (free over $25) within 1–2 hours. Provincial bus shipping is $2.50.",
        replyTextKm:
          "ការដឹកជញ្ជូននៅភ្នំពេញ $1.50 (ឥតគិតថ្លៃចាប់ពី $25) ប្រើពេល ១–២ ម៉ោង។ តាមខេត្ត $2.50។",
        priority: 100,
        enabled: true,
        updatedAt: isoDaysAgo(5),
      },
      {
        id: "faq_2",
        title: "Store hours & location",
        keywords: ["hours", "open", "location", "address", "ទីតាំង", "ម៉ោងបើក"],
        matchMode: "contains",
        replyTextEn:
          "We are open daily 08:00–20:00 at BKK1, Phnom Penh. Order anytime via our Telegram shop.",
        replyTextKm:
          "ហាងបើកជារៀងរាល់ថ្ងៃពីម៉ោង ០៨:០០ ដល់ ២០:០០ នៅបឹងកេងកង១ ភ្នំពេញ។",
        priority: 90,
        enabled: true,
        updatedAt: isoDaysAgo(4),
      },
      {
        id: "faq_3",
        title: "Payment methods",
        keywords: ["aba", "khqr", "cod", "pay", "បង់ប្រាក់", "ទូទាត់"],
        matchMode: "contains",
        replyTextEn:
          "We accept ABA PayWay (KHQR, ABA PAY app, Visa/Mastercard), Cash on Delivery, and Store Wallet.",
        replyTextKm:
          "យើងទទួលការទូទាត់តាម ABA PayWay (KHQR, ABA PAY, កាតធនាគារ), បង់ប្រាក់ពេលទទួលទំនិញ (COD) និងកាបូបហាង។",
        priority: 80,
        enabled: true,
        updatedAt: isoDaysAgo(2),
      },
    ],
    internalNotes: [
      {
        id: "note_1",
        entityType: "order",
        entityId: "demo_order",
        authorName: "Sopheak Chann",
        body: "Customer asked for double insulation bag for afternoon delivery.",
        createdAt: isoHoursAgo(2),
      },
      {
        id: "note_inbox_srey",
        entityType: "conversation",
        entityId: "00000000-0000-4000-8000-000000000101",
        authorName: "Sok Dara",
        body: "Wants two regular iced Khmer lattes in BKK1. Confirm the $1.50 delivery fee before sending KHQR.",
        createdAt: isoHoursAgo(1),
      },
      {
        id: "note_inbox_dara",
        entityType: "conversation",
        entityId: "00000000-0000-4000-8000-000000000102",
        authorName: "Sok Dara",
        body: "Croissant KHQR is still pending. The slip photo is in the thread and the last reply failed to send.",
        createdAt: isoHoursAgo(1),
      },
    ],
    assignments: {
      "conv:00000000-0000-4000-8000-000000000101": "Sok Dara",
    },
    customRoles: [
      {
        id: "role_sys_owner",
        name: "Owner",
        slug: "owner",
        description: "Full store governance, ABA PayWay credentials, and billing",
        permissions: [...OWNER_DEFAULT_PERMISSIONS],
        isSystem: true,
        updatedAt: isoDaysAgo(30),
      },
      {
        id: "role_sys_manager",
        name: "Manager",
        slug: "manager",
        description: "Operations, catalog, refunds, and staff below manager",
        permissions: [...MANAGER_DEFAULT_PERMISSIONS],
        isSystem: true,
        updatedAt: isoDaysAgo(30),
      },
      {
        id: "role_custom_pos_lead",
        name: "POS shift lead",
        slug: "pos_shift_lead",
        description:
          "Counter POS, cash drawer closeouts, COD confirmation, and inbox replies",
        permissions: [
          "orders:view",
          "orders:view_all",
          "orders:verify_payment",
          "payment:verify",
          "orders:fulfill",
          "inbox:view",
          "inbox:reply",
          "catalog:view",
          "finance:view",
        ],
        isSystem: false,
        updatedAt: isoDaysAgo(3),
      },
    ],
    staffCustomRoleMap: {},
    shifts: [
      {
        id: "shift_open_1",
        storeId,
        cashierName: "Dara Sok",
        status: "open",
        openedAt: isoHoursAgo(4),
        closedAt: null,
        openingCashMinor: 10000,
        cashSalesMinor: 4260,
        paywayTotalMinor: 8940,
        codCollectedMinor: 2450,
        refundTotalMinor: 500,
        expectedCashMinor: computeCashierShiftExpectedCash({
          openingCashMinor: 10000,
          cashSalesMinor: 4260,
          codCollectedMinor: 2450,
          refundTotalMinor: 500,
        }),
        countedCashMinor: null,
        cashVarianceMinor: null,
        note: "Morning register drawer #1",
      },
      {
        id: "shift_closed_1",
        storeId,
        cashierName: "Sopheak Chann",
        status: "closed",
        openedAt: isoHoursAgo(28),
        closedAt: isoHoursAgo(19),
        openingCashMinor: 10000,
        cashSalesMinor: 6850,
        paywayTotalMinor: 14200,
        codCollectedMinor: 3100,
        refundTotalMinor: 0,
        expectedCashMinor: 19950,
        countedCashMinor: 19950,
        cashVarianceMinor: 0,
        note: "Balanced with zero variance",
      },
    ],
    activityLogs: [
      {
        id: "act_1",
        category: "shifts",
        actorName: "Dara Sok",
        action: "Opened cashier shift",
        targetLabel: "Register #1",
        detail: "Opening float $100.00",
        createdAt: isoHoursAgo(4),
      },
      {
        id: "act_2",
        category: "inventory",
        actorName: "Sopheak Chann",
        action: "Shipped inter-branch transfer",
        targetLabel: "TRF-2026-009",
        detail: "6 units Ceramic Pour-Over Dripper to Toul Kork",
        createdAt: isoHoursAgo(3),
      },
      {
        id: "act_3",
        category: "promotions",
        actorName: "Sopheak Chann",
        action: "Created promo code",
        targetLabel: "PP2OFF",
        detail: "$2.00 off orders above $15.00",
        createdAt: isoDaysAgo(1),
      },
      {
        id: "act_4",
        category: "customers",
        actorName: "Sopheak Chann",
        action: "Blacklisted customer",
        targetLabel: "Bora Nhem",
        detail: "Repeated refused COD orders",
        createdAt: isoDaysAgo(2),
      },
    ],
    branches: [
      {
        id: storeId,
        name: storeName || "Flagship BKK1",
        slug: storeSlug || "flagship-bkk1",
        location: "BKK1, Phnom Penh",
        currency: "USD",
        status: "active",
        openOrdersCount: 3,
        pendingPaywayCount: 1,
        unpaidCodCount: 2,
        customerWalletLiabilityMinor: 3750,
        inTransitTransfersCount: 1,
        productCount: 28,
        staffCount: 4,
        monthlyRevenueMinor: 124800,
        monthlyCogsMinor: 56200,
        createdAt: isoDaysAgo(60),
      },
      {
        id: "branch_toul_kork",
        name: `${storeName || "HangBong"} — Toul Kork`,
        slug: `${storeSlug || "hangbong"}-toul-kork`,
        location: "Toul Kork, Phnom Penh",
        currency: "USD",
        status: "active",
        openOrdersCount: 0,
        pendingPaywayCount: 0,
        unpaidCodCount: 0,
        customerWalletLiabilityMinor: 0,
        inTransitTransfersCount: 1,
        productCount: 24,
        staffCount: 3,
        monthlyRevenueMinor: 84200,
        monthlyCogsMinor: 39100,
        createdAt: isoDaysAgo(35),
      },
      {
        id: "branch_siem_reap",
        name: `${storeName || "HangBong"} — Siem Reap Pop-up`,
        slug: `${storeSlug || "hangbong"}-siem-reap`,
        location: "Wat Bo, Siem Reap",
        currency: "USD",
        status: "draft",
        openOrdersCount: 0,
        pendingPaywayCount: 0,
        unpaidCodCount: 0,
        customerWalletLiabilityMinor: 0,
        inTransitTransfersCount: 0,
        productCount: 12,
        staffCount: 1,
        monthlyRevenueMinor: 19500,
        monthlyCogsMinor: 9400,
        createdAt: isoDaysAgo(10),
      },
    ],
    transfers: [
      {
        id: "trf_1",
        transferNumber: "TRF-2026-009",
        fromStoreId: storeId,
        fromStoreName: storeName || "Flagship BKK1",
        toStoreId: "branch_toul_kork",
        toStoreName: `${storeName || "HangBong"} — Toul Kork`,
        status: "in_transit",
        items: [
          {
            sku: "DRP-WHT-01",
            productName: "Ceramic Pour-Over Dripper",
            variantTitle: "Matte White",
            qty: 6,
            unitCostMinor: 850,
          },
          {
            sku: "MK-ARB-500",
            productName: "Mondulkiri Arabica Roast",
            variantTitle: "500g Whole Bean",
            qty: 12,
            unitCostMinor: 620,
          },
        ],
        note: "Weekend replenishment van",
        createdBy: "Sopheak Chann",
        receivedBy: null,
        shippedAt: isoHoursAgo(3),
        receivedAt: null,
        createdAt: isoHoursAgo(4),
      },
      {
        id: "trf_2",
        transferNumber: "TRF-2026-006",
        fromStoreId: storeId,
        fromStoreName: storeName || "Flagship BKK1",
        toStoreId: "branch_siem_reap",
        toStoreName: `${storeName || "HangBong"} — Siem Reap Pop-up`,
        status: "received",
        items: [
          {
            sku: "MK-ARB-500",
            productName: "Mondulkiri Arabica Roast",
            variantTitle: "500g Whole Bean",
            qty: 20,
            unitCostMinor: 620,
          },
        ],
        note: "Bus express parcel #VB-8812",
        createdBy: "Sopheak Chann",
        receivedBy: "Dara Sok",
        shippedAt: isoDaysAgo(5),
        receivedAt: isoDaysAgo(4),
        createdAt: isoDaysAgo(5),
      },
    ],
    subscription: {
      plan: "pro",
      billingCycle: "monthly",
      status: "active",
      currentPeriodStart: isoDaysAgo(12),
      currentPeriodEnd: isoDaysFromNow(18),
      broadcastsUsedThisMonth: 4,
      invoices: [
        {
          id: "inv_1",
          invoiceNumber: "INV-2026-1102",
          plan: "pro",
          billingCycle: "monthly",
          amountMinor: 3900,
          status: "paid",
          paymentMethod: "ABA PayWay KHQR",
          tranId: "HBPRO261102A9",
          issuedAt: isoDaysAgo(12),
        },
        {
          id: "inv_2",
          invoiceNumber: "INV-2026-1002",
          plan: "starter",
          billingCycle: "monthly",
          amountMinor: 1500,
          status: "paid",
          paymentMethod: "ABA PayWay Cards",
          tranId: "HBSTR261002C4",
          issuedAt: isoDaysAgo(42),
        },
      ],
    },
    lowStockAutoAlertEnabled: true,
    backInStockSubscribers: {},
  }
}

interface StaticMvpContextValue extends StaticMvpSnapshot {
  activePlanDef: (typeof PLAN_CATALOG)[number]
  logActivity: (
    category: ActivityCategory,
    action: string,
    targetLabel: string,
    detail: string
  ) => void
  upsertPromotion: (promo: Omit<PromotionRule, "id" | "createdAt" | "usageCount"> & { id?: string }) => void
  togglePromotionActive: (id: string) => void
  deletePromotion: (id: string) => void
  saveProductExtras: (extras: ProductCatalogExtras) => void
  getVariantCostMinor: (productId: string, variantId: string, fallbackPriceMinor: number) => number
  recordStockMovement: (input: Omit<StockMovementRecord, "id" | "storeId" | "createdAt">) => void
  saveOrderEdit: (input: {
    orderId: string
    items: OrderEditOverride["items"]
    discountMinor: number
    deliveryFeeMinor: number
    previousTotalMinor: number
    reason: string
  }) => void
  recordPosOrder: (order: Omit<PosOrderRecord, "id" | "orderNumber" | "storeId" | "createdAt" | "source">) => PosOrderRecord
  updateCustomer: (customerId: string, patch: Partial<CrmCustomerRecord>) => void
  addCustomerAddress: (customerId: string, address: Omit<CustomerSavedAddress, "id">) => void
  removeCustomerAddress: (customerId: string, addressId: string) => void
  adjustCustomerPoints: (customerId: string, pointsDelta: number, reason: string) => void
  adjustCustomerWallet: (customerId: string, amountMinorDelta: number, reason: string) => void
  toggleCustomerBlacklist: (customerId: string, blacklisted: boolean, reason: string) => void
  updateLoyaltyConfig: (patch: Partial<StoreLoyaltyConfig>) => void
  createBroadcast: (input: Omit<BroadcastCampaignRecord, "id" | "createdAt" | "sentCount" | "failedCount" | "blockedCount">) => BroadcastCampaignRecord
  updateBroadcastStatus: (id: string, patch: Partial<BroadcastCampaignRecord>) => void
  upsertFaqRule: (rule: Omit<FaqRuleRecord, "id" | "updatedAt"> & { id?: string }) => void
  toggleFaqRule: (id: string) => void
  deleteFaqRule: (id: string) => void
  addInternalNote: (entityType: "order" | "conversation", entityId: string, body: string) => void
  assignEntity: (entityKey: string, assigneeName: string) => void
  upsertCustomRole: (role: Omit<CustomStoreRoleRecord, "id" | "updatedAt" | "isSystem"> & { id?: string }) => void
  deleteCustomRole: (roleId: string) => void
  assignStaffCustomRole: (staffId: string, customRoleId: string | null) => void
  openCashierShift: (openingCashMinor: number, note: string) => void
  closeCashierShift: (shiftId: string, countedCashMinor: number, note: string) => void
  duplicateBranch: (sourceId: string, newName: string, newLocation: string) => BranchSummaryRecord
  toggleArchiveBranch: (branchId: string) => void
  deleteBranchLocal: (branchId: string) => void
  createTransfer: (input: {
    fromStoreId: string
    toStoreId: string
    items: InventoryTransferItem[]
    note: string
  }) => void
  advanceTransferStatus: (transferId: string, nextStatus: "in_transit" | "received" | "cancelled") => void
  upgradeSubscriptionPlan: (plan: SubscriptionPlanId, billingCycle: BillingCycle, paymentMethod: string) => void
  setLowStockAutoAlertEnabled: (enabled: boolean) => void
}

const StaticMvpContext = React.createContext<StaticMvpContextValue | null>(null)

export function StaticMvpProvider({ children }: { children: React.ReactNode }) {
  const { activeStore, ownerProfile } = useHangBong()
  const storeId = activeStore.id || "default-store"
  const actorName = ownerProfile.name || "Store Owner"

  const storageKey = `hb_static_mvp_${STORAGE_VERSION}_${storeId}`
  const [state, setState] = React.useState<StaticMvpSnapshot>(() =>
    createInitialSnapshot(storeId, activeStore.name, activeStore.slug)
  )

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(storageKey)
        if (saved) {
          const parsed = JSON.parse(saved) as Partial<StaticMvpSnapshot>
          const seed = createInitialSnapshot(
            storeId,
            activeStore.name,
            activeStore.slug
          )
          const savedNotes = parsed.internalNotes
          const internalNotes = savedNotes
            ? [
                ...seed.internalNotes.filter(
                  (note) =>
                    note.entityType === "conversation" &&
                    !savedNotes.some((item) => item.id === note.id)
                ),
                ...savedNotes,
              ]
            : seed.internalNotes
          setState({
            ...seed,
            ...parsed,
            internalNotes,
            assignments: {
              ...seed.assignments,
              ...(parsed.assignments ?? {}),
            },
          })
          return
        }
      } catch {
        // Fall back to fresh snapshot if localStorage is unavailable.
      }
      setState(
        createInitialSnapshot(storeId, activeStore.name, activeStore.slug)
      )
    }, 0)
    return () => window.clearTimeout(timer)
  }, [storageKey, storeId, activeStore.name, activeStore.slug])

  const updateState = React.useCallback(
    (updater: (prev: StaticMvpSnapshot) => StaticMvpSnapshot) => {
      setState((prev) => {
        const next = updater(prev)
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(next))
        } catch {
          // Ignore quota errors in demo storage.
        }
        return next
      })
    },
    [storageKey]
  )

  const appendActivity = React.useCallback(
    (
      prev: StaticMvpSnapshot,
      category: ActivityCategory,
      action: string,
      targetLabel: string,
      detail: string
    ): StoreActivityLogRecord[] => [
      {
        id: uid("act"),
        category,
        actorName,
        action,
        targetLabel,
        detail,
        createdAt: new Date().toISOString(),
      },
      ...prev.activityLogs.slice(0, 99),
    ],
    [actorName]
  )

  const logActivity = React.useCallback(
    (
      category: ActivityCategory,
      action: string,
      targetLabel: string,
      detail: string
    ) => {
      updateState((prev) => ({
        ...prev,
        activityLogs: appendActivity(prev, category, action, targetLabel, detail),
      }))
    },
    [appendActivity, updateState]
  )

  const upsertPromotion = React.useCallback<StaticMvpContextValue["upsertPromotion"]>(
    (input) => {
      updateState((prev) => {
        const existing = input.id
          ? prev.promotions.find((p) => p.id === input.id)
          : null
        const record: PromotionRule = existing
          ? { ...existing, ...input, id: existing.id }
          : {
              ...input,
              id: uid("promo"),
              usageCount: 0,
              createdAt: new Date().toISOString(),
            }
        const promotions = existing
          ? prev.promotions.map((p) => (p.id === existing.id ? record : p))
          : [record, ...prev.promotions]
        return {
          ...prev,
          promotions,
          activityLogs: appendActivity(
            prev,
            "promotions",
            existing ? "Updated promotion" : "Created promotion",
            record.code ?? record.name,
            record.name
          ),
        }
      })
    },
    [appendActivity, updateState]
  )

  const togglePromotionActive = React.useCallback(
    (id: string) => {
      updateState((prev) => ({
        ...prev,
        promotions: prev.promotions.map((p) =>
          p.id === id ? { ...p, active: !p.active } : p
        ),
      }))
    },
    [updateState]
  )

  const deletePromotion = React.useCallback(
    (id: string) => {
      updateState((prev) => {
        const target = prev.promotions.find((p) => p.id === id)
        return {
          ...prev,
          promotions: prev.promotions.filter((p) => p.id !== id),
          activityLogs: target
            ? appendActivity(
                prev,
                "promotions",
                "Deleted promotion",
                target.code ?? target.name,
                target.name
              )
            : prev.activityLogs,
        }
      })
    },
    [appendActivity, updateState]
  )

  const saveProductExtras = React.useCallback(
    (extras: ProductCatalogExtras) => {
      updateState((prev) => ({
        ...prev,
        productExtras: {
          ...prev.productExtras,
          [extras.productId]: extras,
        },
        activityLogs: appendActivity(
          prev,
          "inventory",
          "Updated catalog pricing & modifiers",
          extras.productId,
          `${extras.modifierGroups.length} modifier groups`
        ),
      }))
    },
    [appendActivity, updateState]
  )

  const getVariantCostMinor = React.useCallback(
    (productId: string, variantId: string, fallbackPriceMinor: number) => {
      const saved = state.productExtras[productId]?.costByVariantId[variantId]
      if (typeof saved === "number" && Number.isFinite(saved)) return saved
      return Math.round(fallbackPriceMinor * 0.48)
    },
    [state.productExtras]
  )

  const recordStockMovement = React.useCallback<
    StaticMvpContextValue["recordStockMovement"]
  >(
    (input) => {
      updateState((prev) => ({
        ...prev,
        stockMovements: [
          {
            ...input,
            id: uid("mov"),
            storeId,
            createdAt: new Date().toISOString(),
          },
          ...prev.stockMovements.slice(0, 199),
        ],
      }))
    },
    [storeId, updateState]
  )

  const saveOrderEdit = React.useCallback<StaticMvpContextValue["saveOrderEdit"]>(
    (input) => {
      updateState((prev) => {
        const subtotalMinor = input.items.reduce(
          (sum, item) => sum + item.unitPriceMinor * item.quantity,
          0
        )
        const totalMinor = Math.max(
          0,
          subtotalMinor - input.discountMinor + input.deliveryFeeMinor
        )
        const existing = prev.orderEdits[input.orderId]
        const revisionNo = (existing?.revisions.length ?? 0) + 1
        const revision = {
          id: uid("rev"),
          orderId: input.orderId,
          revisionNo,
          actorName,
          reason: input.reason || "Order updated before fulfillment",
          previousTotalMinor: input.previousTotalMinor,
          nextTotalMinor: totalMinor,
          totalDeltaMinor: totalMinor - input.previousTotalMinor,
          summary: `${input.items.length} line items · discount $${(input.discountMinor / 100).toFixed(2)}`,
          createdAt: new Date().toISOString(),
        }
        return {
          ...prev,
          orderEdits: {
            ...prev.orderEdits,
            [input.orderId]: {
              orderId: input.orderId,
              items: input.items,
              discountMinor: input.discountMinor,
              deliveryFeeMinor: input.deliveryFeeMinor,
              subtotalMinor,
              totalMinor,
              revisions: [revision, ...(existing?.revisions ?? [])],
            },
          },
          activityLogs: appendActivity(
            prev,
            "orders",
            "Edited order before fulfillment",
            input.orderId.slice(0, 8),
            revision.reason
          ),
        }
      })
    },
    [actorName, appendActivity, updateState]
  )

  const recordPosOrder = React.useCallback<StaticMvpContextValue["recordPosOrder"]>(
    (input) => {
      const orderNumber = `POS-${Math.floor(10000 + Math.random() * 89999)}`
      const created: PosOrderRecord = {
        ...input,
        id: uid("pos_ord"),
        orderNumber,
        storeId,
        source: "pos",
        createdAt: new Date().toISOString(),
      }
      updateState((prev) => {
        const newMovements: StockMovementRecord[] = created.items.map((item) => ({
          id: uid("mov"),
          storeId,
          productId: item.productId,
          variantId: item.variantId,
          productName: item.name,
          variantTitle: item.variantTitle,
          sku: item.sku,
          movementType: "pos_sale",
          qtyDelta: -item.quantity,
          resultingStockQty: 0,
          unitCostMinor: item.unitCostMinor,
          refLabel: orderNumber,
          note: `Counter POS (${created.paymentMethod === "cash" ? "Cash" : "ABA PayWay"})`,
          actorName: created.cashierName,
          createdAt: created.createdAt,
        }))

        const shifts = prev.shifts.map((shift) => {
          if (shift.status !== "open") return shift
          const cashSalesMinor =
            shift.cashSalesMinor +
            (created.paymentMethod === "cash" ? created.totalMinor : 0)
          const paywayTotalMinor =
            shift.paywayTotalMinor +
            (created.paymentMethod === "aba_payway" ? created.totalMinor : 0)
          return {
            ...shift,
            cashSalesMinor,
            paywayTotalMinor,
            expectedCashMinor: computeCashierShiftExpectedCash({
              openingCashMinor: shift.openingCashMinor,
              cashSalesMinor,
              codCollectedMinor: shift.codCollectedMinor,
              refundTotalMinor: shift.refundTotalMinor,
            }),
          }
        })

        const promotions = created.promoCode
          ? prev.promotions.map((p) =>
              p.code?.toUpperCase() === created.promoCode?.toUpperCase()
                ? { ...p, usageCount: p.usageCount + 1 }
                : p
            )
          : prev.promotions

        const customers = created.customerId
          ? prev.customers.map((c) => {
              if (c.id !== created.customerId) return c
              const earnedPoints = prev.loyaltyConfig.enabled
                ? Math.floor(
                    (created.totalMinor / 100) * prev.loyaltyConfig.earnPointsPerUsd
                  )
                : 0
              const nextSpend = c.lifetimeSpendMinor + created.totalMinor
              const nextPoints = c.loyaltyPoints + earnedPoints
              return {
                ...c,
                lifetimeSpendMinor: nextSpend,
                orderCount: c.orderCount + 1,
                isVip:
                  c.isVip ||
                  nextSpend >= prev.loyaltyConfig.vipSpendThresholdMinor,
                lastOrderAt: created.createdAt,
                loyaltyPoints: nextPoints,
                loyaltyLedger:
                  earnedPoints > 0
                    ? [
                        {
                          id: uid("loy"),
                          pointsDelta: earnedPoints,
                          balanceAfter: nextPoints,
                          reason: `POS sale ${orderNumber}`,
                          actorName: created.cashierName,
                          createdAt: created.createdAt,
                        },
                        ...c.loyaltyLedger,
                      ]
                    : c.loyaltyLedger,
                recentOrders: [
                  {
                    id: created.id,
                    orderNumber,
                    status: created.status,
                    totalMinor: created.totalMinor,
                    createdAt: created.createdAt,
                  },
                  ...c.recentOrders,
                ],
              }
            })
          : prev.customers

        return {
          ...prev,
          posOrders: [created, ...prev.posOrders],
          stockMovements: [...newMovements, ...prev.stockMovements],
          shifts,
          promotions,
          customers,
          activityLogs: appendActivity(
            prev,
            "orders",
            "Completed POS sale",
            orderNumber,
            `${created.items.length} items · $${(created.totalMinor / 100).toFixed(2)}`
          ),
        }
      })
      return created
    },
    [appendActivity, storeId, updateState]
  )

  const updateCustomer = React.useCallback(
    (customerId: string, patch: Partial<CrmCustomerRecord>) => {
      updateState((prev) => ({
        ...prev,
        customers: prev.customers.map((c) =>
          c.id === customerId ? { ...c, ...patch } : c
        ),
      }))
    },
    [updateState]
  )

  const addCustomerAddress = React.useCallback(
    (customerId: string, address: Omit<CustomerSavedAddress, "id">) => {
      updateState((prev) => ({
        ...prev,
        customers: prev.customers.map((c) =>
          c.id === customerId
            ? {
                ...c,
                savedAddresses: [
                  ...c.savedAddresses,
                  { ...address, id: uid("addr") },
                ],
              }
            : c
        ),
      }))
    },
    [updateState]
  )

  const removeCustomerAddress = React.useCallback(
    (customerId: string, addressId: string) => {
      updateState((prev) => ({
        ...prev,
        customers: prev.customers.map((c) =>
          c.id === customerId
            ? {
                ...c,
                savedAddresses: c.savedAddresses.filter(
                  (a) => a.id !== addressId
                ),
              }
            : c
        ),
      }))
    },
    [updateState]
  )

  const adjustCustomerPoints = React.useCallback(
    (customerId: string, pointsDelta: number, reason: string) => {
      updateState((prev) => {
        const target = prev.customers.find((c) => c.id === customerId)
        return {
          ...prev,
          customers: prev.customers.map((c) => {
            if (c.id !== customerId) return c
            const nextBalance = Math.max(0, c.loyaltyPoints + pointsDelta)
            return {
              ...c,
              loyaltyPoints: nextBalance,
              loyaltyLedger: [
                {
                  id: uid("loy"),
                  pointsDelta,
                  balanceAfter: nextBalance,
                  reason,
                  actorName,
                  createdAt: new Date().toISOString(),
                },
                ...c.loyaltyLedger,
              ],
            }
          }),
          activityLogs: target
            ? appendActivity(
                prev,
                "customers",
                "Adjusted loyalty points",
                `${target.firstName} ${target.lastName}`.trim(),
                `${pointsDelta > 0 ? "+" : ""}${pointsDelta} pts (${reason})`
              )
            : prev.activityLogs,
        }
      })
    },
    [actorName, appendActivity, updateState]
  )

  const adjustCustomerWallet = React.useCallback(
    (customerId: string, amountMinorDelta: number, reason: string) => {
      updateState((prev) => {
        const target = prev.customers.find((c) => c.id === customerId)
        return {
          ...prev,
          customers: prev.customers.map((c) => {
            if (c.id !== customerId) return c
            const nextBalance = Math.max(
              0,
              c.walletBalanceMinor + amountMinorDelta
            )
            return {
              ...c,
              walletBalanceMinor: nextBalance,
              walletLedger: [
                {
                  id: uid("wal"),
                  amountMinorDelta,
                  balanceAfterMinor: nextBalance,
                  reason,
                  actorName,
                  createdAt: new Date().toISOString(),
                },
                ...c.walletLedger,
              ],
            }
          }),
          activityLogs: target
            ? appendActivity(
                prev,
                "customers",
                "Adjusted store credit",
                `${target.firstName} ${target.lastName}`.trim(),
                `${amountMinorDelta >= 0 ? "+" : "-"}$${(Math.abs(amountMinorDelta) / 100).toFixed(2)} (${reason})`
              )
            : prev.activityLogs,
        }
      })
    },
    [actorName, appendActivity, updateState]
  )

  const toggleCustomerBlacklist = React.useCallback(
    (customerId: string, blacklisted: boolean, reason: string) => {
      updateState((prev) => {
        const target = prev.customers.find((c) => c.id === customerId)
        return {
          ...prev,
          customers: prev.customers.map((c) =>
            c.id === customerId
              ? {
                  ...c,
                  isBlacklisted: blacklisted,
                  blacklistReason: blacklisted ? reason : "",
                }
              : c
          ),
          activityLogs: target
            ? appendActivity(
                prev,
                "customers",
                blacklisted ? "Blacklisted customer" : "Removed customer blacklist",
                `${target.firstName} ${target.lastName}`.trim(),
                blacklisted ? reason : "Restored checkout access"
              )
            : prev.activityLogs,
        }
      })
    },
    [appendActivity, updateState]
  )

  const updateLoyaltyConfig = React.useCallback(
    (patch: Partial<StoreLoyaltyConfig>) => {
      updateState((prev) => ({
        ...prev,
        loyaltyConfig: { ...prev.loyaltyConfig, ...patch },
        activityLogs: appendActivity(
          prev,
          "customers",
          "Updated loyalty & rewards rules",
          "Loyalty program",
          "Updated earn, redeem, or VIP threshold"
        ),
      }))
    },
    [appendActivity, updateState]
  )

  const createBroadcast = React.useCallback<
    StaticMvpContextValue["createBroadcast"]
  >(
    (input) => {
      const created: BroadcastCampaignRecord = {
        ...input,
        id: uid("bc"),
        sentCount: 0,
        failedCount: 0,
        blockedCount: 0,
        createdAt: new Date().toISOString(),
      }
      updateState((prev) => ({
        ...prev,
        broadcasts: [created, ...prev.broadcasts],
        subscription: {
          ...prev.subscription,
          broadcastsUsedThisMonth:
            input.status === "sending"
              ? prev.subscription.broadcastsUsedThisMonth + 1
              : prev.subscription.broadcastsUsedThisMonth,
        },
        activityLogs: appendActivity(
          prev,
          "promotions",
          "Created broadcast campaign",
          created.name,
          `${created.totalRecipients} targeted recipients`
        ),
      }))
      return created
    },
    [appendActivity, updateState]
  )

  const updateBroadcastStatus = React.useCallback(
    (id: string, patch: Partial<BroadcastCampaignRecord>) => {
      updateState((prev) => {
        const target = prev.broadcasts.find((b) => b.id === id)
        const startingFreshSend =
          Boolean(target) &&
          (target?.status === "draft" || target?.status === "scheduled") &&
          patch.status === "sending"
        return {
          ...prev,
          broadcasts: prev.broadcasts.map((b) =>
            b.id === id ? { ...b, ...patch } : b
          ),
          subscription: startingFreshSend
            ? {
                ...prev.subscription,
                broadcastsUsedThisMonth:
                  prev.subscription.broadcastsUsedThisMonth + 1,
              }
            : prev.subscription,
        }
      })
    },
    [updateState]
  )

  const upsertFaqRule = React.useCallback<StaticMvpContextValue["upsertFaqRule"]>(
    (input) => {
      updateState((prev) => {
        const existing = input.id
          ? prev.faqRules.find((r) => r.id === input.id)
          : null
        const nextRule: FaqRuleRecord = existing
          ? { ...existing, ...input, id: existing.id, updatedAt: new Date().toISOString() }
          : { ...input, id: uid("faq"), updatedAt: new Date().toISOString() }
        return {
          ...prev,
          faqRules: existing
            ? prev.faqRules.map((r) => (r.id === existing.id ? nextRule : r))
            : [nextRule, ...prev.faqRules],
        }
      })
    },
    [updateState]
  )

  const toggleFaqRule = React.useCallback(
    (id: string) => {
      updateState((prev) => ({
        ...prev,
        faqRules: prev.faqRules.map((r) =>
          r.id === id
            ? { ...r, enabled: !r.enabled, updatedAt: new Date().toISOString() }
            : r
        ),
      }))
    },
    [updateState]
  )

  const deleteFaqRule = React.useCallback(
    (id: string) => {
      updateState((prev) => ({
        ...prev,
        faqRules: prev.faqRules.filter((r) => r.id !== id),
      }))
    },
    [updateState]
  )

  const addInternalNote = React.useCallback(
    (entityType: "order" | "conversation", entityId: string, body: string) => {
      const clean = body.trim()
      if (!clean) return
      updateState((prev) => ({
        ...prev,
        internalNotes: [
          {
            id: uid("note"),
            entityType,
            entityId,
            authorName: actorName,
            body: clean,
            createdAt: new Date().toISOString(),
          },
          ...prev.internalNotes,
        ],
      }))
    },
    [actorName, updateState]
  )

  const assignEntity = React.useCallback(
    (entityKey: string, assigneeName: string) => {
      updateState((prev) => ({
        ...prev,
        assignments: {
          ...prev.assignments,
          [entityKey]: assigneeName,
        },
        activityLogs: appendActivity(
          prev,
          "team",
          "Updated assignment",
          entityKey,
          assigneeName ? `Assigned to ${assigneeName}` : "Unassigned"
        ),
      }))
    },
    [appendActivity, updateState]
  )

  const upsertCustomRole = React.useCallback<
    StaticMvpContextValue["upsertCustomRole"]
  >(
    (input) => {
      updateState((prev) => {
        const existing = input.id
          ? prev.customRoles.find((r) => r.id === input.id)
          : null
        const record: CustomStoreRoleRecord = existing
          ? {
              ...existing,
              ...input,
              id: existing.id,
              updatedAt: new Date().toISOString(),
            }
          : {
              ...input,
              id: uid("role"),
              isSystem: false,
              updatedAt: new Date().toISOString(),
            }
        return {
          ...prev,
          customRoles: existing
            ? prev.customRoles.map((r) => (r.id === existing.id ? record : r))
            : [...prev.customRoles, record],
          activityLogs: appendActivity(
            prev,
            "team",
            existing ? "Updated custom role" : "Created custom role",
            record.name,
            `${record.permissions.length} permissions`
          ),
        }
      })
    },
    [appendActivity, updateState]
  )

  const deleteCustomRole = React.useCallback(
    (roleId: string) => {
      updateState((prev) => {
        const target = prev.customRoles.find((r) => r.id === roleId)
        return {
          ...prev,
          customRoles: prev.customRoles.filter((r) => r.id !== roleId),
          activityLogs: target
            ? appendActivity(
                prev,
                "team",
                "Deleted custom role",
                target.name,
                "Removed custom role"
              )
            : prev.activityLogs,
        }
      })
    },
    [appendActivity, updateState]
  )

  const assignStaffCustomRole = React.useCallback(
    (staffId: string, customRoleId: string | null) => {
      updateState((prev) => ({
        ...prev,
        staffCustomRoleMap: {
          ...prev.staffCustomRoleMap,
          [staffId]: customRoleId,
        },
      }))
    },
    [updateState]
  )

  const openCashierShift = React.useCallback(
    (openingCashMinor: number, note: string) => {
      updateState((prev) => {
        const shift: CashierShiftRecord = {
          id: uid("shift"),
          storeId,
          cashierName: actorName,
          status: "open",
          openedAt: new Date().toISOString(),
          closedAt: null,
          openingCashMinor,
          cashSalesMinor: 0,
          paywayTotalMinor: 0,
          codCollectedMinor: 0,
          refundTotalMinor: 0,
          expectedCashMinor: openingCashMinor,
          countedCashMinor: null,
          cashVarianceMinor: null,
          note,
        }
        return {
          ...prev,
          shifts: [shift, ...prev.shifts],
          activityLogs: appendActivity(
            prev,
            "shifts",
            "Opened cashier shift",
            actorName,
            `Opening float $${(openingCashMinor / 100).toFixed(2)}`
          ),
        }
      })
    },
    [actorName, appendActivity, storeId, updateState]
  )

  const closeCashierShift = React.useCallback(
    (shiftId: string, countedCashMinor: number, note: string) => {
      updateState((prev) => {
        const target = prev.shifts.find((s) => s.id === shiftId)
        if (!target) return prev
        const variance = countedCashMinor - target.expectedCashMinor
        return {
          ...prev,
          shifts: prev.shifts.map((s) =>
            s.id === shiftId
              ? {
                  ...s,
                  status: "closed",
                  closedAt: new Date().toISOString(),
                  countedCashMinor,
                  cashVarianceMinor: variance,
                  note: note || s.note,
                }
              : s
          ),
          activityLogs: appendActivity(
            prev,
            "shifts",
            "Closed cashier shift",
            target.cashierName,
            `Counted $${(countedCashMinor / 100).toFixed(2)} (variance ${variance >= 0 ? "+" : "-"}$${(Math.abs(variance) / 100).toFixed(2)})`
          ),
        }
      })
    },
    [appendActivity, updateState]
  )

  const duplicateBranch = React.useCallback(
    (sourceId: string, newName: string, newLocation: string) => {
      const source =
        state.branches.find((b) => b.id === sourceId) ?? state.branches[0]
      const slug = newName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
      const created: BranchSummaryRecord = {
        id: uid("branch"),
        name: newName,
        slug: slug || `branch-${Date.now().toString(36)}`,
        location: newLocation,
        currency: source?.currency ?? "USD",
        status: "draft",
        openOrdersCount: 0,
        pendingPaywayCount: 0,
        unpaidCodCount: 0,
        customerWalletLiabilityMinor: 0,
        inTransitTransfersCount: 0,
        productCount: source?.productCount ?? 0,
        staffCount: 1,
        monthlyRevenueMinor: 0,
        monthlyCogsMinor: 0,
        createdAt: new Date().toISOString(),
      }
      updateState((prev) => ({
        ...prev,
        branches: [...prev.branches, created],
        activityLogs: appendActivity(
          prev,
          "stores",
          "Duplicated store",
          created.name,
          `Cloned catalog & settings from ${source?.name ?? "store"}`
        ),
      }))
      return created
    },
    [appendActivity, state.branches, updateState]
  )

  const toggleArchiveBranch = React.useCallback(
    (branchId: string) => {
      updateState((prev) => {
        const target = prev.branches.find((b) => b.id === branchId)
        if (!target) return prev
        const nextStatus = target.status === "archived" ? "active" : "archived"
        return {
          ...prev,
          branches: prev.branches.map((b) =>
            b.id === branchId ? { ...b, status: nextStatus } : b
          ),
          activityLogs: appendActivity(
            prev,
            "stores",
            nextStatus === "archived" ? "Archived store" : "Restored store",
            target.name,
            `Status changed to ${nextStatus}`
          ),
        }
      })
    },
    [appendActivity, updateState]
  )

  const deleteBranchLocal = React.useCallback(
    (branchId: string) => {
      updateState((prev) => {
        const target = prev.branches.find((b) => b.id === branchId)
        return {
          ...prev,
          branches: prev.branches.filter((b) => b.id !== branchId),
          activityLogs: target
            ? appendActivity(
                prev,
                "stores",
                "Deleted store",
                target.name,
                "Passed pre-delete obligation checks"
              )
            : prev.activityLogs,
        }
      })
    },
    [appendActivity, updateState]
  )

  const createTransfer = React.useCallback<StaticMvpContextValue["createTransfer"]>(
    (input) => {
      updateState((prev) => {
        const fromBranch = prev.branches.find((b) => b.id === input.fromStoreId)
        const toBranch = prev.branches.find((b) => b.id === input.toStoreId)
        const transferNumber = `TRF-2026-${String(prev.transfers.length + 10).padStart(3, "0")}`
        const record: InventoryTransferRecord = {
          id: uid("trf"),
          transferNumber,
          fromStoreId: input.fromStoreId,
          fromStoreName: fromBranch?.name ?? "Source branch",
          toStoreId: input.toStoreId,
          toStoreName: toBranch?.name ?? "Destination branch",
          status: "draft",
          items: input.items,
          note: input.note,
          createdBy: actorName,
          receivedBy: null,
          shippedAt: null,
          receivedAt: null,
          createdAt: new Date().toISOString(),
        }
        return {
          ...prev,
          transfers: [record, ...prev.transfers],
          activityLogs: appendActivity(
            prev,
            "inventory",
            "Created stock transfer",
            transferNumber,
            `${record.fromStoreName} -> ${record.toStoreName}`
          ),
        }
      })
    },
    [actorName, appendActivity, updateState]
  )

  const advanceTransferStatus = React.useCallback(
    (transferId: string, nextStatus: "in_transit" | "received" | "cancelled") => {
      updateState((prev) => {
        const target = prev.transfers.find((t) => t.id === transferId)
        if (!target) return prev
        const now = new Date().toISOString()
        const newMovements: StockMovementRecord[] =
          nextStatus === "in_transit"
            ? target.items.map((item) => ({
                id: uid("mov"),
                storeId: target.fromStoreId,
                productId: item.sku,
                variantId: item.sku,
                productName: item.productName,
                variantTitle: item.variantTitle,
                sku: item.sku,
                movementType: "transfer_out",
                qtyDelta: -item.qty,
                resultingStockQty: 0,
                unitCostMinor: item.unitCostMinor,
                refLabel: target.transferNumber,
                note: `Shipped to ${target.toStoreName}`,
                actorName,
                createdAt: now,
              }))
            : nextStatus === "received"
              ? target.items.map((item) => ({
                  id: uid("mov"),
                  storeId: target.toStoreId,
                  productId: item.sku,
                  variantId: item.sku,
                  productName: item.productName,
                  variantTitle: item.variantTitle,
                  sku: item.sku,
                  movementType: "transfer_in",
                  qtyDelta: item.qty,
                  resultingStockQty: item.qty,
                  unitCostMinor: item.unitCostMinor,
                  refLabel: target.transferNumber,
                  note: `Received from ${target.fromStoreName}`,
                  actorName,
                  createdAt: now,
                }))
              : []

        return {
          ...prev,
          transfers: prev.transfers.map((t) =>
            t.id === transferId
              ? {
                  ...t,
                  status: nextStatus,
                  shippedAt: nextStatus === "in_transit" ? now : t.shippedAt,
                  receivedAt: nextStatus === "received" ? now : t.receivedAt,
                  receivedBy: nextStatus === "received" ? actorName : t.receivedBy,
                }
              : t
          ),
          stockMovements: [...newMovements, ...prev.stockMovements],
          branches: prev.branches.map((b) => {
            if (b.id !== target.fromStoreId && b.id !== target.toStoreId) return b
            const delta =
              nextStatus === "in_transit"
                ? 1
                : target.status === "in_transit"
                  ? -1
                  : 0
            return {
              ...b,
              inTransitTransfersCount: Math.max(
                0,
                b.inTransitTransfersCount + delta
              ),
            }
          }),
          activityLogs: appendActivity(
            prev,
            "inventory",
            nextStatus === "in_transit"
              ? "Shipped branch transfer"
              : nextStatus === "received"
                ? "Received branch transfer"
                : "Cancelled branch transfer",
            target.transferNumber,
            `${target.fromStoreName} -> ${target.toStoreName}`
          ),
        }
      })
    },
    [actorName, appendActivity, updateState]
  )

  const upgradeSubscriptionPlan = React.useCallback(
    (
      plan: SubscriptionPlanId,
      billingCycle: BillingCycle,
      paymentMethod: string
    ) => {
      updateState((prev) => {
        const def =
          PLAN_CATALOG.find((p) => p.id === plan) ?? PLAN_CATALOG[1]!
        const amountMinor =
          billingCycle === "yearly" ? def.yearlyPriceMinor : def.monthlyPriceMinor
        const invoiceNumber = `INV-2026-${Math.floor(1200 + Math.random() * 8000)}`
        const tranId = `HBSUB${Date.now().toString(36).toUpperCase()}`
        const now = new Date().toISOString()
        const periodEnd = isoDaysFromNow(billingCycle === "yearly" ? 365 : 30)
        return {
          ...prev,
          subscription: {
            ...prev.subscription,
            plan,
            billingCycle,
            status: "active",
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
            invoices: [
              {
                id: uid("inv"),
                invoiceNumber,
                plan,
                billingCycle,
                amountMinor,
                status: "paid",
                paymentMethod,
                tranId,
                issuedAt: now,
              },
              ...prev.subscription.invoices,
            ],
          },
          activityLogs: appendActivity(
            prev,
            "billing",
            "Updated subscription plan",
            def.name,
            `${billingCycle} via ${paymentMethod}`
          ),
        }
      })
    },
    [appendActivity, updateState]
  )

  const setLowStockAutoAlertEnabled = React.useCallback(
    (enabled: boolean) => {
      updateState((prev) => ({
        ...prev,
        lowStockAutoAlertEnabled: enabled,
      }))
    },
    [updateState]
  )

  const activePlanDef =
    PLAN_CATALOG.find((p) => p.id === state.subscription.plan) ??
    PLAN_CATALOG[1]!

  const value = React.useMemo<StaticMvpContextValue>(
    () => ({
      ...state,
      activePlanDef,
      logActivity,
      upsertPromotion,
      togglePromotionActive,
      deletePromotion,
      saveProductExtras,
      getVariantCostMinor,
      recordStockMovement,
      saveOrderEdit,
      recordPosOrder,
      updateCustomer,
      addCustomerAddress,
      removeCustomerAddress,
      adjustCustomerPoints,
      adjustCustomerWallet,
      toggleCustomerBlacklist,
      updateLoyaltyConfig,
      createBroadcast,
      updateBroadcastStatus,
      upsertFaqRule,
      toggleFaqRule,
      deleteFaqRule,
      addInternalNote,
      assignEntity,
      upsertCustomRole,
      deleteCustomRole,
      assignStaffCustomRole,
      openCashierShift,
      closeCashierShift,
      duplicateBranch,
      toggleArchiveBranch,
      deleteBranchLocal,
      createTransfer,
      advanceTransferStatus,
      upgradeSubscriptionPlan,
      setLowStockAutoAlertEnabled,
    }),
    [
      state,
      activePlanDef,
      logActivity,
      upsertPromotion,
      togglePromotionActive,
      deletePromotion,
      saveProductExtras,
      getVariantCostMinor,
      recordStockMovement,
      saveOrderEdit,
      recordPosOrder,
      updateCustomer,
      addCustomerAddress,
      removeCustomerAddress,
      adjustCustomerPoints,
      adjustCustomerWallet,
      toggleCustomerBlacklist,
      updateLoyaltyConfig,
      createBroadcast,
      updateBroadcastStatus,
      upsertFaqRule,
      toggleFaqRule,
      deleteFaqRule,
      addInternalNote,
      assignEntity,
      upsertCustomRole,
      deleteCustomRole,
      assignStaffCustomRole,
      openCashierShift,
      closeCashierShift,
      duplicateBranch,
      toggleArchiveBranch,
      deleteBranchLocal,
      createTransfer,
      advanceTransferStatus,
      upgradeSubscriptionPlan,
      setLowStockAutoAlertEnabled,
    ]
  )

  return (
    <StaticMvpContext.Provider value={value}>
      {children}
    </StaticMvpContext.Provider>
  )
}

export function useStaticMvp(): StaticMvpContextValue {
  const ctx = React.useContext(StaticMvpContext)
  if (!ctx) {
    throw new Error("useStaticMvp must be used inside StaticMvpProvider")
  }
  return ctx
}
