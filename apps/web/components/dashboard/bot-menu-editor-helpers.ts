import {
  botMenuItemSchema,
  isDeprecatedBotMenuAction,
  isValidBotButtonUrl,
  type BotMenuAction,
  type BotMenuItem,
  type BotMenuSpan,
} from "@hangbong/contracts"

export type BotMenuActionGroupId = "storefront" | "custom" | "account"

export interface BotMenuActionMeta {
  value: BotMenuAction
  group: BotMenuActionGroupId
  label: string
  labelKm: string
  shortLabel: string
  description: string
  descriptionKm: string
}

export const BOT_MENU_ACTION_GROUPS: ReadonlyArray<{
  id: BotMenuActionGroupId
  label: string
  labelKm: string
  actions: readonly BotMenuAction[]
}> = [
  {
    id: "storefront",
    label: "Storefront",
    labelKm: "ហាង",
    actions: ["catalog", "miniapp", "orders", "support"],
  },
  {
    id: "custom",
    label: "Custom",
    labelKm: "ផ្ទាល់ខ្លួន",
    actions: ["reply", "url"],
  },
  {
    id: "account",
    label: "Account",
    labelKm: "គណនី",
    actions: ["profile", "language"],
  },
]

export const BOT_MENU_ACTION_META: Record<BotMenuAction, BotMenuActionMeta> = {
  catalog: {
    value: "catalog",
    group: "storefront",
    label: "Browse products",
    labelKm: "មើលទំនិញ",
    shortLabel: "Products",
    description: "Opens your interactive catalog in chat",
    descriptionKm: "បើកបញ្ជីទំនិញក្នុងឆាត",
  },
  miniapp: {
    value: "miniapp",
    group: "storefront",
    label: "Open Mini App",
    labelKm: "បើក Mini App",
    shortLabel: "Mini App",
    description: "Launches your full storefront inside Telegram",
    descriptionKm: "បើកហាងពេញលេញនៅក្នុង Telegram",
  },
  orders: {
    value: "orders",
    group: "storefront",
    label: "Order history",
    labelKm: "ប្រវត្តិបញ្ជាទិញ",
    shortLabel: "Orders",
    description: "Shows the shopper's recent orders and status",
    descriptionKm: "បង្ហាញការបញ្ជាទិញថ្មីៗ និងស្ថានភាព",
  },
  support: {
    value: "support",
    group: "storefront",
    label: "Support chat",
    labelKm: "ជំនួយ",
    shortLabel: "Support",
    description: "Sends your support reply and connects to staff",
    descriptionKm: "ផ្ញើសារជំនួយ និងភ្ជាប់ទៅបុគ្គលិក",
  },
  reply: {
    value: "reply",
    group: "custom",
    label: "Send custom reply",
    labelKm: "ផ្ញើសារឆ្លើយតបផ្ទាល់ខ្លួន",
    shortLabel: "Auto-reply",
    description: "Replies with a custom message when tapped",
    descriptionKm: "ឆ្លើយតបដោយសារផ្ទាល់ខ្លួនពេលចុច",
  },
  url: {
    value: "url",
    group: "custom",
    label: "Open external URL",
    labelKm: "បើកតំណខាងក្រៅ",
    shortLabel: "Link",
    description: "Opens a website, map, or social page",
    descriptionKm: "បើកគេហទំព័រ ផែនទី ឬទំព័រខាងក្រៅ",
  },
  profile: {
    value: "profile",
    group: "account",
    label: "Profile",
    labelKm: "គណនី",
    shortLabel: "Profile",
    description: "Shows customer details and saved info",
    descriptionKm: "បង្ហាញព័ត៌មានអតិថិជន",
  },
  language: {
    value: "language",
    group: "account",
    label: "Language",
    labelKm: "ភាសា",
    shortLabel: "Language",
    description: "Lets the shopper switch English or Khmer",
    descriptionKm: "អនុញ្ញាតឱ្យប្តូរភាសាអង់គ្លេស ឬខ្មែរ",
  },
  wallet: {
    value: "wallet",
    group: "account",
    label: "Add funds",
    labelKm: "បញ្ចូលទឹកប្រាក់",
    shortLabel: "Wallet",
    description: "Opens wallet balance and KHQR top-up",
    descriptionKm: "បើកកាបូប និងបញ្ចូលប្រាក់តាម KHQR",
  },
  transactions: {
    value: "transactions",
    group: "account",
    label: "Transactions",
    labelKm: "ប្រតិបត្តិការ",
    shortLabel: "History",
    description: "Lists wallet deposits and purchases",
    descriptionKm: "បង្ហាញប្រវត្តិទឹកប្រាក់កាបូប",
  },
  keys: {
    value: "keys",
    group: "account",
    label: "My keys",
    labelKm: "កូដរបស់ខ្ញុំ",
    shortLabel: "Keys",
    description: "Shows delivered digital keys and vouchers",
    descriptionKm: "បង្ហាញកូដឌីជីថលដែលបានទិញ",
  },
}

