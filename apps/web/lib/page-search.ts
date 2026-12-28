import { AUTO_REPLIES_HREF } from "@/lib/auto-replies"
import {
  hasStorePermission,
  NAV_LABELS,
  type Locale,
  type ProductRecord,
  type StoreRole,
} from "@/lib/hangbong-types"
import { hasPlatformPermission, type PlatformRole } from "@/lib/admin-types"
import {
  getVisibleSettingsNavItems,
  type SettingsAccess,
} from "@/lib/settings-navigation"

export type PageSearchGroupId =
  | "pages"
  | "settings"
  | "actions"
  | "products"
  | "admin"

export type PageSearchIconId =
  | "inbox"
  | "live"
  | "overview"
  | "orders"
  | "customers"
  | "products"
  | "categories"
  | "posts"
  | "builder"
  | "broadcasts"
  | "finance"
  | "team"
  | "billing"
  | "settings"
  | "profile"
  | "appearance"
  | "notifications"
  | "store"
  | "channels"
  | "payments"
  | "delivery"
  | "printing"
  | "labels"
  | "quick-replies"
  | "auto-replies"
  | "developer"
  | "plus"
  | "external"
  | "admin"
  | "approvals"
  | "kyc"
  | "audit"
  | "stores"
  | "system"
  | "country-access"

export interface PageSearchEntry {
  id: string
  group: PageSearchGroupId
  title: string
  titleEn: string
  titleKm: string
  href: string
  external?: boolean
  icon: PageSearchIconId
  badge?: number
  badgeTone?: "blue" | "amber"
  keywords: readonly string[]
  subtitle?: string
}

export interface PageSearchGroup {
  id: PageSearchGroupId
  heading: string
  items: PageSearchEntry[]
}

const MAX_MATCHING_PRODUCT_RESULTS = 8

function computeSettingsAccess(role: StoreRole): SettingsAccess {
  const canManageStore = hasStorePermission(role, "settings:payment")
  return {
    store: canManageStore,
    channels:
      hasStorePermission(role, "settings:channels") ||
      hasStorePermission(role, "settings:bot"),
    delivery: hasStorePermission(role, "settings:delivery"),
    billing: hasStorePermission(role, "settings:billing") || canManageStore,
    developer: hasStorePermission(role, "webhooks:manage"),
  }
}

