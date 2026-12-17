import { getStoreLogoUrl, type Locale } from "@/lib/hangbong-types"
import type { StoreOption } from "@/components/store-switcher"

export type SuspendedStoreStateId =
  | "single-suspended"
  | "multi-suspended-selected"
  | "switch-back-active"
  | "suspended-blank-reason"
  | "suspended-long-khmer"

export type BreakDatasetId = "demo" | "worst" | "empty" | "one" | "many"

export type StoreStatus = "active" | "draft" | "suspended"

export interface WorkbenchStore extends StoreOption {
  slug: string
  status: StoreStatus
  suspendedReason: string | null
  suspendedAt: string | null
  todayOrders: number
  todayRevenueLabel: string
  awaitingVerification: number
}

export interface WorkbenchScenario {
  id: SuspendedStoreStateId
  group: "Store status" | "Suspension reason"
  label: string
  locale: Locale
  initialStoreId: string
  stores: WorkbenchStore[]
}

const STORE_BKK1_SUSPENDED: WorkbenchStore = {
  id: "store-bkk1",
  slug: "mekong-roasters-bkk1",
  name: "Mekong Roasters BKK1",
  location: "BKK1, Phnom Penh",
  logoUrl: getStoreLogoUrl("mekong-roasters-bkk1"),
  memberCount: 6,
  status: "suspended",
  suspendedReason:
    "Multiple unresolved KHQR payment disputes were reported on this store. Submit order receipts to platform support to complete review and restore storefront access.",
  suspendedAt: "2026-12-15T08:30:00.000Z",
  todayOrders: 0,
  todayRevenueLabel: "$0.00",
  awaitingVerification: 0,
}

const STORE_TOUL_KORK_ACTIVE: WorkbenchStore = {
  id: "store-toul-kork",
  slug: "mekong-roasters-tk",
  name: "Mekong Roasters Toul Kork",
  location: "Toul Kork, Phnom Penh",
  logoUrl: getStoreLogoUrl("mekong-roasters-tk"),
  memberCount: 4,
  status: "active",
  suspendedReason: null,
  suspendedAt: null,
  todayOrders: 28,
  todayRevenueLabel: "$312.50",
  awaitingVerification: 3,
}

const STORE_SIEM_REAP_ACTIVE: WorkbenchStore = {
  id: "store-siem-reap",
  slug: "mekong-bakery-sr",
  name: "Mekong Bakery Siem Reap",
  location: "Svay Dangkum, Siem Reap",
  logoUrl: getStoreLogoUrl("mekong-bakery-sr"),
  memberCount: 5,
  status: "active",
  suspendedReason: null,
  suspendedAt: null,
  todayOrders: 19,
  todayRevenueLabel: "$184.00",
  awaitingVerification: 1,
}

const STORE_BLANK_REASON: WorkbenchStore = {
  ...STORE_BKK1_SUSPENDED,
  id: "store-blank-reason",
  suspendedReason: null,
  suspendedAt: "2026-12-16T03:15:00.000Z",
}

const STORE_LONG_KHMER: WorkbenchStore = {
  ...STORE_BKK1_SUSPENDED,
  id: "store-long-khmer",
  name: "ហាងកាហ្វេ មេគង្គ រ៉ូស្ទ័រ បឹងកេងកង ១",
  location: "បឹងកេងកង ១, ភ្នំពេញ",
  suspendedReason:
    "ហាងរបស់អ្នកត្រូវបានផ្អាកបណ្តោះអាសន្នដោយសារមានការរាយការណ៍អំពីការបង់ប្រាក់តាម KHQR ដែលមិនទាន់បានដោះស្រាយចំនួន ៤ ករណី និងការផ្ញើទំនិញយឺតយ៉ាវលើសកាលកំណត់។ សូមផ្ញើវិក្កយបត្រផ្ទេរប្រាក់ និងភស្តុតាងដឹកជញ្ជូនទៅក្រុមគាំទ្រ HangBong ដើម្បីត្រួតពិនិត្យ និងបើកដំណើរការហាងឡើងវិញ។",
  suspendedAt: "2026-12-16T09:45:00.000Z",
}

// 300-char Khmer reason (exact suspendStoreBodySchema.reason max) with stacked consonants + unbreakable ref URL
const WORST_KHMER_300_REASON =
  "ហាងត្រូវបានផ្អាកដោយសារការរាយការណ៍អំពីការបង់ប្រាក់ KHQR មិនទាន់ដោះស្រាយចំនួន ១២ ករណី និងការផ្ញើទំនិញយឺតយ៉ាវ។ សូមផ្ញើវិក្កយបត្រតាម https://example.test/cases/khqr-dispute-9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f\n<script>alert(1)</script> ដើម្បីត្រួតពិនិត្យ និងបើកដំណើរការហាងឡើងវិញភ្លាមៗ។".slice(
    0,
    300
  )

