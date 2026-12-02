export type SocialChannel = "messenger" | "instagram" | "telegram"
export type MetaChannel = "messenger" | "instagram"
export type ReplyFormat = "text" | "carousel" | "khqr"
export type JourneyStage = "discovery" | "checkout" | "support"

export interface ChannelAccount {
  id: SocialChannel
  label: string
  handle: string
  externalId: string
  connected: boolean
  webhookHealthy: boolean
  activeWindows24h: number
  autoResolvedRate: number
  supportsMiniApp: boolean
  commentToDmEnabled?: boolean
}

export interface CatalogPreviewItem {
  id: string
  name: string
  price: string
  subtitle: string
  stockLabel: string
}

export interface CommandRule {
  id: string
  command: string
  aliases: string[]
  channels: SocialChannel[]
  stage: JourneyStage
  replyType: ReplyFormat
  replyText: string
  quickReplies: string[]
  enabled: boolean
  weeklyHits: number
  description: string
}

export interface KhqrPreviewPayload {
  amount: string
  accountId: string
  merchantName: string
  reference: string
}

export interface SimulatedBotReply {
  matchedCommand: string | null
  replyType: ReplyFormat
  text: string
  products?: CatalogPreviewItem[]
  khqr?: KhqrPreviewPayload
  quickReplies: string[]
}

export interface InboxMessage {
  id: string
  sender: "customer" | "bot" | "merchant"
  text: string
  timestamp: string
  autoCommand?: string
  replyType?: ReplyFormat
  products?: CatalogPreviewItem[]
  khqr?: KhqrPreviewPayload
  quickReplies?: string[]
  attachmentLabel?: string
}

export interface InboxThread {
  id: string
  customerName: string
  customerHandle: string
  channel: MetaChannel
  windowMinutesLeft: number
  unread: boolean
  autoReplyEnabled: boolean
  lastCommand: string
  messages: InboxMessage[]
}

export const INITIAL_CHANNELS: ChannelAccount[] = [
  {
    id: "messenger",
    label: "Facebook Messenger",
    handle: "Roast & Co. Phnom Penh",
    externalId: "Page 1094827163",
    connected: true,
    webhookHealthy: true,
    activeWindows24h: 42,
    autoResolvedRate: 94,
    supportsMiniApp: false,
    commentToDmEnabled: true,
  },
  {
    id: "instagram",
    label: "Instagram DM",
    handle: "@roastco.kh",
    externalId: "IG 1784140982",
    connected: true,
    webhookHealthy: true,
    activeWindows24h: 29,
    autoResolvedRate: 89,
    supportsMiniApp: false,
    commentToDmEnabled: true,
  },
  {
    id: "telegram",
    label: "Telegram",
    handle: "@roastco_bot",
    externalId: "Bot 78421094",
    connected: true,
    webhookHealthy: true,
    activeWindows24h: 118,
    autoResolvedRate: 98,
    supportsMiniApp: true,
  },
]

export const CATALOG_PRODUCTS: CatalogPreviewItem[] = [
  {
    id: "latte",
    name: "Iced Oat Latte",
    price: "$3.50",
    subtitle: "Double ristretto · 16 oz",
    stockLabel: "24 in stock",
  },
  {
    id: "cold-brew",
    name: "Cold Brew Bottle",
    price: "$4.75",
    subtitle: "Single-origin Mondulkiri · 330 ml",
    stockLabel: "14 in stock",
  },
  {
    id: "matcha",
    name: "Uji Matcha Oat",
    price: "$4.25",
    subtitle: "Ceremonial grade · light sweet",
    stockLabel: "9 in stock",
  },
]