export function buildMerchantPageSearchGroups(input: {
  role: StoreRole
  locale: Locale
  storeSlug?: string | null
  inboxUnreadCount?: number
  awaitingVerificationCount?: number
  canOpenAdmin?: boolean
}): PageSearchGroup[] {
  const {
    role,
    locale,
    storeSlug,
    inboxUnreadCount = 0,
    awaitingVerificationCount = 0,
    canOpenAdmin = false,
  } = input
  const labelsEn = NAV_LABELS.en
  const labelsKm = NAV_LABELS.km
  const pickTitle = (en: string, km: string) => (locale === "km" ? km : en)

  const pages: PageSearchEntry[] = []
  const addPage = (
    allowed: boolean,
    entry: Omit<PageSearchEntry, "group" | "title">
  ) => {
    if (!allowed) return
    pages.push({
      ...entry,
      group: "pages",
      title: pickTitle(entry.titleEn, entry.titleKm),
    })
  }

  addPage(hasStorePermission(role, "inbox:view"), {
    id: "page-inbox",
    titleEn: labelsEn.inbox,
    titleKm: labelsKm.inbox,
    href: "/dashboard/inbox",
    icon: "inbox",
    badge: inboxUnreadCount,
    badgeTone: "blue",
    keywords: ["inbox", "chat", "dm", "telegram", "messenger", "messages", "khqr"],
  })
  addPage(
    hasStorePermission(role, "orders:view") ||
      hasStorePermission(role, "catalog:edit"),
    {
      id: "page-live",
      titleEn: labelsEn.live,
      titleKm: labelsKm.live,
      href: "/dashboard/live",
      icon: "live",
      keywords: [
        "live",
        "live selling",
        "comments",
        "facebook live",
        "instagram live",
        "stock hold",
      ],
    }
  )
  addPage(true, {
    id: "page-notifications",
    titleEn: "Notifications",
    titleKm: "ការជូនដំណឹង",
    href: "/dashboard/notifications",
    icon: "notifications",
    keywords: ["notifications", "alerts", "activity", "unread"],
  })
  addPage(hasStorePermission(role, "analytics:view"), {
    id: "page-overview",
    titleEn: labelsEn.overview,
    titleKm: labelsKm.overview,
    href: "/dashboard?view=overview",
    icon: "overview",
    keywords: ["overview", "home", "dashboard", "summary", "kpi", "revenue"],
  })
  addPage(hasStorePermission(role, "orders:view"), {
    id: "page-orders",
    titleEn: labelsEn.orders,
    titleKm: labelsKm.orders,
    href: "/dashboard/orders",
    icon: "orders",
    badge: hasStorePermission(role, "orders:verify_payment")
      ? awaitingVerificationCount
      : 0,
    badgeTone: "amber",
    keywords: ["orders", "sales", "slips", "receipts", "fulfillment", "pending"],
  })
  addPage(hasStorePermission(role, "customers:view"), {
    id: "page-customers",
    titleEn: labelsEn.customers,
    titleKm: labelsKm.customers,
    href: "/dashboard/customers",
    icon: "customers",
    keywords: ["customers", "crm", "contacts", "telegram", "users", "phone"],
  })
  addPage(hasStorePermission(role, "customers:view"), {
    id: "page-customer-labels",
    titleEn: "Customer labels",
    titleKm: "ស្លាកអតិថិជន",
    href: "/dashboard/customers/labels",
    icon: "labels",
    keywords: ["labels", "tags", "segments", "vip", "wholesale", "audience"],
  })
  addPage(hasStorePermission(role, "inbox:view"), {
    id: "page-quick-replies",
    titleEn: labelsEn.quickReplies,
    titleKm: labelsKm.quickReplies,
    href: "/dashboard/quick-replies",
    icon: "quick-replies",
    keywords: ["quick replies", "slash", "templates", "canned", "shortcuts"],
  })
  addPage(hasStorePermission(role, "catalog:view"), {
    id: "page-products",
    titleEn: labelsEn.products,
    titleKm: labelsKm.products,
    href: "/dashboard/products",
    icon: "products",
    keywords: ["products", "catalog", "inventory", "stock", "sku", "variants"],
  })
  addPage(hasStorePermission(role, "catalog:view"), {
    id: "page-categories",
    titleEn: labelsEn.categories,
    titleKm: labelsKm.categories,
    href: "/dashboard/categories",
    icon: "categories",
    keywords: ["categories", "collections", "menu", "groups"],
  })
  addPage(hasStorePermission(role, "catalog:edit"), {
    id: "page-posts",
    titleEn: labelsEn.posts,
    titleKm: labelsKm.posts,
    href: "/dashboard/posts",
    icon: "posts",
    keywords: [
      "drafts",
      "write a post",
      "calendar",
      "schedule",
      "posts",
      "content",
      "captions",
      "facebook",
      "telegram channel",
    ],
  })
  addPage(hasStorePermission(role, "builder:edit"), {
    id: "page-builder",
    titleEn: labelsEn.builder,
    titleKm: labelsKm.builder,
    href: "/dashboard/builder",
    icon: "builder",
    keywords: ["builder", "bot", "welcome", "mini app", "flow", "chat shop"],
  })
  addPage(
    hasStorePermission(role, "builder:edit") ||
      hasStorePermission(role, "settings:bot"),
    {
      id: "page-auto-replies",
      titleEn: labelsEn.autoReplies,
      titleKm: labelsKm.autoReplies,
      href: AUTO_REPLIES_HREF,
      icon: "auto-replies",
      keywords: [
        "auto reply",
        "automation",
        "keyword",
        "comments",
        "facebook",
        "instagram",
        "ai assistant",
        "unpaid reminder",
        "google review",
      ],
    }
  )
  addPage(hasStorePermission(role, "broadcasts:view"), {
    id: "page-broadcasts",
    titleEn: labelsEn.broadcasts,
    titleKm: labelsKm.broadcasts,
    href: "/dashboard/broadcasts",
    icon: "broadcasts",
    keywords: ["broadcast", "campaign", "telegram", "promo", "mass message", "labels"],
  })
  addPage(hasStorePermission(role, "finance:view"), {
    id: "page-finance",
    titleEn: labelsEn.finance,
    titleKm: labelsKm.finance,
    href: "/dashboard?tab=finance",
    icon: "finance",
    keywords: ["finance", "settlements", "payouts", "reconciliation", "export"],
  })
  addPage(true, {
    id: "page-stores",
    titleEn: labelsEn.stores,
    titleKm: labelsKm.stores,
    href: "/dashboard/stores",
    icon: "stores",
    keywords: [
      "stores",
      "shops",
      "branches",
      "create store",
      "switch store",
      "workspaces",
    ],
  })
  addPage(hasStorePermission(role, "team:view"), {
    id: "page-team",
    titleEn: labelsEn.team,
    titleKm: labelsKm.team,
    href: "/dashboard/team",
    icon: "team",
    keywords: ["team", "staff", "roles", "invites", "permissions"],
  })

  const settingsAccess = computeSettingsAccess(role)
  const settings: PageSearchEntry[] = getVisibleSettingsNavItems(
    settingsAccess
  ).map((item) => ({
    id: `settings-${item.id}`,
    group: "settings",
    title: pickTitle(item.labelEn, item.labelKm),
    titleEn: item.labelEn,
    titleKm: item.labelKm,
    href: item.href,
    icon: item.id,
    keywords: ["settings", item.id, ...item.keywords.split(/\s+/)],
    subtitle: locale === "km" ? "ការកំណត់" : "Settings",
  }))

  const actions: PageSearchEntry[] = []
  if (hasStorePermission(role, "catalog:edit")) {
    actions.push({
      id: "action-new-product",
      group: "actions",
      title: pickTitle("New product", "បង្កើតទំនិញថ្មី"),
      titleEn: "New product",
      titleKm: "បង្កើតទំនិញថ្មី",
      href: "/dashboard/products/new",
      icon: "plus",
      keywords: ["new product", "create product", "add product", "sku", "catalog"],
    })
  }
  if (hasStorePermission(role, "team:invite_below_manager")) {
    actions.push({
      id: "action-invite-staff",
      group: "actions",
      title: pickTitle("Invite staff", "អញ្ជើញបុគ្គលិក"),
      titleEn: "Invite staff",
      titleKm: "អញ្ជើញបុគ្គលិក",
      href: "/dashboard/team?invite=1",
      icon: "team",
      keywords: ["invite staff", "add member", "team", "cashier", "manager"],
    })
  }
  const cleanSlug = storeSlug?.trim()
  if (cleanSlug) {
    actions.push({
      id: "action-open-storefront",
      group: "actions",
      title: pickTitle("Open storefront", "បើកហាងអនឡាញ"),
      titleEn: "Open storefront",
      titleKm: "បើកហាងអនឡាញ",
      href: `/s/${cleanSlug}`,
      external: true,
      icon: "external",
      keywords: ["storefront", "mini app", "shop", "preview", cleanSlug],
    })
  }
  if (canOpenAdmin) {
    actions.push({
      id: "action-open-admin",
      group: "actions",
      title: pickTitle("Platform admin", "ផ្ទាំងគ្រប់គ្រងប្រព័ន្ធ"),
      titleEn: "Platform admin",
      titleKm: "ផ្ទាំងគ្រប់គ្រងប្រព័ន្ធ",
      href: "/admin",
      icon: "admin",
      keywords: ["admin", "platform", "kyc", "stores", "audit"],
    })
  }

  const groups: PageSearchGroup[] = []
  if (pages.length > 0) {
    groups.push({
      id: "pages",
      heading: pickTitle("Pages", "ទំព័រទាំងអស់"),
      items: pages,
    })
  }
  if (actions.length > 0) {
    groups.push({
      id: "actions",
      heading: pickTitle("Shortcuts", "ផ្លូវកាត់"),
      items: actions,
    })
  }
  if (settings.length > 0) {
    groups.push({
      id: "settings",
      heading: pickTitle("Settings", "ការកំណត់"),
      items: settings,
    })
  }

  return groups
}