// 80-char store name (exact createStoreBodySchema.name max), unbreakable compound token
const WORST_STORE_1_SUSPENDED: WorkbenchStore = {
  id: "worst-store-1",
  slug: "phnompenh-international-specialty-coffee-flagship",
  name: "PhnomPenhInternationalSpecialtyCoffeeRoasteryAndWholesaleFlagshipStoreBKK1Branch",
  location:
    "No. 428A, Street 310, Sangkat Boeung Keng Kang Ti Muoy, Khan Boeung Keng Kang, Phnom Penh 120102 — ភ្នំពេញ កម្ពុជា ១២០១០២",
  logoUrl: "https://example.test/broken-store-logo-404.png",
  memberCount: 1,
  status: "suspended",
  suspendedReason: WORST_KHMER_300_REASON,
  suspendedAt: "2025-12-31T23:30:00-08:00",
  todayOrders: 0,
  todayRevenueLabel: "$0.00",
  awaitingVerification: 0,
}

const WORST_STORE_2_KHMER_ACTIVE: WorkbenchStore = {
  id: "worst-store-2",
  slug: "khmer-fashion-cosmetics-bkk1",
  name: "ហាងលក់សម្លៀកបំពាក់ និងគ្រឿងសម្អាងអន្តរជាតិ សាខាបឹងកេងកង ១ ភ្នំពេញ (ផ្ទះលេខ ៨៨)",
  location: "",
  logoUrl: getStoreLogoUrl("khmer-fashion-cosmetics"),
  memberCount: 1284,
  status: "active",
  suspendedReason: null,
  suspendedAt: null,
  todayOrders: 1284,
  todayRevenueLabel: "$12,345,678.90",
  awaitingVerification: 142,
}

const WORST_STORE_3_TINY_SUSPENDED: WorkbenchStore = {
  id: "worst-store-3",
  slug: "j",
  name: "J",
  location: "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
  logoUrl: undefined,
  memberCount: 0,
  status: "suspended",
  suspendedReason: "   ",
  suspendedAt: null,
  todayOrders: 0,
  todayRevenueLabel: "$0.00",
  awaitingVerification: 0,
}

const WORST_STORE_4_MIXED_ACTIVE: WorkbenchStore = {
  id: "worst-store-4",
  slug: "fox-aleksandra",
  name: `${String.fromCodePoint(0x1f98a)} Aleksandra Wiśniewska-Kowalczyk — Đặng Thị Ngọc Hân`,
  location: "نور الهدى عبد الرحمن · Benachrichtigungseinstellungen",
  logoUrl: getStoreLogoUrl("fox-aleksandra"),
  memberCount: 1,
  status: "active",
  suspendedReason: null,
  suspendedAt: null,
  todayOrders: 1,
  todayRevenueLabel: "$4.50",
  awaitingVerification: 1,
}

const MANY_STORES: WorkbenchStore[] = [
  WORST_STORE_1_SUSPENDED,
  WORST_STORE_2_KHMER_ACTIVE,
  WORST_STORE_3_TINY_SUSPENDED,
  WORST_STORE_4_MIXED_ACTIVE,
  ...Array.from({ length: 21 }, (_, idx) => ({
    id: `branch-${idx + 5}`,
    slug: `hangbong-branch-${idx + 5}`,
    name:
      idx % 4 === 0
        ? `Mekong Roasters Branch ${idx + 5} — Phnom Penh Distribution`
        : `HangBong Store #${idx + 5}`,
    location: idx % 3 === 0 ? "Toul Kork, Phnom Penh" : "Siem Reap",
    logoUrl: getStoreLogoUrl(`hangbong-branch-${idx + 5}`),
    memberCount: (idx + 1) * 3,
    status: (idx % 5 === 0 ? "suspended" : "active") as StoreStatus,
    suspendedReason:
      idx % 5 === 0
        ? "Pending merchant KYC document re-verification."
        : null,
    suspendedAt: idx % 5 === 0 ? "2026-12-14T04:00:00.000Z" : null,
    todayOrders: idx % 5 === 0 ? 0 : idx + 2,
    todayRevenueLabel: idx % 5 === 0 ? "$0.00" : `$${(idx + 2) * 12}.50`,
    awaitingVerification: idx % 3,
  })),
]

export const WORKBENCH_GROUPS: ReadonlyArray<{
  id: string
  heading: "Store status" | "Suspension reason"
  states: ReadonlyArray<SuspendedStoreStateId>
}> = [
  {
    id: "states-store-status",
    heading: "Store status",
    states: [
      "single-suspended",
      "multi-suspended-selected",
      "switch-back-active",
    ],
  },
  {
    id: "states-reason",
    heading: "Suspension reason",
    states: ["suspended-blank-reason", "suspended-long-khmer"],
  },
]