export const INITIAL_RULES: CommandRule[] = [
  {
    id: "rule-menu",
    command: "/menu",
    aliases: ["menu", "ម៉ឺនុយ", "start"],
    channels: ["messenger", "instagram", "telegram"],
    stage: "discovery",
    replyType: "carousel",
    replyText:
      "Welcome to Roast & Co. Phnom Penh. Tap a drink card below or send /shop, /cart, or /pay.",
    quickReplies: ["/shop", "/cart", "/pay", "/hours"],
    enabled: true,
    weeklyHits: 312,
    description: "Main greeting with quick-reply shortcuts and featured drinks.",
  },
  {
    id: "rule-shop",
    command: "/shop",
    aliases: ["price", "តម្លៃ", "catalog"],
    channels: ["messenger", "instagram"],
    stage: "discovery",
    replyType: "carousel",
    replyText:
      "Today's fresh drinks available for delivery or pickup in Phnom Penh:",
    quickReplies: ["/cart", "/pay", "/hours"],
    enabled: true,
    weeklyHits: 248,
    description: "Meta Generic Template carousel paired with Quick Replies.",
  },
  {
    id: "rule-cart",
    command: "/cart",
    aliases: ["កន្ត្រក", "bag"],
    channels: ["messenger", "instagram"],
    stage: "checkout",
    replyType: "text",
    replyText:
      "Your current bag: 1x Iced Oat Latte ($3.50) + 1x Cold Brew Bottle ($4.75). Subtotal: $8.25. Send /pay to generate your KHQR.",
    quickReplies: ["/pay", "/shop"],
    enabled: true,
    weeklyHits: 164,
    description: "Summarizes session cart totals inside DM.",
  },
  {
    id: "rule-pay",
    command: "/pay",
    aliases: ["khqr", "qr", "បង់ប្រាក់"],
    channels: ["messenger", "instagram"],
    stage: "checkout",
    replyType: "khqr",
    replyText:
      "Scan this Bakong KHQR for $8.25, then send your transfer slip photo right here in chat.",
    quickReplies: ["/orders", "/hours"],
    enabled: true,
    weeklyHits: 139,
    description: "Sends rendered Bakong KHQR image directly inside DM.",
  },
  {
    id: "rule-orders",
    command: "/orders",
    aliases: ["track", "status"],
    channels: ["messenger", "instagram", "telegram"],
    stage: "checkout",
    replyType: "text",
    replyText:
      "Order #HB-2048 · Preparing in Phnom Penh. Estimated courier pickup in 15 mins.",
    quickReplies: ["/menu", "/hours"],
    enabled: true,
    weeklyHits: 91,
    description: "Looks up the shopper's latest order status by channel identity.",
  },
  {
    id: "rule-hours",
    command: "/hours",
    aliases: ["location", "open", "ទីតាំង"],
    channels: ["messenger", "instagram"],
    stage: "support",
    replyType: "text",
    replyText:
      "Street 240, Daun Penh, Phnom Penh · Open daily 7:00 to 20:00. Reply human if you want our barista team.",
    quickReplies: ["/menu", "/shop"],
    enabled: true,
    weeklyHits: 58,
    description: "Answers store hours, address, and escalation prompt.",
  },
]

