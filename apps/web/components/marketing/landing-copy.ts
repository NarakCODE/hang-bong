import type { CambodiaCityId } from "@/components/brand/cambodia-dot-map-data"
import type {
  CapabilityEntry,
  ChannelConnectSpec,
  HeroCustomerRow,
  HeroWorkflowStep,
  LandingFaqItem,
  PricingTier,
} from "@/components/marketing/demo-data"
import type { Locale } from "@/lib/hangbong-types"

export interface LandingCopy {
  metadata: {
    title: string
    description: string
  }
  nav: {
    skipToMain: string
    workflow: string
    modules: string
    channels: string
    coverage: string
    pricing: string
    faq: string
    signIn: string
    getStarted: string
    dashboard: string
    openDashboard: string
    theme: string
    language: string
    openMenu: string
    closeMenu: string
    switchLanguageAria: string
    languageButtonLabel: string
  }
  hero: {
    pillLead: string
    pillTrail: string
    headingLine1: string
    headingLine2: string
    subtitle: string
    startSelling: string
    openDashboard: string
    seeLiveWorkflow: string
    storeSubtitle: string
    customerMessage: string
    customerMeta: string
    botMeta: string
    orderBadge: string
    orderTotalLabel: string
    branchDispatchTitle: string
    branchLabel: string
    branchValue: string
    courierLabel: string
    stockLockLabel: string
    stockLockValue: string
    itemOne: string
    itemTwo: string
    playAgain: string
    milestones: readonly { label: string; meta: string }[]
    steps: readonly HeroWorkflowStep[]
  }
  bento: {
    pillLead: string
    pillTrail: string
    headingLine1: string
    headingLine2: string
    subtitle: string
    cards: {
      inbox: {
        title: string
        count: string
        customerMsg: string
        customerMeta: string
        staffMsg: string
        staffMeta: string
        linkedBadge: string
      }
      crm: {
        title: string
        count: string
        footerNote: string
        buyerCount: string
        rows: readonly HeroCustomerRow[]
      }
      recovery: {
        title: string
        count: string
        emptyTitle: string
        emptyDescription: string
        buttonLabel: string
      }
      branch: {
        title: string
        count: string
        ariaLabel: string
        options: readonly {
          id: string
          name: string
          meta: string
          currency: string
        }[]
      }
      fields: {
        title: string
        count: string
        phoneLabel: string
        zoneLabel: string
      }
      attachments: {
        title: string
        count: string
        doneTitle: string
        doneDesc: string
        processingTitle: string
        processingDesc: string
        errorTitle: string
        errorDesc: string
      }
      sales: {
        title: string
        count: string
        chartLabel: string
        periodLabel: string
        createProduct: string
        exportCsv: string
        comparePlans: string
        dayLabels: readonly string[]
      }
      timeline: {
        title: string
        count: string
        step1: string
        step2: string
        separator: string
        step3: string
        step4: string
      }
    }
  }
  features: {
    headingLine1: string
    headingLine2: string
    subtitle: string
    courierHeading: string
    capabilities: readonly CapabilityEntry[]
  }
  channels: {
    headingLine1: string
    headingLine2: string
    syncedLabel: string
    automatedReply: string
    connectChannel: string
    specs: readonly ChannelConnectSpec[]
  }
  coverage: {
    heading: string
    subtitle: string
    hubsLabel: string
    merchantsLabel: string
    checkoutLabel: string
    hubs: readonly {
      id: CambodiaCityId
      name: string
      coordinates: string
      specialty: string
      summary: string
      merchants: string
      settlement: string
    }[]
  }
  pricing: {
    headingLine1: string
    headingLine2: string
    subtitle: string
    monthly: string
    yearly: string
    saveLabel: string
    popularBadge: string
    perMonth: string
    perYearSuffix: string
    enterprisePrompt: string
    enterpriseCta: string
    tiers: readonly PricingTier[]
  }
  faq: {
    headingLine1: string
    headingLine2: string
    items: readonly LandingFaqItem[]
  }
  footer: {
    pillLead: string
    pillTrail: string
    headingLine1: string
    headingLine2: string
    subtitle: string
    emailPlaceholder: string
    emailLabel: string
    submitCta: string
    tagline: string
    copyright: string
    privacy: string
    terms: string
    signIn: string
    columns: readonly {
      title: string
      links: readonly { label: string; href: string }[]
    }[]
  }
}