export function buildMerchantProductSearchItems(
  products: readonly ProductRecord[],
  search: string,
  locale: Locale,
  limit = MAX_MATCHING_PRODUCT_RESULTS
): PageSearchEntry[] {
  const query = search.trim().toLowerCase()
  if (!query) return []

  const matches: PageSearchEntry[] = []
  for (const product of products) {
    const skus = product.variants.map((v) => v.sku).filter(Boolean)
    const variantTitles = product.variants.map((v) => v.title).filter(Boolean)
    const haystack = [
      product.name,
      product.nameKm,
      ...skus,
      ...variantTitles,
    ]
      .join(" ")
      .toLowerCase()
    if (!haystack.includes(query)) continue

    const title =
      locale === "km" && product.nameKm.trim() ? product.nameKm : product.name
    matches.push({
      id: `product-${product.id}`,
      group: "products",
      title,
      titleEn: product.name,
      titleKm: product.nameKm || product.name,
      href: `/dashboard/products/${encodeURIComponent(product.id)}`,
      icon: "products",
      keywords: [product.name, product.nameKm, ...skus, ...variantTitles],
      subtitle: skus[0] || undefined,
    })
    if (matches.length >= limit) break
  }

  return matches
}

export function buildAdminPageSearchGroups(input: {
  adminRole: PlatformRole
  pendingApprovalsCount?: number
  pendingKycCount?: number
  pendingBillingCount?: number
  deadLetterCount?: number
}): PageSearchGroup[] {
  const {
    adminRole,
    pendingApprovalsCount = 0,
    pendingKycCount = 0,
    pendingBillingCount = 0,
    deadLetterCount = 0,
  } = input

  const adminPages: PageSearchEntry[] = []
  const addAdmin = (
    allowed: boolean,
    entry: Omit<PageSearchEntry, "group" | "title" | "titleKm">
  ) => {
    if (!allowed) return
    adminPages.push({
      ...entry,
      group: "admin",
      title: entry.titleEn,
      titleKm: entry.titleEn,
    })
  }

  addAdmin(hasPlatformPermission(adminRole, "stores:read"), {
    id: "admin-overview",
    titleEn: "Overview",
    href: "/admin",
    icon: "admin",
    keywords: ["admin", "overview", "platform", "metrics", "ops"],
  })
  addAdmin(hasPlatformPermission(adminRole, "stores:read"), {
    id: "admin-stores",
    titleEn: "Stores",
    href: "/admin/stores",
    icon: "stores",
    keywords: ["stores", "merchants", "tenants", "directory"],
  })
  addAdmin(hasPlatformPermission(adminRole, "users:manage"), {
    id: "admin-approvals",
    titleEn: "Approvals",
    href: "/admin/approvals",
    icon: "approvals",
    badge: pendingApprovalsCount,
    badgeTone: "amber",
    keywords: ["approvals", "merchants", "registrations", "authorize", "pending"],
  })
  addAdmin(hasPlatformPermission(adminRole, "stores:read"), {
    id: "admin-kyc",
    titleEn: "KYC queue",
    href: "/admin/kyc",
    icon: "kyc",
    badge: pendingKycCount,
    badgeTone: "amber",
    keywords: ["kyc", "verification", "bakong", "queue", "compliance"],
  })
  addAdmin(hasPlatformPermission(adminRole, "billing:read"), {
    id: "admin-billing",
    titleEn: "Billing",
    href: "/admin/billing",
    icon: "billing",
    badge: pendingBillingCount,
    badgeTone: "amber",
    keywords: ["billing", "subscriptions", "plans", "invoices", "slips"],
  })
  addAdmin(hasPlatformPermission(adminRole, "stores:read"), {
    id: "admin-system",
    titleEn: "System & outbox",
    href: "/admin/system",
    icon: "system",
    badge: deadLetterCount,
    badgeTone: "amber",
    keywords: [
      "system",
      "health",
      "worker",
      "outbox",
      "dead letter",
      "queue",
      "redis",
      "requeue",
    ],
  })
  addAdmin(hasPlatformPermission(adminRole, "audit:read"), {
    id: "admin-country-access",
    titleEn: "Country access",
    href: "/admin/country-access",
    icon: "country-access",
    keywords: [
      "country",
      "geo",
      "region",
      "policy",
      "markets",
      "bypass",
      "token",
    ],
  })
  addAdmin(hasPlatformPermission(adminRole, "audit:read"), {
    id: "admin-audit",
    titleEn: "Audit logs",
    href: "/admin/audit-logs",
    icon: "audit",
    keywords: ["audit", "logs", "security", "events", "trail"],
  })

  const groups: PageSearchGroup[] = []
  if (adminPages.length > 0) {
    groups.push({
      id: "admin",
      heading: "Platform admin",
      items: adminPages,
    })
  }

  groups.push({
    id: "actions",
    heading: "Switch workspace",
    items: [
      {
        id: "admin-merchant-app",
        group: "actions",
        title: "Merchant app",
        titleEn: "Merchant app",
        titleKm: "Merchant app",
        href: "/dashboard",
        icon: "overview",
        keywords: ["merchant", "dashboard", "store", "app"],
      },
    ],
  })

  return groups
}

export function isPageEntryActive(
  pathname: string,
  entryHref: string
): boolean {
  const itemPath = entryHref.split(/[?#]/, 1)[0] ?? entryHref
  if (itemPath === "/dashboard" || itemPath === "/admin") {
    return pathname === itemPath
  }
  return pathname === itemPath || pathname.startsWith(`${itemPath}/`)
}
