import type { Locale } from "@/lib/hangbong-types"

export type SettingsSectionId =
  | "profile"
  | "appearance"
  | "notifications"
  | "store"
  | "team"
  | "billing"
  | "channels"
  | "payments"
  | "delivery"
  | "printing"
  | "quick-replies"
  | "webhooks"

export type SettingsNavGroup = "preferences" | "store" | "features"

export interface SettingsAccess {
  store: boolean
  channels: boolean
  delivery: boolean
  team?: boolean
  billing?: boolean
  quickReplies?: boolean
  webhooks?: boolean
}

export interface SettingsNavItem {
  id: SettingsSectionId
  href: `/settings/${SettingsSectionId}`
  group: SettingsNavGroup
  labelEn: string
  labelKm: string
  keywords: string
}

export const SETTINGS_NAV_ITEMS: readonly SettingsNavItem[] = [
  {
    id: "store",
    href: "/settings/store",
    group: "preferences",
    labelEn: "General",
    labelKm: "ហាង",
    keywords: "store name slug url location currency support delete",
  },
  {
    id: "profile",
    href: "/settings/profile",
    group: "preferences",
    labelEn: "Profile",
    labelKm: "គណនី",
    keywords: "account avatar name email password security",
  },
  {
    id: "appearance",
    href: "/settings/appearance",
    group: "preferences",
    labelEn: "Appearance",
    labelKm: "រូបរាង",
    keywords: "theme dark light preset blue carbon monochrome glass language khmer english currency usd khr",
  },
  {
    id: "notifications",
    href: "/settings/notifications",
    group: "preferences",
    labelEn: "Notifications",
    labelKm: "ការជូនដំណឹង",
    keywords: "alerts telegram order notifications bell",
  },
  {
    id: "team",
    href: "/settings/team",
    group: "store",
    labelEn: "Team & roles",
    labelKm: "ក្រុមការងារ",
    keywords: "staff members invites rbac permissions shifts activity",
  },
  {
    id: "billing",
    href: "/settings/billing",
    group: "store",
    labelEn: "Plans & billing",
    labelKm: "គម្រោង និងវិក្កយបត្រ",
    keywords: "subscription plan quota usage invoices khqr proof",
  },
  {
    id: "channels",
    href: "/settings/channels",
    group: "store",
    labelEn: "Connect Apps",
    labelKm: "ភ្ជាប់កម្មវិធី",
    keywords: "connect apps channels telegram bot messenger facebook webhook auto reply",
  },
  {
    id: "payments",
    href: "/settings/payments",
    group: "store",
    labelEn: "Payments",
    labelKm: "ការទូទាត់",
    keywords: "khqr bakong qr accounts bank transfer checkout",
  },
  {
    id: "delivery",
    href: "/settings/delivery",
    group: "store",
    labelEn: "Delivery",
    labelKm: "ការដឹកជញ្ជូន",
    keywords: "shipping carrier zones fees free shipping",
  },
  {
    id: "printing",
    href: "/settings/printing",
    group: "store",
    labelEn: "Printing & labels",
    labelKm: "ការបោះពុម្ព និងស្លាក",
    keywords:
      "print invoice receipt parcel sticker thermal 80mm 58mm 100x150 a4 khmer auto print",
  },
  {
    id: "quick-replies",
    href: "/settings/quick-replies",
    group: "features",
    labelEn: "Quick replies",
    labelKm: "ចម្លើយរហ័ស",
    keywords: "inbox slash templates canned responses shortcuts",
  },
  {
    id: "webhooks",
    href: "/settings/webhooks",
    group: "features",
    labelEn: "Automation & webhooks",
    labelKm: "ស្វ័យប្រវត្តិកម្ម និង Webhooks",
    keywords: "webhook automation reminder auto print live comment security alert telegram mini app",
  },
] as const

export function canAccessSettingsSection(
  id: SettingsSectionId,
  access: SettingsAccess
): boolean {
  switch (id) {
    case "profile":
    case "appearance":
    case "notifications":
      return true
    case "store":
    case "payments":
      return access.store
    case "team":
      return Boolean(access.team)
    case "billing":
      return Boolean(access.billing)
    case "channels":
      return access.channels
    case "delivery":
      return access.delivery
    case "printing":
      return access.delivery || access.store
    case "quick-replies":
      return Boolean(access.quickReplies)
    case "webhooks":
      return Boolean(access.webhooks)
  }
}

export function getVisibleSettingsNavItems(
  access: SettingsAccess
): SettingsNavItem[] {
  return SETTINGS_NAV_ITEMS.filter((item) =>
    canAccessSettingsSection(item.id, access)
  )
}

export function resolveSettingsSectionByPathname(
  pathname: string
): SettingsSectionId | null {
  for (const item of SETTINGS_NAV_ITEMS) {
    const legacyHref = `/dashboard${item.href}`
    if (
      pathname === item.href ||
      pathname.startsWith(`${item.href}/`) ||
      pathname === legacyHref ||
      pathname.startsWith(`${legacyHref}/`)
    ) {
      return item.id
    }
  }
  return null
}

export function resolveSettingsSectionLabel(
  id: SettingsSectionId,
  locale: Locale
): string {
  const item = SETTINGS_NAV_ITEMS.find((entry) => entry.id === id)
  if (!item) return locale === "km" ? "ការកំណត់" : "Settings"
  return locale === "km" ? item.labelKm : item.labelEn
}

export function resolveSettingsSectionFromTab(
  requested: string | null,
  access: SettingsAccess
): SettingsSectionId {
  const normalized = requested?.trim().toLowerCase() ?? ""

  let candidate: SettingsSectionId | null = null
  if (normalized === "account" || normalized === "profile") {
    candidate = "profile"
  } else if (normalized === "appearance" || normalized === "preferences") {
    candidate = "appearance"
  } else if (normalized === "notifications" || normalized === "alerts") {
    candidate = "notifications"
  } else if (normalized === "general" || normalized === "store") {
    candidate = "store"
  } else if (normalized === "team" || normalized === "roles") {
    candidate = "team"
  } else if (normalized === "billing" || normalized === "plans") {
    candidate = "billing"
  } else if (
    normalized === "telegram" ||
    normalized === "channels" ||
    normalized === "ai"
  ) {
    candidate = "channels"
  } else if (normalized === "payments") {
    candidate = "payments"
  } else if (normalized === "delivery") {
    candidate = "delivery"
  } else if (
    normalized === "printing" ||
    normalized === "print" ||
    normalized === "labels"
  ) {
    candidate = "printing"
  } else if (normalized === "quick-replies" || normalized === "quick_replies") {
    candidate = "quick-replies"
  }

  if (candidate && canAccessSettingsSection(candidate, access)) {
    return candidate
  }

  return "profile"
}

export function buildSettingsRedirectHref(
  searchParams: {
    get(name: string): string | null
    entries(): IterableIterator<[string, string]>
  },
  access: SettingsAccess
): string {
  const section = resolveSettingsSectionFromTab(
    searchParams.get("tab"),
    access
  )
  const nextParams = new URLSearchParams()
  for (const [key, value] of searchParams.entries()) {
    if (key === "tab") continue
    nextParams.append(key, value)
  }
  const query = nextParams.toString()
  return query ? `/settings/${section}?${query}` : `/settings/${section}`
}