export interface MenuItemIssues {
  labelError?: string
  replyError?: string
  urlError?: string
  warnings: string[]
}

export function containsKhmer(value: string): boolean {
  return /[\u1780-\u17FF]/.test(value)
}

export function getEffectiveSpan(item: Pick<BotMenuItem, "span">, index: number): BotMenuSpan {
  return item.span ?? (index === 0 ? "full" : "half")
}

export function isMenuItemValid(item: BotMenuItem): boolean {
  return botMenuItemSchema.safeParse(item).success
}

export function sanitizeMenuItemForAction(
  item: BotMenuItem,
  nextAction: BotMenuAction
): BotMenuItem {
  const base: BotMenuItem = {
    label: item.label,
    action: nextAction,
    ...(item.customEmojiId ? { customEmojiId: item.customEmojiId } : {}),
    ...(item.span ? { span: item.span } : {}),
  }
  if (nextAction === "reply") {
    return { ...base, replyText: item.replyText ?? "" }
  }
  if (nextAction === "url") {
    return { ...base, url: item.url ?? "" }
  }
  return base
}

export function getMenuItemIssues(
  item: BotMenuItem,
  index: number,
  allItems: readonly BotMenuItem[],
  context: {
    isKm?: boolean
  } = {}
): MenuItemIssues {
  const isKm = Boolean(context.isKm)
  const label = item.label.trim()
  const labelError =
    label.length === 0
      ? isKm
        ? "សូមបញ្ចូលអក្សរប៊ូតុង"
        : "Enter a button label"
      : undefined

  const replyError =
    item.action === "reply" && !(item.replyText?.trim().length ?? 0)
      ? isKm
        ? "សូមបញ្ចូលសារឆ្លើយតប"
        : "Enter a reply message"
      : undefined

  const rawUrl = item.url?.trim() ?? ""
  const urlError =
    item.action === "url" && (!rawUrl || !isValidBotButtonUrl(rawUrl))
      ? isKm
        ? "បញ្ចូលតំណ http:// ឬ https:// ដែលត្រឹមត្រូវ"
        : "Enter a valid http:// or https:// URL"
      : undefined

  const warnings: string[] = []
  if (label.length > 0) {
    const normalized = label.toLowerCase()
    const hasDuplicate = allItems.some(
      (other, otherIdx) =>
        otherIdx !== index && other.label.trim().toLowerCase() === normalized
    )
    if (hasDuplicate) {
      warnings.push(
        isKm
          ? "អក្សរប៊ូតុងដូចគ្នាអាចធ្វើឱ្យការចុចក្នុងក្តារចុចខាងក្រោមភាន់ច្រឡំ"
          : "Duplicate label conflicts with another button in the reply keyboard"
      )
    }
  }

  if (isDeprecatedBotMenuAction(item.action)) {
    warnings.push(
      isKm
        ? "សកម្មភាពនេះត្រូវបានដកចេញពីឆាតបូត Telegram ហើយ"
        : "This legacy action has been removed from Telegram bot menus"
    )
  }

  return {
    ...(labelError ? { labelError } : {}),
    ...(replyError ? { replyError } : {}),
    ...(urlError ? { urlError } : {}),
    warnings,
  }
}

export function hasMenuItemIssues(issues: MenuItemIssues): boolean {
  return Boolean(
    issues.labelError ||
      issues.replyError ||
      issues.urlError ||
      issues.warnings.length > 0
  )
}