export const LANDING_COPY: Record<Locale, LandingCopy> = {
  en: {
    metadata: {
      title: "HangBong: Telegram Mini App storefront and order console",
      description:
        "Sell in Telegram with a bilingual Mini App, unified chat inbox, branch inventory, and local couriers.",
    },
    nav: {
      skipToMain: "Skip to main content",
      workflow: "Workflow",
      modules: "Modules",
      channels: "Channels",
      coverage: "Coverage",
      pricing: "Pricing",
      faq: "FAQ",
      signIn: "Sign in",
      getStarted: "Get started",
      dashboard: "Dashboard",
      openDashboard: "Open dashboard",
      theme: "Theme",
      language: "Language",
      openMenu: "Open menu",
      closeMenu: "Close menu",
      switchLanguageAria: "EN — Switch to Khmer",
      languageButtonLabel: "EN",
    },
    hero: {
      pillLead: "Telegram Mini App",
      pillTrail: "Omnichannel order console",
      headingLine1: "Sell in Telegram.",
      headingLine2: "Chat to courier in seconds.",
      subtitle:
        "Customers order in your Khmer and English Mini App. Your team handles chat, branch stock, and couriers in one console.",
      startSelling: "Start selling",
      openDashboard: "Open dashboard",
      seeLiveWorkflow: "See workflow",
      storeSubtitle: "Telegram Mini App",
      customerMessage:
        "Order 2x Mondulkiri roast and 1x Iced latte box for BKK1 pickup.",
      customerMeta: "Sophea Chan · 14:02",
      botMeta: "HangBong · Auto",
      orderBadge: "Order #1048",
      orderTotalLabel: "Order total",
      branchDispatchTitle: "Dispatch",
      branchLabel: "Branch",
      branchValue: "Phnom Penh · BKK1",
      courierLabel: "Courier",
      stockLockLabel: "Stock lock",
      stockLockValue: "15 min hold",
      itemOne: "Mondulkiri roast · 250g × 2",
      itemTwo: "Iced latte box · BKK1 pickup",
      playAgain: "Replay",
      milestones: [
        { label: "Ordered", meta: "14:02" },
        { label: "Confirmed", meta: "BKK1" },
        { label: "Packed", meta: "2 items" },
        { label: "Dispatched", meta: "GrabExpress" },
      ],
      steps: [
        {
          id: "catalog",
          label: "Mini App order",
          mobileLabel: "Order",
          orderStatus: "Held · 15m",
          badgeType: "amber",
          stepIndex: 0,
          botEvent: "Opened Mini App cart",
          botDetail: "Held 2 items at BKK1 for 15 min",
          courierLine: "BKK1 pickup or courier selected",
        },
        {
          id: "order",
          label: "Stock & ticket",
          mobileLabel: "Ticket",
          orderStatus: "Confirmed",
          badgeType: "green",
          stepIndex: 1,
          botEvent: "Confirmed #1048 at BKK1",
          botDetail: "Updated branch stock and customer CRM",
          courierLine: "Sent summary to @roastbkk1_bot",
        },
        {
          id: "dispatch",
          label: "Courier dispatch",
          mobileLabel: "Dispatch",
          orderStatus: "In transit",
          badgeType: "blue",
          stepIndex: 2,
          botEvent: "Booked GrabExpress",
          botDetail: "Dispatched from BKK1 with live tracking",
          courierLine: "Tracking link sent in Telegram",
        },
      ],
    },
    bento: {
      pillLead: "0% order commission",
      pillTrail: "Keep 100% of every sale",
      headingLine1: "Every commerce tool,",
      headingLine2: "built for chat.",
      subtitle:
        "Bilingual Mini Apps, shared inbox, CRM, and branch dispatch on one ledger.",
      cards: {
        inbox: {
          title: "Unified inbox",
          count: "4 channels",
          customerMsg: "Confirmed for BKK1 pickup before 2pm, thanks.",
          customerMeta: "Sophea Chan · Telegram",
          staffMsg: "Confirmed #1048. GrabExpress is on the way.",
          staffMeta: "Staff · 1m ago",
          linkedBadge: "Linked #1048",
        },
        crm: {
          title: "Customer CRM",
          count: "Auto-saved",
          footerNote: "Saved automatically on /start",
          buyerCount: "148 customers",
          rows: [
            {
              id: "cust-1",
              name: "Sophea Chan",
              handle: "@sopheac",
              segment: "VIP",
              orders: 14,
              points: "840 pts",
              spent: "$312.50",
            },
            {
              id: "cust-2",
              name: "Dara Sok",
              handle: "@darasok_kh",
              segment: "Repeat",
              orders: 6,
              points: "320 pts",
              spent: "$118.00",
            },
            {
              id: "cust-3",
              name: "Vanna Lim",
              handle: "@vannalim",
              segment: "New",
              orders: 1,
              points: "50 pts",
              spent: "$16.50",
            },
          ],
        },
        recovery: {
          title: "Cart recovery",
          count: "15m hold",
          emptyTitle: "Unpaid cart held",
          emptyDescription:
            "Triggers an automated reminder when a cart stays unpaid.",
          buttonLabel: "Send reminder",
        },
        branch: {
          title: "Branches",
          count: "Multi-branch",
          ariaLabel: "Select active branch preview",
          options: [
            {
              id: "bkk1",
              name: "Phnom Penh · BKK1",
              meta: "14 open orders",
              currency: "USD · KHR",
            },
            {
              id: "siem-reap",
              name: "Siem Reap · Pub St",
              meta: "6 open orders",
              currency: "USD · KHR",
            },
            {
              id: "kampot",
              name: "Kampot · Riverfront",
              meta: "4 open orders",
              currency: "15m hold",
            },
          ],
        },
        fields: {
          title: "Checkout fields",
          count: "EN · KM",
          phoneLabel: "Customer phone",
          zoneLabel: "Delivery address",
        },
        attachments: {
          title: "Dispatch & receipts",
          count: "Live states",
          doneTitle: "Confirmed · #1048",
          doneDesc: "2 items reserved at BKK1",
          processingTitle: "J&T Express waybill",
          processingDesc: "Sending tracking link to chat",
          errorTitle: "15m hold expired · #1041",
          errorDesc: "Reserved stock released",
        },
        sales: {
          title: "Daily sales",
          count: "USD · KHR",
          chartLabel: "Daily sales",
          periodLabel: "7-day revenue",
          createProduct: "Create product",
          exportCsv: "Export CSV",
          comparePlans: "Compare plans",
          dayLabels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
        },
        timeline: {
          title: "Order timeline",
          count: "Live SSE",
          step1: "Opened @roastbkk1_bot",
          step2: "Held 2 items · 15 min",
          separator: "Order #1048",
          step3: "Confirmed · $24.50",
          step4: "Dispatched via GrabExpress",
        },
      },
    },
    features: {
      headingLine1: "One ledger.",
      headingLine2: "Every chat commerce tool.",
      subtitle:
        "Storefront, inbox, CRM, branch inventory, and local couriers synced in real time.",
      courierHeading: "Built-in Cambodia courier presets",
      capabilities: [
        { name: "Abandoned cart recovery", detail: "Automated" },
        { name: "Audit log trail", detail: "Immutable" },
        { name: "Branch inventory ledger", detail: "Multi-branch" },
        { name: "Branch stock transfers", detail: "Synced" },
        { name: "Broadcast scheduler", detail: "Targeted" },
        { name: "Cart stock holds", detail: "15 min TTL" },
        { name: "Category tabs", detail: "Bilingual" },
        { name: "Courier rate presets", detail: "6 carriers" },
        { name: "Customer CRM segments", detail: "Auto-saved" },
        { name: "Daily sales summaries", detail: "Real-time" },
        { name: "Dual currency totals", detail: "USD & KHR" },
        { name: "Instagram DM sync", detail: "Unified inbox" },
        { name: "Khmer & English switcher", detail: "EN / KM" },
        { name: "Loyalty points & coupons", detail: "Per order" },
        { name: "Messenger order drafts", detail: "Unified inbox" },
        { name: "Mini App catalog", detail: "Telegram" },
        { name: "Receipt printing", detail: "POS ready" },
        { name: "Product variant matrix", detail: "SKU level" },
        { name: "Public tracking links", detail: "Live" },
        { name: "Quick reply slash menu", detail: "/shortcuts" },
        { name: "Staff permissions", detail: "Role RBAC" },
        { name: "Live inbox updates", detail: "Sub-second" },
        { name: "Telegram /start capture", detail: "Zero forms" },
        { name: "WhatsApp routing", detail: "Unified inbox" },
      ],
    },
    channels: {
      headingLine1: "One order ledger,",
      headingLine2: "four chat channels.",
      syncedLabel: "Synced",
      automatedReply: "HangBong · Auto",
      connectChannel: "Connect channel",
      specs: [
        {
          id: "telegram",
          name: "Telegram",
          shortSummary:
            "Open a bilingual Mini App straight from your bot and sync orders to every branch.",
          storeLabel: "@roastbkk1_bot",
          stages: [
            {
              id: "entry",
              title: "Customer opens shop",
              subtitle: "Mini App launch",
              statusLabel: "EN · KM",
              statusType: "blue",
              customerName: "Sophea Chan",
              customerHandle: "@sopheac · Telegram",
              customerMessage:
                "Selected 2x Mondulkiri roast and 1x Iced latte box in Mini App.",
              botReply:
                "Welcome back, Sophea. Cart items held 15 min at BKK1.",
              branchLabel: "Phnom Penh · BKK1",
              itemSummary: "Mondulkiri roast × 2, Iced latte box × 1",
              totalLabel: "$24.50",
              secondaryTotalLabel: "100,450 ៛",
              courierLabel: "BKK1 pickup or local courier",
              outcomeSummary:
                "Customer profile saves automatically when they tap Start.",
            },
            {
              id: "order",
              title: "Order & stock check",
              subtitle: "15m hold",
              statusLabel: "Order #1048",
              statusType: "amber",
              customerName: "Sophea Chan",
              customerHandle: "@sopheac · Telegram",
              customerMessage:
                "Confirmed BKK1 pickup before 2pm with Khmer receipt.",
              botReply:
                "Order #1048 confirmed. BKK1 stock updated.",
              branchLabel: "Phnom Penh · BKK1",
              itemSummary: "Mondulkiri roast × 2, Iced latte box × 1",
              totalLabel: "$24.50",
              secondaryTotalLabel: "100,450 ៛",
              courierLabel: "15 min stock lock active",
              outcomeSummary:
                "Branch inventory syncs live so items never oversell.",
            },
            {
              id: "dispatch",
              title: "Courier dispatch",
              subtitle: "Tracking sent",
              statusLabel: "In transit",
              statusType: "green",
              customerName: "Sophea Chan",
              customerHandle: "@sopheac · Telegram",
              customerMessage: "Please send tracking once dispatched.",
              botReply:
                "GrabExpress parcel #1048 is on the way. Track delivery below.",
              branchLabel: "Phnom Penh · BKK1",
              itemSummary: "Mondulkiri roast × 2, Iced latte box × 1",
              totalLabel: "$24.50",
              secondaryTotalLabel: "100,450 ៛",
              courierLabel: "GrabExpress · Tracking sent",
              outcomeSummary:
                "Bilingual receipts and live tracking post straight back to Telegram.",
            },
          ],
        },
        {
          id: "messenger",
          name: "Messenger",
          shortSummary:
            "Answer Page messages beside Telegram threads and create live order drafts in chat.",
          storeLabel: "Roast & Co. BKK1 Page",
          stages: [
            {
              id: "entry",
              title: "Page message",
              subtitle: "Unified inbox",
              statusLabel: "Live thread",
              statusType: "blue",
              customerName: "Dara Sok",
              customerHandle: "Dara Sok · Messenger",
              customerMessage:
                "Can I switch my order to the 500g whole bean roast?",
              botReply:
                "Updated draft #1047 to 500g whole bean roast.",
              branchLabel: "Phnom Penh · BKK1",
              itemSummary: "Whole bean roast · 500g",
              totalLabel: "$18.00",
              secondaryTotalLabel: "73,800 ៛",
              courierLabel: "Inserted via / shortcut",
              outcomeSummary:
                "Page chats appear beside Telegram with full order history.",
            },
            {
              id: "order",
              title: "Order & stock check",
              subtitle: "Chat draft",
              statusLabel: "Order #1047",
              statusType: "amber",
              customerName: "Dara Sok",
              customerHandle: "Dara Sok · Messenger",
              customerMessage: "Looks good—send to Toul Kork today.",
              botReply:
                "Order #1047 confirmed for Toul Kork delivery.",
              branchLabel: "Phnom Penh · BKK1",
              itemSummary: "Whole bean roast · 500g",
              totalLabel: "$18.00",
              secondaryTotalLabel: "73,800 ៛",
              courierLabel: "J&T Express preset applied",
              outcomeSummary:
                "Staff build itemized orders directly inside the inbox.",
            },
            {
              id: "dispatch",
              title: "Courier dispatch",
              subtitle: "Tracking ready",
              statusLabel: "Packed",
              statusType: "green",
              customerName: "Dara Sok",
              customerHandle: "Dara Sok · Messenger",
              customerMessage: "Got it, thank you!",
              botReply:
                "Parcel #1047 packed for J&T Express. Tracking link attached.",
              branchLabel: "Phnom Penh · BKK1",
              itemSummary: "Whole bean roast · 500g",
              totalLabel: "$18.00",
              secondaryTotalLabel: "73,800 ៛",
              courierLabel: "J&T Express · Link ready",
              outcomeSummary:
                "Courier updates stay synced between Messenger and your order board.",
            },
          ],
        },
        {
          id: "instagram",
          name: "Instagram",
          shortSummary:
            "Turn Story replies and DMs into tracked branch orders with instant stock sync.",
          storeLabel: "@roastbkk1 · IG",
          stages: [
            {
              id: "entry",
              title: "Story reply & DM",
              subtitle: "Catalog linked",
              statusLabel: "Story DM",
              statusType: "blue",
              customerName: "Sreymom Keo",
              customerHandle: "@sreymom.k · Instagram",
              customerMessage:
                "Replied to gift box story: Can you ship two sets to Siem Reap?",
              botReply:
                "Yes—8 gift sets are in stock at our Siem Reap branch today.",
              branchLabel: "Siem Reap · Pub St",
              itemSummary: "Artisan gift set × 2",
              totalLabel: "$42.00",
              secondaryTotalLabel: "172,200 ៛",
              courierLabel: "Linked from catalog",
              outcomeSummary:
                "Story replies and DMs link straight to live branch stock.",
            },
            {
              id: "order",
              title: "Order & stock check",
              subtitle: "Branch sync",
              statusLabel: "Order #1045",
              statusType: "amber",
              customerName: "Sreymom Keo",
              customerHandle: "@sreymom.k · Instagram",
              customerMessage:
                "Reserve two sets for Pub Street delivery.",
              botReply:
                "Reserved 2 gift sets for #1045 at Siem Reap.",
              branchLabel: "Siem Reap · Pub St",
              itemSummary: "Artisan gift set × 2",
              totalLabel: "$42.00",
              secondaryTotalLabel: "172,200 ៛",
              courierLabel: "Vireak Buntham provincial rate",
              outcomeSummary:
                "Orders deduct stock from the fulfilling branch.",
            },
            {
              id: "dispatch",
              title: "Courier dispatch",
              subtitle: "Provincial courier",
              statusLabel: "Dispatched",
              statusType: "green",
              customerName: "Sreymom Keo",
              customerHandle: "@sreymom.k · Instagram",
              customerMessage: "Received the link, see you soon!",
              botReply:
                "Shipped via Vireak Buntham. Track #1045 live here.",
              branchLabel: "Siem Reap · Pub St",
              itemSummary: "Artisan gift set × 2",
              totalLabel: "$42.00",
              secondaryTotalLabel: "172,200 ៛",
              courierLabel: "Vireak Buntham · Printed",
              outcomeSummary:
                "Bilingual dispatch slips print cleanly for any provincial carrier.",
            },
          ],
        },
        {
          id: "whatsapp",
          name: "WhatsApp",
          shortSummary:
            "Route VIP and wholesale threads into the same CRM, inventory, and branch ledger.",
          storeLabel: "VIP & Wholesale",
          stages: [
            {
              id: "entry",
              title: "VIP buyer inquiry",
              subtitle: "CRM matched",
              statusLabel: "VIP",
              statusType: "blue",
              customerName: "Vanna Lim",
              customerHandle: "@vannalim · WhatsApp",
              customerMessage:
                "Need 12 cold brew boxes for Friday delivery.",
              botReply:
                "VIP10 pricing applied. BKK1 has 24 boxes ready.",
              branchLabel: "Phnom Penh · BKK1",
              itemSummary: "Cold brew concentrate × 12 boxes",
              totalLabel: "$129.60",
              secondaryTotalLabel: "531,360 ៛",
              courierLabel: "VIP10 loyalty applied",
              outcomeSummary:
                "Repeat buyers match their CRM tier and order history.",
            },
            {
              id: "order",
              title: "Order & stock check",
              subtitle: "Dual currency",
              statusLabel: "Order #1049",
              statusType: "amber",
              customerName: "Vanna Lim",
              customerHandle: "@vannalim · WhatsApp",
              customerMessage: "Send invoice in USD and KHR.",
              botReply:
                "Confirmed #1049 with USD/KHR totals and +120 pts.",
              branchLabel: "Phnom Penh · BKK1",
              itemSummary: "Cold brew concentrate × 12 boxes",
              totalLabel: "$129.60",
              secondaryTotalLabel: "531,360 ៛",
              courierLabel: "Cashier verified",
              outcomeSummary:
                "USD/KHR totals and loyalty points calculate per order.",
            },
            {
              id: "dispatch",
              title: "Courier dispatch",
              subtitle: "Ledger synced",
              statusLabel: "Delivered",
              statusType: "green",
              customerName: "Vanna Lim",
              customerHandle: "@vannalim · WhatsApp",
              customerMessage: "Arrived on time, thank you!",
              botReply:
                "Delivered via CE Express. VIP balance: 960 points.",
              branchLabel: "Phnom Penh · BKK1",
              itemSummary: "Cold brew concentrate × 12 boxes",
              totalLabel: "$129.60",
              secondaryTotalLabel: "531,360 ៛",
              courierLabel: "CE Express · 0% fee",
              outcomeSummary:
                "Completed orders update revenue, stock, and audit logs live.",
            },
          ],
        },
      ],
    },
    coverage: {
      heading: "Built for Cambodia commerce",
      subtitle:
        "From Phnom Penh to Kampot, every branch stays synced across Telegram and local couriers.",
      hubsLabel: "Active hubs",
      merchantsLabel: "Merchants",
      checkoutLabel: "Operations",
      hubs: [
        {
          id: "phnom-penh",
          name: "Phnom Penh",
          coordinates: "11.56°N · 104.93°E",
          specialty: "Coffee & daily retail",
          summary:
            "Route Telegram tickets straight to branch counters with real-time stock sync.",
          merchants: "Roast & Co. BKK1 · Mekong Bakehouse",
          settlement: "Live branch order sync",
        },
        {
          id: "siem-reap",
          name: "Siem Reap",
          coordinates: "13.36°N · 103.86°E",
          specialty: "Craft & hospitality",
          summary:
            "Bilingual Khmer and English Mini Apps let visitors order inside Telegram.",
          merchants: "Pub Street Roastery · Krama Atelier",
          settlement: "USD & KHR dual pricing",
        },
        {
          id: "battambang",
          name: "Battambang",
          coordinates: "13.10°N · 103.20°E",
          specialty: "Regional branches",
          summary:
            "Branch staff fulfill local orders while HQ controls pricing and reports.",
          merchants: "Toul Kork Goods branch",
          settlement: "Role-scoped branch RBAC",
        },
        {
          id: "kampot",
          name: "Kampot",
          coordinates: "10.61°N · 104.18°E",
          specialty: "Artisan & pre-orders",
          summary:
            "15-minute checkout holds protect small-batch stock before courier pickup.",
          merchants: "Kampot Spice Co.",
          settlement: "15 min live stock holds",
        },
        {
          id: "sihanoukville",
          name: "Sihanoukville",
          coordinates: "10.63°N · 103.52°E",
          specialty: "Pickup & port dispatch",
          summary:
            "Route counter pickups and local deliveries from chat in seconds.",
          merchants: "Coastal Telegram stores",
          settlement: "Instant order confirmation",
        },
      ],
    },
    pricing: {
      headingLine1: "Simple plans.",
      headingLine2: "Zero per-order fees.",
      subtitle: "Keep 100% of every sale across all four tiers.",
      monthly: "Monthly",
      yearly: "Yearly",
      saveLabel: "Save 20%",
      popularBadge: "Popular",
      perMonth: "/ month",
      perYearSuffix: "/yr",
      enterprisePrompt: "Running 15+ branches or need custom onboarding?",
      enterpriseCta: "Set up multi-branch",
      tiers: [
        {
          id: "free",
          name: "Free",
          summary: "Launch your first bilingual Telegram Mini App.",
          monthlyUsd: 0,
          yearlyUsd: 0,
          yearlyTotalUsd: 0,
          ctaLabel: "Start free",
          features: [
            "1 branch",
            "Up to 20 products",
            "2 staff seats",
            "Khmer & English Mini App",
          ],
        },
        {
          id: "starter",
          name: "Starter",
          summary: "Automate daily orders, inbox, and stock.",
          monthlyUsd: 15,
          yearlyUsd: 12,
          yearlyTotalUsd: 144,
          ctaLabel: "Choose Starter",
          features: [
            "1 branch",
            "Up to 100 products",
            "5 staff seats · 5 broadcasts/mo",
            "Automated order & stock alerts",
          ],
        },
        {
          id: "growth",
          name: "Growth",
          summary: "Scale multiple branches, CRM, and cart recovery.",
          monthlyUsd: 39,
          yearlyUsd: 31,
          yearlyTotalUsd: 374,
          recommended: true,
          ctaLabel: "Start with Growth",
          features: [
            "Up to 3 branches",
            "500 products · 15 staff seats",
            "25 broadcasts/mo · Cart recovery",
            "Loyalty points, coupons & couriers",
          ],
        },
        {
          id: "pro",
          name: "Pro",
          summary: "Full audit logs, RBAC, and high-volume limits.",
          monthlyUsd: 89,
          yearlyUsd: 71,
          yearlyTotalUsd: 854,
          ctaLabel: "Choose Pro",
          features: [
            "Up to 15 branches",
            "5,000 products · 50 staff seats",
            "100 broadcasts/mo · Priority webhooks",
            "Immutable RBAC & finance audit logs",
          ],
        },
      ],
    },
    faq: {
      headingLine1: "Questions,",
      headingLine2: "answered.",
      items: [
        {
          id: "commission",
          question: "Does HangBong charge a fee per order?",
          answer:
            "No. All plans include zero per-order commission—you pay only your flat monthly or yearly rate.",
        },
        {
          id: "currencies",
          question: "Can my storefront display USD and KHR prices?",
          answer:
            "Yes. Set prices in USD or KHR and show dual totals in the Mini App, chat drafts, and printed receipts.",
        },
        {
          id: "bilingual",
          question: "Can customers switch between Khmer and English?",
          answer:
            "Yes. Product names, categories, checkout labels, and quick replies support Khmer and English inside the Mini App.",
        },
        {
          id: "channels",
          question: "How do Telegram, Messenger, Instagram, and WhatsApp connect?",
          answer:
            "All four channels route into one inbox. Staff view customer history, send /shortcuts, and share tracking links without switching tabs.",
          codeHint: "/track",
        },
        {
          id: "holds",
          question: "How do stock holds prevent overselling?",
          answer:
            "Checkout reserves branch SKU stock for 15 minutes. Canceled or expired carts release inventory automatically.",
        },
        {
          id: "rbac",
          question: "Can each branch have separate staff permissions?",
          answer:
            "Yes. Assign owner, manager, or cashier roles so staff see only their assigned branch orders, stock, and reports.",
        },
        {
          id: "couriers",
          question: "Which Cambodia couriers are built in?",
          answer:
            "Presets cover J&T Express, Vireak Buntham, GrabExpress, CE Express, Kerry Express, and Cambodia Post with live tracking links.",
        },
        {
          id: "free-tier",
          question: "Can I start free before upgrading?",
          answer:
            "Yes. Start on the Free plan with 1 branch, 20 products, 2 staff seats, and your bilingual Telegram Mini App.",
        },
      ],
    },
    footer: {
      pillLead: "Free to start",
      pillTrail: "0% order commission",
      headingLine1: "Start with HangBong.",
      headingLine2: "Launch in minutes.",
      subtitle:
        "Connect your Telegram bot, add bilingual products, and ship from every branch.",
      emailPlaceholder: "you@store.com",
      emailLabel: "Work email",
      submitCta: "Get started",
      tagline:
        "Telegram Mini App storefronts and omnichannel orders for Cambodian merchants.",
      copyright: "Copyright 2026 HangBong. All rights reserved.",
      privacy: "Privacy",
      terms: "Terms",
      signIn: "Sign in",
      columns: [
        {
          title: "Platform",
          links: [
            { label: "Workflow", href: "#demo" },
            { label: "Modules", href: "#features" },
            { label: "Channels", href: "#channels" },
            { label: "Coverage", href: "#coverage" },
            { label: "Pricing", href: "#pricing" },
          ],
        },
        {
          title: "Merchant",
          links: [
            { label: "Store setup", href: "/onboarding" },
            { label: "Dashboard", href: "/dashboard" },
            { label: "Sign in", href: "/login" },
            { label: "Create account", href: "/signup" },
          ],
        },
        {
          title: "Legal",
          links: [
            { label: "Privacy", href: "/privacy" },
            { label: "Terms", href: "/terms" },
            { label: "Reset password", href: "/forgot-password" },
          ],
        },
      ],
    },
  },
  km: {
    metadata: {
      title: "HangBong៖ ហាង Telegram Mini App និងប្រព័ន្ធការបញ្ជាទិញ",
      description:
        "លក់ក្នុង Telegram ជាមួយ Mini App ពីរភាសា ប្រអប់សាររួម ស្តុកតាមសាខា និងដឹកជញ្ជូនក្នុងស្រុក។",
    },
    nav: {
      skipToMain: "រំលងទៅមាតិកាចម្បង",
      workflow: "លំហូរ",
      modules: "មុខងារ",
      channels: "ឆានែល",
      coverage: "តំបន់សេវា",
      pricing: "តម្លៃ",
      faq: "សំណួរ",
      signIn: "ចូលប្រើ",
      getStarted: "ចាប់ផ្តើម",
      dashboard: "ផ្ទាំងគ្រប់គ្រង",
      openDashboard: "បើកផ្ទាំងគ្រប់គ្រង",
      theme: "រូបរាង",
      language: "ភាសា",
      openMenu: "បើកម៉ឺនុយ",
      closeMenu: "បិទម៉ឺនុយ",
      switchLanguageAria: "ខ្មែរ — ប្តូរទៅភាសាអង់គ្លេស",
      languageButtonLabel: "ខ្មែរ",
    },
    hero: {
      pillLead: "Telegram Mini App",
      pillTrail: "ប្រព័ន្ធការបញ្ជាទិញរួម",
      headingLine1: "លក់ក្នុង Telegram។",
      headingLine2: "ពីឆាតដល់អ្នកដឹកក្នុងប៉ុន្មានវិនាទី។",
      subtitle:
        "អតិថិជនកម្ម៉ង់ក្នុង Mini App ខ្មែរ និងអង់គ្លេស។ ក្រុមអ្នកគ្រប់គ្រងសារ ស្តុកសាខា និងដឹកជញ្ជូននៅកន្លែងតែមួយ។",
      startSelling: "ចាប់ផ្តើមលក់",
      openDashboard: "បើកផ្ទាំងគ្រប់គ្រង",
      seeLiveWorkflow: "មើលលំហូរ",
      storeSubtitle: "Telegram Mini App",
      customerMessage:
        "សុំកម្ម៉ង់ Mondulkiri roast 2 និង Iced latte box 1 មកយកនៅ BKK1។",
      customerMeta: "Sophea Chan · 14:02",
      botMeta: "HangBong · ស្វ័យប្រវត្តិ",
      orderBadge: "ការបញ្ជាទិញ #1048",
      orderTotalLabel: "សរុបការបញ្ជាទិញ",
      branchDispatchTitle: "ការដឹកជញ្ជូន",
      branchLabel: "សាខា",
      branchValue: "ភ្នំពេញ · BKK1",
      courierLabel: "ដឹកជញ្ជូន",
      stockLockLabel: "រក្សាស្តុក",
      stockLockValue: "ទុក ១៥ នាទី",
      itemOne: "Mondulkiri roast · 250g × 2",
      itemTwo: "Iced latte box · មកយកនៅ BKK1",
      playAgain: "មើលម្តងទៀត",
      milestones: [
        { label: "បានបញ្ជាទិញ", meta: "14:02" },
        { label: "បានបញ្ជាក់", meta: "BKK1" },
        { label: "បានវេចខ្ចប់", meta: "២ មុខ" },
        { label: "បានបញ្ជូន", meta: "GrabExpress" },
      ],
      steps: [
        {
          id: "catalog",
          label: "ការបញ្ជាទិញ Mini App",
          mobileLabel: "កម្ម៉ង់",
          orderStatus: "ទុក · ១៥ នាទី",
          badgeType: "amber",
          stepIndex: 0,
          botEvent: "បានបើកកន្ត្រក Mini App",
          botDetail: "រក្សាទំនិញ ២ មុខនៅ BKK1 រយៈពេល ១៥ នាទី",
          courierLine: "ជ្រើសមកយក ឬដឹកជញ្ជូន BKK1",
        },
        {
          id: "order",
          label: "ស្តុក និងសំបុត្រ",
          mobileLabel: "សំបុត្រ",
          orderStatus: "បានបញ្ជាក់",
          badgeType: "green",
          stepIndex: 1,
          botEvent: "បានបញ្ជាក់ #1048 នៅ BKK1",
          botDetail: "កាត់ស្តុកសាខា និងធ្វើបច្ចុប្បន្នភាព CRM",
          courierLine: "ផ្ញើសង្ខេបទៅ @roastbkk1_bot",
        },
        {
          id: "dispatch",
          label: "ប្រគល់អ្នកដឹកជញ្ជូន",
          mobileLabel: "ដឹកជញ្ជូន",
          orderStatus: "កំពុងដឹកជញ្ជូន",
          badgeType: "blue",
          stepIndex: 2,
          botEvent: "បានភ្ជាប់ GrabExpress",
          botDetail: "បញ្ចេញពី BKK1 ជាមួយតំណតាមដានផ្ទាល់",
          courierLine: "ផ្ញើតំណតាមដានក្នុង Telegram",
        },
      ],
    },
    bento: {
      pillLead: "គ្មានកម្រៃជើងសារ",
      pillTrail: "រក្សាចំណូល 100% រាល់ការលក់",
      headingLine1: "គ្រប់ឧបករណ៍លក់ដូរ",
      headingLine2: "សម្រាប់ការលក់ក្នុងឆាត។",
      subtitle:
        "Mini App ពីរភាសា ប្រអប់សាររួម CRM និងការដឹកជញ្ជូនសាខា លើបញ្ជីតែមួយ។",
      cards: {
        inbox: {
          title: "ប្រអប់សាររួម",
          count: "៤ ឆានែល",
          customerMsg: "បញ្ជាក់មកយកនៅ BKK1 មុនម៉ោង ២ អរគុណ។",
          customerMeta: "Sophea Chan · Telegram",
          staffMsg: "បានបញ្ជាក់ #1048។ GrabExpress កំពុងចេញដំណើរ។",
          staffMeta: "បុគ្គលិក · ១ នាទីមុន",
          linkedBadge: "ភ្ជាប់ #1048",
        },
        crm: {
          title: "CRM អតិថិជន",
          count: "រក្សាស្វ័យប្រវត្តិ",
          footerNote: "រក្សាទុកពេលចុច /start",
          buyerCount: "អតិថិជន ១៤៨ នាក់",
          rows: [
            {
              id: "cust-1",
              name: "Sophea Chan",
              handle: "@sopheac",
              segment: "VIP",
              orders: 14,
              points: "840 ពិន្ទុ",
              spent: "$312.50",
            },
            {
              id: "cust-2",
              name: "Dara Sok",
              handle: "@darasok_kh",
              segment: "ទិញញឹកញាប់",
              orders: 6,
              points: "320 ពិន្ទុ",
              spent: "$118.00",
            },
            {
              id: "cust-3",
              name: "Vanna Lim",
              handle: "@vannalim",
              segment: "ថ្មី",
              orders: 1,
              points: "50 ពិន្ទុ",
              spent: "$16.50",
            },
          ],
        },
        recovery: {
          title: "តាមដានកន្ត្រក",
          count: "ទុក ១៥ នាទី",
          emptyTitle: "មានកន្ត្រករង់ចាំ",
          emptyDescription:
            "ផ្ញើសាររំលឹកស្វ័យប្រវត្តិពេលកន្ត្រកមិនទាន់ទូទាត់។",
          buttonLabel: "ផ្ញើសាររំលឹក",
        },
        branch: {
          title: "សាខា",
          count: "ច្រើនសាខា",
          ariaLabel: "ជ្រើសសាខាសាកល្បង",
          options: [
            {
              id: "bkk1",
              name: "ភ្នំពេញ · BKK1",
              meta: "១៤ ការបញ្ជាទិញបើក",
              currency: "USD · KHR",
            },
            {
              id: "siem-reap",
              name: "សៀមរាប · Pub St",
              meta: "៦ ការបញ្ជាទិញបើក",
              currency: "USD · KHR",
            },
            {
              id: "kampot",
              name: "កំពត · មាត់ទឹក",
              meta: "៤ ការបញ្ជាទិញបើក",
              currency: "ទុក ១៥ នាទី",
            },
          ],
        },
        fields: {
          title: "ព័ត៌មានទូទាត់",
          count: "ខ្មែរ · EN",
          phoneLabel: "លេខទូរស័ព្ទអតិថិជន",
          zoneLabel: "អាសយដ្ឋានដឹកជញ្ជូន",
        },
        attachments: {
          title: "ការដឹកជញ្ជូន និងវិក្កយបត្រ",
          count: "ស្ថានភាពផ្ទាល់",
          doneTitle: "បានបញ្ជាក់ · #1048",
          doneDesc: "រក្សាទុក ២ មុខនៅ BKK1",
          processingTitle: "ស្លាក J&T Express",
          processingDesc: "កំពុងផ្ញើតំណតាមដានទៅឆាត",
          errorTitle: "ផុតកំណត់ ១៥ នាទី · #1041",
          errorDesc: "បានដោះលែងស្តុកវិញ",
        },
        sales: {
          title: "ការលក់ប្រចាំថ្ងៃ",
          count: "USD · KHR",
          chartLabel: "ការលក់ប្រចាំថ្ងៃ",
          periodLabel: "ចំណូល ៧ ថ្ងៃ",
          createProduct: "បង្កើតផលិតផល",
          exportCsv: "នាំចេញ CSV",
          comparePlans: "ប្រៀបធៀបគម្រោង",
          dayLabels: ["ចន្ទ", "អង្គារ", "ពុធ", "ព្រហ", "សុក្រ", "សៅរ៍", "អាទិត្យ"],
        },
        timeline: {
          title: "ដំណើរការការបញ្ជាទិញ",
          count: "ផ្ទាល់ SSE",
          step1: "បើក @roastbkk1_bot",
          step2: "រក្សា ២ មុខ · ១៥ នាទី",
          separator: "ការបញ្ជាទិញ #1048",
          step3: "បានបញ្ជាក់ · $24.50",
          step4: "ដឹកតាម GrabExpress",
        },
      },
    },
    features: {
      headingLine1: "បញ្ជីតែមួយ។",
      headingLine2: "គ្រប់មុខងារលក់ក្នុងឆាត។",
      subtitle:
        "ហាង Mini App ប្រអប់សារ CRM ស្តុកសាខា និងដឹកជញ្ជូនធ្វើសមកាលកម្មភ្លាមៗ។",
      courierHeading: "ក្រុមហ៊ុនដឹកជញ្ជូនក្នុងស្រុកភ្ជាប់ស្រាប់",
      capabilities: [
        { name: "តាមដានកន្ត្រកបោះបង់", detail: "ស្វ័យប្រវត្តិ" },
        { name: "កំណត់ត្រាសវនកម្ម", detail: "មិនអាចកែប្រែ" },
        { name: "បញ្ជីស្តុកសាខា", detail: "ច្រើនសាខា" },
        { name: "ផ្ទេរស្តុករវាងសាខា", detail: "សមកាលកម្ម" },
        { name: "ផ្ញើសារផ្សព្វផ្សាយ", detail: "តាមក្រុម" },
        { name: "រក្សាស្តុកកន្ត្រក", detail: "១៥ នាទី" },
        { name: "ផ្ទាំងប្រភេទទំនិញ", detail: "ពីរភាសា" },
        { name: "តម្លៃដឹកជញ្ជូនភ្ជាប់ស្រាប់", detail: "៦ ក្រុមហ៊ុន" },
        { name: "ក្រុមអតិថិជន CRM", detail: "រក្សាស្វ័យប្រវត្តិ" },
        { name: "សង្ខេបការលក់ប្រចាំថ្ងៃ", detail: "ភ្លាមៗ" },
        { name: "បង្ហាញពីររូបិយប័ណ្ណ", detail: "USD & KHR" },
        { name: "ភ្ជាប់ Instagram DM", detail: "ប្រអប់សាររួម" },
        { name: "ប្តូរភាសាខ្មែរ និងអង់គ្លេស", detail: "ខ្មែរ / EN" },
        { name: "ពិន្ទុ និងគូប៉ុង", detail: "រាល់ការកម្ម៉ង់" },
        { name: "ព្រាងកម្ម៉ង់ Messenger", detail: "ប្រអប់សាររួម" },
        { name: "បញ្ជីទំនិញ Mini App", detail: "Telegram" },
        { name: "បោះពុម្ពវិក្កយបត្រ", detail: "POS រួចរាល់" },
        { name: "ជម្រើសផលិតផល", detail: "តាម SKU" },
        { name: "តំណតាមដានសាធារណៈ", detail: "ផ្ទាល់" },
        { name: "សាររហ័ស /", detail: "/ផ្លូវកាត់" },
        { name: "សិទ្ធិបុគ្គលិកតាមតួនាទី", detail: "RBAC សាខា" },
        { name: "ប្រអប់សារផ្ទាល់", detail: "ភ្លាមៗ" },
        { name: "រក្សាទុកពេល /start", detail: "មិនបាច់បំពេញ" },
        { name: "ភ្ជាប់ WhatsApp", detail: "ប្រអប់សាររួម" },
      ],
    },
    channels: {
      headingLine1: "បញ្ជីការបញ្ជាទិញតែមួយ",
      headingLine2: "ឆ្លងកាត់បួនឆានែលជជែក។",
      syncedLabel: "បានភ្ជាប់",
      automatedReply: "HangBong · ស្វ័យប្រវត្តិ",
      connectChannel: "ភ្ជាប់ឆានែល",
      specs: [
        {
          id: "telegram",
          name: "Telegram",
          shortSummary:
            "បើក Mini App ពីរភាសាផ្ទាល់ពីបូត និងបញ្ជូនការកម្ម៉ង់ទៅគ្រប់សាខា។",
          storeLabel: "@roastbkk1_bot",
          stages: [
            {
              id: "entry",
              title: "អតិថិជនបើកហាង",
              subtitle: "បើក Mini App",
              statusLabel: "ខ្មែរ · EN",
              statusType: "blue",
              customerName: "Sophea Chan",
              customerHandle: "@sopheac · Telegram",
              customerMessage:
                "បានជ្រើស Mondulkiri roast 2 និង Iced latte box 1 ក្នុង Mini App។",
              botReply:
                "សូមស្វាគមន៍ Sophea។ រក្សាទំនិញ ១៥ នាទីនៅ BKK1។",
              branchLabel: "ភ្នំពេញ · BKK1",
              itemSummary: "Mondulkiri roast × 2, Iced latte box × 1",
              totalLabel: "$24.50",
              secondaryTotalLabel: "100,450 ៛",
              courierLabel: "មកយក BKK1 ឬដឹកជញ្ជូន",
              outcomeSummary:
                "ប្រវត្តិអតិថិជនត្រូវរក្សាទុកស្វ័យប្រវត្តិពេលចុច Start។",
            },
            {
              id: "order",
              title: "ពិនិត្យការកម្ម៉ង់ និងស្តុក",
              subtitle: "ទុក ១៥ នាទី",
              statusLabel: "ការបញ្ជាទិញ #1048",
              statusType: "amber",
              customerName: "Sophea Chan",
              customerHandle: "@sopheac · Telegram",
              customerMessage:
                "បញ្ជាក់មកយក BKK1 មុនម៉ោង ២ ជាមួយវិក្កយបត្រខ្មែរ។",
              botReply:
                "បានបញ្ជាក់ #1048។ ស្តុក BKK1 បានកាត់បន្ថយ។",
              branchLabel: "ភ្នំពេញ · BKK1",
              itemSummary: "Mondulkiri roast × 2, Iced latte box × 1",
              totalLabel: "$24.50",
              secondaryTotalLabel: "100,450 ៛",
              courierLabel: "រក្សាស្តុក ១៥ នាទីសកម្ម",
              outcomeSummary:
                "ស្តុកសាខាធ្វើបច្ចុប្បន្នភាពផ្ទាល់ការពារការលក់លើស។",
            },
            {
              id: "dispatch",
              title: "ប្រគល់អ្នកដឹកជញ្ជូន",
              subtitle: "ផ្ញើតំណតាមដាន",
              statusLabel: "កំពុងដឹកជញ្ជូន",
              statusType: "green",
              customerName: "Sophea Chan",
              customerHandle: "@sopheac · Telegram",
              customerMessage: "សូមផ្ញើតំណតាមដានពេលចេញដំណើរ។",
              botReply:
                "GrabExpress #1048 កំពុងដឹក។ តាមដានខាងក្រោម។",
              branchLabel: "ភ្នំពេញ · BKK1",
              itemSummary: "Mondulkiri roast × 2, Iced latte box × 1",
              totalLabel: "$24.50",
              secondaryTotalLabel: "100,450 ៛",
              courierLabel: "GrabExpress · បានផ្ញើតំណ",
              outcomeSummary:
                "វិក្កយបត្រពីរភាសា និងតំណតាមដានផ្ញើទៅ Telegram ដោយស្វ័យប្រវត្តិ។",
            },
          ],
        },
        {
          id: "messenger",
          name: "Messenger",
          shortSummary:
            "ឆ្លើយសារ Page ក្បែរ Telegram និងបង្កើតព្រាងកម្ម៉ង់ផ្ទាល់ក្នុងឆាត។",
          storeLabel: "ទំព័រ Roast & Co. BKK1",
          stages: [
            {
              id: "entry",
              title: "សារពី Page",
              subtitle: "ប្រអប់សាររួម",
              statusLabel: "សារផ្ទាល់",
              statusType: "blue",
              customerName: "Dara Sok",
              customerHandle: "Dara Sok · Messenger",
              customerMessage: "សុំប្តូរទៅគ្រាប់កាហ្វេ 500g បានទេ?",
              botReply: "បានកែព្រាង #1047 ទៅ 500g រួចរាល់។",
              branchLabel: "ភ្នំពេញ · BKK1",
              itemSummary: "គ្រាប់កាហ្វេលីង · 500g",
              totalLabel: "$18.00",
              secondaryTotalLabel: "73,800 ៛",
              courierLabel: "បញ្ចូលដោយ / ផ្លូវកាត់",
              outcomeSummary:
                "សារ Page បង្ហាញក្បែរ Telegram ជាមួយប្រវត្តិទិញ។",
            },
            {
              id: "order",
              title: "ពិនិត្យការកម្ម៉ង់ និងស្តុក",
              subtitle: "ព្រាងក្នុងឆាត",
              statusLabel: "ការបញ្ជាទិញ #1047",
              statusType: "amber",
              customerName: "Dara Sok",
              customerHandle: "Dara Sok · Messenger",
              customerMessage: "ត្រឹមត្រូវ ផ្ញើទៅទួលគោកថ្ងៃនេះ។",
              botReply: "បានបញ្ជាក់ #1047 សម្រាប់ទួលគោក។",
              branchLabel: "ភ្នំពេញ · BKK1",
              itemSummary: "គ្រាប់កាហ្វេលីង · 500g",
              totalLabel: "$18.00",
              secondaryTotalLabel: "73,800 ៛",
              courierLabel: "ភ្ជាប់ J&T Express",
              outcomeSummary: "បុគ្គលិកបង្កើតការកម្ម៉ង់ផ្ទាល់ក្នុងប្រអប់សារ។",
            },
            {
              id: "dispatch",
              title: "ប្រគល់អ្នកដឹកជញ្ជូន",
              subtitle: "តំណតាមដានរួច",
              statusLabel: "បានវេចខ្ចប់",
              statusType: "green",
              customerName: "Dara Sok",
              customerHandle: "Dara Sok · Messenger",
              customerMessage: "ទទួលបាន អរគុណ!",
              botReply:
                "#1047 រួចរាល់សម្រាប់ J&T Express។ ភ្ជាប់តំណតាមដានហើយ។",
              branchLabel: "ភ្នំពេញ · BKK1",
              itemSummary: "គ្រាប់កាហ្វេលីង · 500g",
              totalLabel: "$18.00",
              secondaryTotalLabel: "73,800 ៛",
              courierLabel: "J&T Express · តំណរួចរាល់",
              outcomeSummary:
                "ស្ថានភាពដឹកជញ្ជូនភ្ជាប់រវាង Messenger និងតារាងកម្ម៉ង់។",
            },
          ],
        },
        {
          id: "instagram",
          name: "Instagram",
          shortSummary:
            "បម្លែងសារ Story និង DM ទៅជាការកម្ម៉ង់សាខា ជាមួយស្តុកផ្ទាល់។",
          storeLabel: "@roastbkk1 · IG",
          stages: [
            {
              id: "entry",
              title: "សារ Story និង DM",
              subtitle: "ភ្ជាប់បញ្ជីទំនិញ",
              statusLabel: "Story DM",
              statusType: "blue",
              customerName: "Sreymom Keo",
              customerHandle: "@sreymom.k · Instagram",
              customerMessage:
                "សារ Story៖ ផ្ញើ ២ ឈុតទៅសៀមរាបថ្ងៃនេះបានទេ?",
              botReply: "មាន! សាខាសៀមរាបមានស្តុក ៨ ឈុតថ្ងៃនេះ។",
              branchLabel: "សៀមរាប · Pub St",
              itemSummary: "ឈុតកាដូសិប្បកម្ម × 2",
              totalLabel: "$42.00",
              secondaryTotalLabel: "172,200 ៛",
              courierLabel: "ភ្ជាប់ពីបញ្ជីផលិតផល",
              outcomeSummary:
                "សារ Story និង DM ភ្ជាប់ផ្ទាល់ទៅស្តុកសាខា។",
            },
            {
              id: "order",
              title: "ពិនិត្យការកម្ម៉ង់ និងស្តុក",
              subtitle: "ស្តុកសាខា",
              statusLabel: "ការបញ្ជាទិញ #1045",
              statusType: "amber",
              customerName: "Sreymom Keo",
              customerHandle: "@sreymom.k · Instagram",
              customerMessage: "ទុក ២ ឈុតផ្ញើទៅ Pub Street។",
              botReply: "បានរក្សា ២ ឈុតសម្រាប់ #1045 នៅសៀមរាប។",
              branchLabel: "សៀមរាប · Pub St",
              itemSummary: "ឈុតកាដូសិប្បកម្ម × 2",
              totalLabel: "$42.00",
              secondaryTotalLabel: "172,200 ៛",
              courierLabel: "តម្លៃខេត្ត Vireak Buntham",
              outcomeSummary: "កាត់ស្តុកចេញពីសាខាដែលរៀបចំដឹកផ្ទាល់។",
            },
            {
              id: "dispatch",
              title: "ប្រគល់អ្នកដឹកជញ្ជូន",
              subtitle: "ដឹកតាមខេត្ត",
              statusLabel: "បានផ្ញើចេញ",
              statusType: "green",
              customerName: "Sreymom Keo",
              customerHandle: "@sreymom.k · Instagram",
              customerMessage: "បានទទួលតំណ អរគុណ!",
              botReply: "បានផ្ញើតាម Vireak Buntham។ តាមដាន #1045 នៅទីនេះ។",
              branchLabel: "សៀមរាប · Pub St",
              itemSummary: "ឈុតកាដូសិប្បកម្ម × 2",
              totalLabel: "$42.00",
              secondaryTotalLabel: "172,200 ៛",
              courierLabel: "Vireak Buntham · ស្លាករួច",
              outcomeSummary: "បោះពុម្ពស្លាកពីរភាសាសម្រាប់គ្រប់ក្រុមហ៊ុនដឹកតាមខេត្ត។",
            },
          ],
        },
        {
          id: "whatsapp",
          name: "WhatsApp",
          shortSummary:
            "បញ្ចូលការសន្ទនា VIP និងលក់ដុំទៅកាន់ CRM និងស្តុកសាខាដូចគ្នា។",
          storeLabel: "VIP & លក់ដុំ",
          stages: [
            {
              id: "entry",
              title: "សំណួរអតិថិជន VIP",
              subtitle: "ស្គាល់ CRM",
              statusLabel: "VIP",
              statusType: "blue",
              customerName: "Vanna Lim",
              customerHandle: "@vannalim · WhatsApp",
              customerMessage: "ត្រូវការកាហ្វេត្រជាក់ ១២ ប្រអប់ថ្ងៃសុក្រ។",
              botReply: "បានអនុវត្តតម្លៃ VIP10។ BKK1 មាន ២៤ ប្រអប់។",
              branchLabel: "ភ្នំពេញ · BKK1",
              itemSummary: "Cold brew concentrate × 12 ប្រអប់",
              totalLabel: "$129.60",
              secondaryTotalLabel: "531,360 ៛",
              courierLabel: "បញ្ចុះតម្លៃ VIP10",
              outcomeSummary: "អតិថិជនចាស់ភ្ជាប់ជាមួយពិន្ទុ និងប្រវត្តិទិញក្នុង CRM។",
            },
            {
              id: "order",
              title: "ពិនិត្យការកម្ម៉ង់ និងស្តុក",
              subtitle: "ពីររូបិយប័ណ្ណ",
              statusLabel: "ការបញ្ជាទិញ #1049",
              statusType: "amber",
              customerName: "Vanna Lim",
              customerHandle: "@vannalim · WhatsApp",
              customerMessage: "ផ្ញើវិក្កយបត្រ USD និង KHR។",
              botReply: "បានបញ្ជាក់ #1049 (USD/KHR) និង +120 ពិន្ទុ។",
              branchLabel: "ភ្នំពេញ · BKK1",
              itemSummary: "Cold brew concentrate × 12 ប្រអប់",
              totalLabel: "$129.60",
              secondaryTotalLabel: "531,360 ៛",
              courierLabel: "បញ្ជាក់ដោយអ្នកគិតលុយ",
              outcomeSummary: "គណនាតម្លៃ USD/KHR និងពិន្ទុដោយស្វ័យប្រវត្តិ។",
            },
            {
              id: "dispatch",
              title: "ប្រគល់អ្នកដឹកជញ្ជូន",
              subtitle: "សមកាលកម្មបញ្ជី",
              statusLabel: "បានដឹកដល់",
              statusType: "green",
              customerName: "Vanna Lim",
              customerHandle: "@vannalim · WhatsApp",
              customerMessage: "ទទួលបានទាន់ពេល អរគុណ!",
              botReply: "ដឹកដោយ CE Express។ សមតុល្យ VIP៖ 960 ពិន្ទុ។",
              branchLabel: "ភ្នំពេញ · BKK1",
              itemSummary: "Cold brew concentrate × 12 ប្រអប់",
              totalLabel: "$129.60",
              secondaryTotalLabel: "531,360 ៛",
              courierLabel: "CE Express · 0% កម្រៃ",
              outcomeSummary: "ធ្វើបច្ចុប្បន្នភាពចំណូល ស្តុក និងសវនកម្មផ្ទាល់។",
            },
          ],
        },
      ],
    },
    coverage: {
      heading: "បង្កើតឡើងសម្រាប់ពាណិជ្ជកម្មកម្ពុជា",
      subtitle:
        "ពីភ្នំពេញដល់កំពត គ្រប់សាខាភ្ជាប់គ្នាតាម Telegram និងអ្នកដឹកជញ្ជូនក្នុងស្រុក។",
      hubsLabel: "មជ្ឈមណ្ឌលសកម្ម",
      merchantsLabel: "ហាងគំរូ",
      checkoutLabel: "ប្រតិបត្តិការ",
      hubs: [
        {
          id: "phnom-penh",
          name: "ភ្នំពេញ",
          coordinates: "11.56°N · 104.93°E",
          specialty: "កាហ្វេ និងលក់រាយ",
          summary: "បញ្ជូនសំបុត្រ Telegram ទៅសាខាជាមួយស្តុកផ្ទាល់។",
          merchants: "Roast & Co. BKK1 · Mekong Bakehouse",
          settlement: "សមកាលកម្មសាខាផ្ទាល់",
        },
        {
          id: "siem-reap",
          name: "សៀមរាប",
          coordinates: "13.36°N · 103.86°E",
          specialty: "សិប្បកម្ម និងបដិសណ្ឋារកិច្ច",
          summary: "Mini App ខ្មែរ និងអង់គ្លេសជួយភ្ញៀវកម្ម៉ង់ក្នុង Telegram។",
          merchants: "Pub Street Roastery · Krama Atelier",
          settlement: "តម្លៃ USD & KHR",
        },
        {
          id: "battambang",
          name: "បាត់ដំបង",
          coordinates: "13.10°N · 103.20°E",
          specialty: "សាខាតាមខេត្ត",
          summary: "សាខាបំពេញការកម្ម៉ង់ ខណៈទីស្នាក់ការគ្រប់គ្រងតម្លៃ និងរបាយការណ៍។",
          merchants: "សាខា Toul Kork Goods",
          settlement: "សិទ្ធិ RBAC សាខា",
        },
        {
          id: "kampot",
          name: "កំពត",
          coordinates: "10.61°N · 104.18°E",
          specialty: "សិប្បកម្ម និងកម្ម៉ង់ទុកមុន",
          summary: "រក្សាស្តុក ១៥ នាទីការពារទំនិញបរិមាណតិចមុនដឹកចេញ។",
          merchants: "Kampot Spice Co.",
          settlement: "រក្សាស្តុក ១៥ នាទី",
        },
        {
          id: "sihanoukville",
          name: "ព្រះសីហនុ",
          coordinates: "10.63°N · 103.52°E",
          specialty: "មកយក និងដឹកកំពង់ផែ",
          summary: "បញ្ជាក់សំបុត្រមកយក និងដឹកជញ្ជូនក្នុងប៉ុន្មានវិនាទី។",
          merchants: "ហាង Telegram តំបន់ឆ្នេរ",
          settlement: "បញ្ជាក់ភ្លាមៗ",
        },
      ],
    },
    pricing: {
      headingLine1: "គម្រោងច្បាស់លាស់",
      headingLine2: "គ្មានកម្រៃតាមការកម្ម៉ង់។",
      subtitle: "រក្សាចំណូល 100% ពីគ្រប់ការលក់នៅគ្រប់គម្រោង។",
      monthly: "ប្រចាំខែ",
      yearly: "ប្រចាំឆ្នាំ",
      saveLabel: "សន្សំ 20%",
      popularBadge: "ពេញនិយម",
      perMonth: "/ ខែ",
      perYearSuffix: "/ឆ្នាំ",
      enterprisePrompt: "ដំណើរការលើសពី ១៥ សាខា?",
      enterpriseCta: "រៀបចំច្រើនសាខា",
      tiers: [
        {
          id: "free",
          name: "ឥតគិតថ្លៃ",
          summary: "ចាប់ផ្តើម Telegram Mini App ពីរភាសាដំបូង។",
          monthlyUsd: 0,
          yearlyUsd: 0,
          yearlyTotalUsd: 0,
          ctaLabel: "ចាប់ផ្តើមឥតគិតថ្លៃ",
          features: [
            "១ សាខា",
            "ផលិតផល ២០ មុខ",
            "បុគ្គលិក ២ នាក់",
            "Mini App ខ្មែរ និងអង់គ្លេស",
          ],
        },
        {
          id: "starter",
          name: "Starter",
          summary: "ប្រតិបត្តិការសាខាតែមួយ ប្រអប់សារ និងស្តុកស្វ័យប្រវត្តិ។",
          monthlyUsd: 15,
          yearlyUsd: 12,
          yearlyTotalUsd: 144,
          ctaLabel: "ជ្រើស Starter",
          features: [
            "១ សាខា",
            "ផលិតផល ១០០ មុខ",
            "បុគ្គលិក ៥ នាក់ · ផ្សព្វផ្សាយ ៥/ខែ",
            "ជូនដំណឹងការកម្ម៉ង់ និងស្តុកស្វ័យប្រវត្តិ",
          ],
        },
        {
          id: "growth",
          name: "Growth",
          summary: "ពង្រីកច្រើនសាខា CRM និងតាមដានកន្ត្រក។",
          monthlyUsd: 39,
          yearlyUsd: 31,
          yearlyTotalUsd: 374,
          recommended: true,
          ctaLabel: "ចាប់ផ្តើម Growth",
          features: [
            "រហូតដល់ ៣ សាខា",
            "ផលិតផល ៥០០ · បុគ្គលិក ១៥ នាក់",
            "ផ្សព្វផ្សាយ ២៥/ខែ · តាមដានកន្ត្រក",
            "ពិន្ទុ គូប៉ុង និងដឹកជញ្ជូន",
          ],
        },
        {
          id: "pro",
          name: "Pro",
          summary: "សវនកម្មពេញលេញ RBAC និងកម្រិតធំ។",
          monthlyUsd: 89,
          yearlyUsd: 71,
          yearlyTotalUsd: 854,
          ctaLabel: "ជ្រើស Pro",
          features: [
            "រហូតដល់ ១៥ សាខា",
            "ផលិតផល ៥,០០០ · បុគ្គលិក ៥០ នាក់",
            "ផ្សព្វផ្សាយ ១០០/ខែ · Webhook អាទិភាព",
            "សវនកម្ម RBAC និងហិរញ្ញវត្ថុពេញលេញ",
          ],
        },
      ],
    },
    faq: {
      headingLine1: "សំណួរញឹកញាប់",
      headingLine2: "ចម្លើយច្បាស់លាស់។",
      items: [
        {
          id: "commission",
          question: "តើ HangBong គិតកម្រៃជើងសារតាមការបញ្ជាទិញទេ?",
          answer:
            "ទេ។ គ្រប់គម្រោងគ្មានកម្រៃជើងសារលើការលក់ទេ—អ្នកបង់តែថ្លៃគម្រោងប្រចាំខែ ឬឆ្នាំប៉ុណ្ណោះ។",
        },
        {
          id: "currencies",
          question: "តើហាងបង្ហាញតម្លៃទាំង USD និង KHR បានទេ?",
          answer:
            "បាន។ កំណត់ USD ឬ KHR ហើយបង្ហាញសរុបទាំងពីរក្នុង Mini App ឆាត និងវិក្កយបត្រ។",
        },
        {
          id: "bilingual",
          question: "តើអតិថិជនប្តូរភាសាខ្មែរ និងអង់គ្លេសបានទេ?",
          answer:
            "បាន។ ឈ្មោះទំនិញ ប្រភេទ ផ្ទាំងទូទាត់ និងសាររហ័សគាំទ្រខ្មែរ និងអង់គ្លេសក្នុង Mini App។",
        },
        {
          id: "channels",
          question: "តើ Telegram, Messenger, Instagram និង WhatsApp ភ្ជាប់ដូចម្តេច?",
          answer:
            "គ្រប់ឆានែលបញ្ជូនមកប្រអប់សារតែមួយ។ បុគ្គលិកមើលប្រវត្តិទិញ ប្រើ /shortcuts និងផ្ញើតំណតាមដានដោយមិនបាច់ប្តូរផ្ទាំង។",
          codeHint: "/track",
        },
        {
          id: "holds",
          question: "តើការរក្សាស្តុកការពារការលក់លើសដូចម្តេច?",
          answer:
            "ការកម្ម៉ង់កក់ស្តុក SKU រយៈពេល ១៥ នាទី។ កន្ត្រកបោះបង់ ឬផុតកំណត់ដោះលែងស្តុកស្វ័យប្រវត្តិ។",
        },
        {
          id: "rbac",
          question: "តើសាខានីមួយៗកំណត់សិទ្ធិបុគ្គលិកផ្សេងគ្នាបានទេ?",
          answer:
            "បាន។ កំណត់តួនាទីម្ចាស់ អ្នកគ្រប់គ្រង ឬអ្នកគិតលុយ ដើម្បីឃើញតែសាខារបស់ខ្លួន។",
        },
        {
          id: "couriers",
          question: "តើមានក្រុមហ៊ុនដឹកជញ្ជូនកម្ពុជាណាខ្លះភ្ជាប់ស្រាប់?",
          answer:
            "មាន J&T Express, Vireak Buntham, GrabExpress, CE Express, Kerry Express និង Cambodia Post ជាមួយតំណតាមដានផ្ទាល់។",
        },
        {
          id: "free-tier",
          question: "តើចាប់ផ្តើមឥតគិតថ្លៃបានទេ?",
          answer:
            "បាន។ ចាប់ផ្តើមគម្រោងឥតគិតថ្លៃជាមួយ ១ សាខា ២០ មុខទំនិញ បុគ្គលិក ២ នាក់ និង Mini App ពីរភាសា។",
        },
      ],
    },
    footer: {
      pillLead: "ចាប់ផ្តើមឥតគិតថ្លៃ",
      pillTrail: "0% កម្រៃតាមការកម្ម៉ង់",
      headingLine1: "ចាប់ផ្តើមជាមួយ HangBong",
      headingLine2: "បើកដំណើរការក្នុងប៉ុន្មាននាទី។",
      subtitle:
        "ភ្ជាប់បូត Telegram បញ្ចូលទំនិញពីរភាសា និងដឹកជញ្ជូនពីគ្រប់សាខា។",
      emailPlaceholder: "you@store.com",
      emailLabel: "អ៊ីមែលការងារ",
      submitCta: "ចាប់ផ្តើម",
      tagline:
        "ហាង Telegram Mini App និងប្រព័ន្ធការបញ្ជាទិញសម្រាប់អាជីវកម្មនៅកម្ពុជា។",
      copyright: "រក្សាសិទ្ធិ 2026 HangBong។",
      privacy: "ឯកជនភាព",
      terms: "លក្ខខណ្ឌ",
      signIn: "ចូលប្រើ",
      columns: [
        {
          title: "ប្រព័ន្ធ",
          links: [
            { label: "លំហូរ", href: "#demo" },
            { label: "មុខងារ", href: "#features" },
            { label: "ឆានែល", href: "#channels" },
            { label: "តំបន់សេវា", href: "#coverage" },
            { label: "តម្លៃ", href: "#pricing" },
          ],
        },
        {
          title: "អាជីវករ",
          links: [
            { label: "រៀបចំហាង", href: "/onboarding" },
            { label: "ផ្ទាំងគ្រប់គ្រង", href: "/dashboard" },
            { label: "ចូលប្រើ", href: "/login" },
            { label: "បង្កើតគណនី", href: "/signup" },
          ],
        },
        {
          title: "ច្បាប់",
          links: [
            { label: "ឯកជនភាព", href: "/privacy" },
            { label: "លក្ខខណ្ឌ", href: "/terms" },
            { label: "កំណត់ពាក្យសម្ងាត់", href: "/forgot-password" },
          ],
        },
      ],
    },
  },
}