export const WORKBENCH_SCENARIOS: Record<
  SuspendedStoreStateId,
  WorkbenchScenario
> = {
  "single-suspended": {
    id: "single-suspended",
    group: "Store status",
    label: "Single store suspended",
    locale: "en",
    initialStoreId: STORE_BKK1_SUSPENDED.id,
    stores: [STORE_BKK1_SUSPENDED],
  },
  "multi-suspended-selected": {
    id: "multi-suspended-selected",
    group: "Store status",
    label: "Multi-store (suspended)",
    locale: "en",
    initialStoreId: STORE_BKK1_SUSPENDED.id,
    stores: [
      STORE_BKK1_SUSPENDED,
      STORE_TOUL_KORK_ACTIVE,
      STORE_SIEM_REAP_ACTIVE,
    ],
  },
  "switch-back-active": {
    id: "switch-back-active",
    group: "Store status",
    label: "Switched back to active",
    locale: "en",
    initialStoreId: STORE_TOUL_KORK_ACTIVE.id,
    stores: [
      STORE_BKK1_SUSPENDED,
      STORE_TOUL_KORK_ACTIVE,
      STORE_SIEM_REAP_ACTIVE,
    ],
  },
  "suspended-blank-reason": {
    id: "suspended-blank-reason",
    group: "Suspension reason",
    label: "Blank reason",
    locale: "en",
    initialStoreId: STORE_BLANK_REASON.id,
    stores: [STORE_BLANK_REASON, STORE_TOUL_KORK_ACTIVE],
  },
  "suspended-long-khmer": {
    id: "suspended-long-khmer",
    group: "Suspension reason",
    label: "Long Khmer reason",
    locale: "km",
    initialStoreId: STORE_LONG_KHMER.id,
    stores: [STORE_LONG_KHMER, STORE_TOUL_KORK_ACTIVE],
  },
}

export const BREAK_DATASETS: ReadonlyArray<{
  id: BreakDatasetId
  label: string
}> = [
  { id: "demo", label: "Demo data" },
  { id: "worst", label: "Worst case" },
  { id: "empty", label: "Empty" },
  { id: "one", label: "One" },
  { id: "many", label: "25 stores" },
]

export function getEffectiveScenario(
  stateId: SuspendedStoreStateId,
  dataset: BreakDatasetId
): WorkbenchScenario {
  const base = WORKBENCH_SCENARIOS[stateId]
  if (dataset === "demo") return base
  if (dataset === "empty") {
    return {
      ...base,
      initialStoreId: "",
      stores: [],
    }
  }
  if (dataset === "one") {
    return {
      ...base,
      locale: stateId === "suspended-long-khmer" ? "km" : "en",
      initialStoreId: WORST_STORE_1_SUSPENDED.id,
      stores: [WORST_STORE_1_SUSPENDED],
    }
  }
  if (dataset === "many") {
    return {
      ...base,
      locale: stateId === "suspended-long-khmer" ? "km" : "en",
      initialStoreId:
        stateId === "switch-back-active"
          ? WORST_STORE_2_KHMER_ACTIVE.id
          : WORST_STORE_1_SUSPENDED.id,
      stores: MANY_STORES,
    }
  }
  // dataset === "worst"
  const worstStores = [
    WORST_STORE_1_SUSPENDED,
    WORST_STORE_2_KHMER_ACTIVE,
    WORST_STORE_3_TINY_SUSPENDED,
    WORST_STORE_4_MIXED_ACTIVE,
  ]
  return {
    ...base,
    locale: stateId === "suspended-long-khmer" ? "km" : base.locale,
    initialStoreId:
      stateId === "switch-back-active"
        ? WORST_STORE_2_KHMER_ACTIVE.id
        : stateId === "suspended-blank-reason"
          ? WORST_STORE_3_TINY_SUSPENDED.id
          : WORST_STORE_1_SUSPENDED.id,
    stores: stateId === "single-suspended" ? [WORST_STORE_1_SUSPENDED] : worstStores,
  }
}

export const ALL_STATE_IDS: readonly SuspendedStoreStateId[] =
  WORKBENCH_GROUPS.flatMap((group) => group.states)

export function parseWorkbenchState(
  raw: string | null
): SuspendedStoreStateId {
  if (raw && raw in WORKBENCH_SCENARIOS) {
    return raw as SuspendedStoreStateId
  }
  return "single-suspended"
}

export function parseBreakDataset(raw: string | null): BreakDatasetId {
  if (
    raw === "demo" ||
    raw === "worst" ||
    raw === "empty" ||
    raw === "one" ||
    raw === "many"
  ) {
    return raw
  }
  return "demo"
}