export const INITIAL_THREADS: InboxThread[] = [
  {
    id: "thread-sreyneang",
    customerName: "Sreyneang Pov",
    customerHandle: "Messenger · Sreyneang",
    channel: "messenger",
    windowMinutesLeft: 22 * 60 + 14,
    unread: true,
    autoReplyEnabled: true,
    lastCommand: "/pay",
    messages: [
      {
        id: "m1",
        sender: "customer",
        text: "/menu",
        timestamp: "21:48",
      },
      {
        id: "m2",
        sender: "bot",
        text: "Welcome to Roast & Co. Phnom Penh. Tap a drink card below or send /shop, /cart, or /pay.",
        timestamp: "21:48",
        autoCommand: "/menu",
        replyType: "carousel",
        products: CATALOG_PRODUCTS,
        quickReplies: ["/shop", "/cart", "/pay", "/hours"],
      },
      {
        id: "m3",
        sender: "customer",
        text: "/pay",
        timestamp: "21:51",
      },
      {
        id: "m4",
        sender: "bot",
        text: "Scan this Bakong KHQR for $8.25, then send your transfer slip photo right here in chat.",
        timestamp: "21:51",
        autoCommand: "/pay",
        replyType: "khqr",
        khqr: {
          amount: "$8.25",
          accountId: "roastco@aclb",
          merchantName: "Roast & Co. Phnom Penh",
          reference: "HB-2049",
        },
        quickReplies: ["/orders", "/hours"],
      },
      {
        id: "m5",
        sender: "customer",
        text: "Uploaded ABA transfer slip photo",
        attachmentLabel: "aba-slip-2049.jpg",
        timestamp: "21:52",
      },
    ],
  },
  {
    id: "thread-dara",
    customerName: "Dara Sok",
    customerHandle: "@dara.coffee.pp",
    channel: "instagram",
    windowMinutesLeft: 18 * 60 + 40,
    unread: true,
    autoReplyEnabled: true,
    lastCommand: "price",
    messages: [
      {
        id: "d1",
        sender: "customer",
        text: "price",
        timestamp: "21:14",
      },
      {
        id: "d2",
        sender: "bot",
        text: "Today's fresh drinks available for delivery or pickup in Phnom Penh:",
        timestamp: "21:14",
        autoCommand: "/shop",
        replyType: "carousel",
        products: CATALOG_PRODUCTS,
        quickReplies: ["/cart", "/pay", "/hours"],
      },
    ],
  },
  {
    id: "thread-vanna",
    customerName: "Vanna Keo",
    customerHandle: "Messenger · Vanna",
    channel: "messenger",
    windowMinutesLeft: 72,
    unread: false,
    autoReplyEnabled: false,
    lastCommand: "/orders",
    messages: [
      {
        id: "v1",
        sender: "customer",
        text: "/orders",
        timestamp: "Yesterday",
      },
      {
        id: "v2",
        sender: "bot",
        text: "Order #HB-2048 · Preparing in Phnom Penh. Estimated courier pickup in 15 mins.",
        timestamp: "Yesterday",
        autoCommand: "/orders",
        replyType: "text",
        quickReplies: ["/menu", "/hours"],
      },
      {
        id: "v3",
        sender: "customer",
        text: "Can I add extra oat milk to the latte?",
        timestamp: "Yesterday",
      },
    ],
  },
  {
    id: "thread-malis",
    customerName: "Malis Chheng",
    customerHandle: "@malis_pp",
    channel: "instagram",
    windowMinutesLeft: 0,
    unread: false,
    autoReplyEnabled: true,
    lastCommand: "/hours",
    messages: [
      {
        id: "ml1",
        sender: "customer",
        text: "ទីតាំង",
        timestamp: "2 days ago",
      },
      {
        id: "ml2",
        sender: "bot",
        text: "Street 240, Daun Penh, Phnom Penh · Open daily 7:00 to 20:00.",
        timestamp: "2 days ago",
        autoCommand: "/hours",
        replyType: "text",
        quickReplies: ["/menu", "/shop"],
      },
    ],
  },
]

export function simulateCommandReply(
  rawInput: string,
  channel: SocialChannel,
  rules: CommandRule[]
): SimulatedBotReply {
  const normalized = rawInput.trim().toLowerCase()
  const firstToken = normalized.split(/\s+/, 1)[0] ?? ""

  const eligible = rules.filter(
    (rule) => rule.enabled && rule.channels.includes(channel)
  )

  const match = eligible.find((rule) => {
    const cmd = rule.command.toLowerCase()
    if (firstToken === cmd || normalized === cmd) return true
    return rule.aliases.some((alias) => {
      const a = alias.trim().toLowerCase()
      return a.length > 0 && (firstToken === a || normalized === a)
    })
  })

  if (!match) {
    const available = eligible.map((r) => r.command).slice(0, 4)
    return {
      matchedCommand: null,
      replyType: "text",
      text: available.length
        ? `No command matched "${rawInput.trim()}". Try ${available.join(", ")} or tap a quick reply below.`
        : `No active commands enabled for ${channel}. Enable a rule to test replies.`,
      quickReplies: available,
    }
  }

  return {
    matchedCommand: match.command,
    replyType: match.replyType,
    text: match.replyText,
    products: match.replyType === "carousel" ? CATALOG_PRODUCTS : undefined,
    khqr:
      match.replyType === "khqr"
        ? {
            amount: "$8.25",
            accountId: "roastco@aclb",
            merchantName: "Roast & Co. Phnom Penh",
            reference: "HB-2050",
          }
        : undefined,
    quickReplies: match.quickReplies,
  }
}

export function formatWindowRemaining(minutes: number): {
  label: string
  tone: "green" | "amber" | "red"
} {
  if (minutes <= 0) {
    return { label: "24h window closed", tone: "red" }
  }
  const hours = Math.floor(minutes / 60)
  const mins = minutes % 60
  if (hours < 2) {
    return { label: `${hours}h ${mins}m left`, tone: "amber" }
  }
  return { label: `${hours}h ${mins}m left`, tone: "green" }
}
