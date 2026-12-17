import type {
  BotMenuAction,
  BusinessType,
  SubscriptionPlanDto,
} from "@hangbong/contracts"

import { resolveStorefrontUrlPrefix } from "@/lib/app-url"
import type { Locale } from "@/lib/hangbong-types"

export type PlatformChoiceId = "telegram_chat_shop" | "storefront_pos"

export type BusinessChoiceId = BusinessType | "other"

export interface BotFeatureOption {
  id: string
  action?: BotMenuAction
  label: string
  labelKm: string
  menuLabel: string
}

export const BOT_FEATURE_OPTIONS: readonly BotFeatureOption[] = [
  {
    id: "catalog",
    action: "catalog",
    label: "Product catalog",
    labelKm: "កាតាឡុកទំនិញ",
    menuLabel: "Browse products",
  },
  {
    id: "miniapp",
    action: "miniapp",
    label: "Mini App shop",
    labelKm: "ហាង Mini App",
    menuLabel: "Open shop",
  },
  {
    id: "orders",
    action: "orders",
    label: "Order history",
    labelKm: "ប្រវត្តិការបញ្ជាទិញ",
    menuLabel: "Order history",
  },
  {
    id: "support",
    action: "support",
    label: "Support chat",
    labelKm: "ជំនួយអតិថិជន",
    menuLabel: "Support",
  },
  {
    id: "reply",
    action: "reply",
    label: "Store hours reply",
    labelKm: "ឆ្លើយតបម៉ោងបើក",
    menuLabel: "Store hours",
  },
  {
    id: "url",
    action: "url",
    label: "Location link",
    labelKm: "តំណទីតាំងហាង",
    menuLabel: "Location map",
  },
  {
    id: "profile",
    action: "profile",
    label: "Customer profile",
    labelKm: "ព័ត៌មានអតិថិជន",
    menuLabel: "Profile",
  },
  {
    id: "language",
    action: "language",
    label: "Khmer / EN switch",
    labelKm: "ប្តូរភាសាខ្មែរ/អង់គ្លេស",
    menuLabel: "Language",
  },
  {
    id: "khqr_checkout",
    label: "KHQR checkout",
    labelKm: "ទូទាត់តាម KHQR",
    menuLabel: "KHQR checkout",
  },
  {
    id: "order_alerts",
    label: "Order alerts",
    labelKm: "ការជូនដំណឹងការបញ្ជាទិញ",
    menuLabel: "Order alerts",
  },
] as const

export const FALLBACK_ONBOARDING_PLANS: readonly SubscriptionPlanDto[] = [
  {
    code: "free",
    name: "Free",
    tagline: "Get started with manual QR payments and up to 20 products.",
    monthlyPriceUsdMinor: 0,
    yearlyPriceUsdMinor: 0,
    maxStores: 1,
    maxProducts: 20,
    maxStaff: 2,
    maxBroadcastsPerMonth: 0,
    maxMediaStorageMb: 100,
    maxMediaAssets: 50,
    khqrTier: "tier1",
    walletEnabled: true,
    features: [
      "1 store & Telegram bot",
      "Up to 20 products & 2 staff seats",
      "Manual QR & static KHQR payments",
      "Shared customer inbox",
    ],
    active: true,
    sortOrder: 0,
  },
  {
    code: "starter",
    name: "Starter",
    tagline: "Single store with reusable bank QRs, ABA PayWay, and shared inbox.",
    monthlyPriceUsdMinor: 1500,
    yearlyPriceUsdMinor: 14400,
    maxStores: 1,
    maxProducts: 100,
    maxStaff: 5,
    maxBroadcastsPerMonth: 5,
    maxMediaStorageMb: 500,
    maxMediaAssets: 300,
    khqrTier: "tier1",
    walletEnabled: true,
    features: [
      "1 store & Telegram/Messenger inbox",
      "Up to 100 products & 5 staff seats",
      "Reusable bank QR accounts & slip checks",
      "Delivery providers & counter POS",
    ],
    active: true,
    sortOrder: 1,
  },
  {
    code: "growth",
    name: "Growth",
    tagline: "Growing merchant with higher catalog, staff limits, and broadcasts.",
    monthlyPriceUsdMinor: 3900,
    yearlyPriceUsdMinor: 37400,
    maxStores: 3,
    maxProducts: 500,
    maxStaff: 15,
    maxBroadcastsPerMonth: 25,
    maxMediaStorageMb: 2048,
    maxMediaAssets: 2000,
    khqrTier: "tier2",
    walletEnabled: true,
    features: [
      "Up to 3 stores & 15 staff per store",
      "Up to 500 products per store",
      "Tier 2 dynamic KHQR & ABA PayWay",
      "25 monthly broadcasts & finance exports",
    ],
    active: true,
    sortOrder: 2,
  },
  {
    code: "pro",
    name: "Pro",
    tagline: "High-volume multi-branch retail with maximum limits and priority tools.",
    monthlyPriceUsdMinor: 8900,
    yearlyPriceUsdMinor: 85400,
    maxStores: 15,
    maxProducts: 5000,
    maxStaff: 50,
    maxBroadcastsPerMonth: 100,
    maxMediaStorageMb: 10240,
    maxMediaAssets: 10000,
    khqrTier: "tier2",
    walletEnabled: true,
    features: [
      "Up to 15 stores & 50 staff per store",
      "Up to 5,000 products per store",
      "Tier 2 dynamic KHQR, PayWay & manual QRs",
      "100 monthly broadcasts & audit history",
    ],
    active: true,
    sortOrder: 3,
  },
]

export interface OnboardingCopy {
  common: {
    continue: string
    skip: string
    back: string
    optional: string
    logout: string
    backToDashboard: string
  }
  password: {
    lead: string
    headingLine1: string
    headingLine2: string
    emailLabel: string
    emailPlaceholder: string
    sendCode: string
    resendCode: string
    changeEmail: string
    codeLabel: string
    verifyEmail: string
    passwordLabel: string
    passwordHint: string
    confirmPasswordLabel: string
    saveAction: string
    errors: {
      emailInvalid: string
      codeInvalid: string
      passwordShort: string
      passwordMismatch: string
    }
  }
  platform: {
    heading: string
    note: string
    telegramTitle: string
    telegramDescription: string
    storefrontTitle: string
    storefrontDescription: string
  }
  store: {
    headingLine1: string
    headingLine2: string
    storeNameLabel: string
    storeNamePlaceholder: string
    currencyLabel: string
    languageLabel: string
    slugLabel: string
    slugPrefix: string
    locationLabel: string
    locationPlaceholder: string
    seedCategoriesLabel: string
    errors: {
      storeNameRequired: string
      slugInvalid: string
    }
  }
  businessType: {
    lead: string
    headingLine1: string
    headingLine2: string
    selectOne: string
    otherLabel: string
  }
  bot: {
    lead: string
    headingLine1: string
    headingLine2: string
    selectAll: string
    tokenLabel: string
    tokenPlaceholder: string
    tokenHint: string
    connectAction: string
    connectedBadge: string
    errors: {
      tokenInvalid: string
    }
  }
  plans: {
    heading: string
    subtitle: string
    monthly: string
    yearly: string
    savePercent: (pct: number) => string
    mostPopular: string
    currentTag: string
    selectPlan: string
    perMonth: string
    perYear: string
    bannerLine1: string
    bannerLine2: string
    exploreAll: string
    nextPlansLabel: string
    prevPlansLabel: string
  }
}

export const ONBOARDING_COPY: Record<Locale, OnboardingCopy> = {
  en: {
    common: {
      continue: "Continue",
      skip: "Skip",
      back: "Back",
      optional: "Optional",
      logout: "Log out",
      backToDashboard: "Back to dashboard",
    },
    password: {
      lead: "Account security",
      headingLine1: "Create your",
      headingLine2: "account password",
      emailLabel: "Email address",
      emailPlaceholder: "merchant@shop.com",
      sendCode: "Send verification code",
      resendCode: "Resend code",
      changeEmail: "Change email",
      codeLabel: "Verification code",
      verifyEmail: "Verify email",
      passwordLabel: "Password",
      passwordHint: "At least 10 characters.",
      confirmPasswordLabel: "Confirm password",
      saveAction: "Save password & continue",
      errors: {
        emailInvalid: "Enter a valid email address.",
        codeInvalid: "Enter the 6-digit verification code.",
        passwordShort: "Password must be at least 10 characters.",
        passwordMismatch: "Passwords do not match.",
      },
    },
    platform: {
      heading: "Choose how you want to sell",
      note: "Start with one selling channel. You can enable the other anytime in store settings.",
      telegramTitle: "Telegram chat shop",
      telegramDescription:
        "Sell directly inside Telegram with a Mini App menu, catalog chat, and instant KHQR.",
      storefrontTitle: "Storefront & POS",
      storefrontDescription:
        "Run a web storefront link, counter POS orders, and receipt printing from one workspace.",
    },
    store: {
      headingLine1: "Setup store",
      headingLine2: "Name and currency",
      storeNameLabel: "Store name",
      storeNamePlaceholder: "Roast & Co. Coffee",
      currencyLabel: "Primary currency",
      languageLabel: "Workspace language",
      slugLabel: "Storefront link",
      slugPrefix: resolveStorefrontUrlPrefix(),
      locationLabel: "City or province",
      locationPlaceholder: "Phnom Penh",
      seedCategoriesLabel:
        "Create starter product categories automatically based on my business type",
      errors: {
        storeNameRequired: "Enter your store name.",
        slugInvalid: "Use at least 3 lowercase letters, numbers, or hyphens.",
      },
    },
    businessType: {
      lead: "Your catalog",
      headingLine1: "What does your",
      headingLine2: "store sell?",
      selectOne: "Select one",
      otherLabel: "Other / custom catalog",
    },
    bot: {
      lead: "Setup bot",
      headingLine1: "Choose your Telegram",
      headingLine2: "bot features",
      selectAll: "Select all that apply",
      tokenLabel: "@BotFather token",
      tokenPlaceholder: "123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxx",
      tokenHint: "Paste a token to bind your bot now, or skip and connect later.",
      connectAction: "Connect bot",
      connectedBadge: "Connected",
      errors: {
        tokenInvalid:
          "Paste a valid @BotFather token (for example 7124890123:AAH...).",
      },
    },
    plans: {
      heading: "Choose a plan",
      subtitle: "Start free and upgrade anytime as your orders grow.",
      monthly: "Monthly",
      yearly: "Yearly",
      savePercent: (pct) => `Save ${pct}%`,
      mostPopular: "Most popular",
      currentTag: "Starter tier",
      selectPlan: "Select plan",
      perMonth: "/mo",
      perYear: "/yr",
      bannerLine1: "Need multi-branch rollout or custom KHQR verification limits?",
      bannerLine2:
        "Start on Free today and switch plans or billing cycles anytime from Settings → Billing.",
      exploreAll: "Explore all plans",
      nextPlansLabel: "Show higher plans",
      prevPlansLabel: "Show starter plans",
    },
  },
  km: {
    common: {
      continue: "បន្ត",
      skip: "រំលង",
      back: "ថយក្រោយ",
      optional: "ស្រេចចិត្ត",
      logout: "ចាកចេញ",
      backToDashboard: "ត្រឡប់ទៅផ្ទាំងគ្រប់គ្រង",
    },
    password: {
      lead: "សុវត្ថិភាពគណនី",
      headingLine1: "បង្កើតពាក្យសម្ងាត់",
      headingLine2: "គណនីរបស់អ្នក",
      emailLabel: "អាសយដ្ឋានអ៊ីមែល",
      emailPlaceholder: "merchant@shop.com",
      sendCode: "ផ្ញើកូដផ្ទៀងផ្ទាត់",
      resendCode: "ផ្ញើកូដម្តងទៀត",
      changeEmail: "ប្តូរអ៊ីមែល",
      codeLabel: "កូដផ្ទៀងផ្ទាត់",
      verifyEmail: "ផ្ទៀងផ្ទាត់អ៊ីមែល",
      passwordLabel: "ពាក្យសម្ងាត់",
      passwordHint: "យ៉ាងតិច ១០ តួអក្សរ។",
      confirmPasswordLabel: "បញ្ជាក់ពាក្យសម្ងាត់",
      saveAction: "រក្សាទុក និងបន្ត",
      errors: {
        emailInvalid: "សូមបញ្ចូលអាសយដ្ឋានអ៊ីមែលត្រឹមត្រូវ។",
        codeInvalid: "សូមបញ្ចូលកូដ ៦ ខ្ទង់។",
        passwordShort: "ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ១០ តួអក្សរ។",
        passwordMismatch: "ពាក្យសម្ងាត់ទាំងពីរមិនដូចគ្នាទេ។",
      },
    },
    platform: {
      heading: "ជ្រើសរើសរបៀបលក់របស់អ្នក",
      note: "ចាប់ផ្តើមជាមួយបណ្តាញលក់មួយសិន។ អ្នកអាចបើកបណ្តាញផ្សេងទៀតគ្រប់ពេលក្នុងការកំណត់។",
      telegramTitle: "ហាងឆាត Telegram",
      telegramDescription:
        "លក់ដោយផ្ទាល់ក្នុង Telegram ជាមួយ Mini App កាតាឡុកទំនិញ និង KHQR ភ្លាមៗ។",
      storefrontTitle: "គេហទំព័រ និង POS",
      storefrontDescription:
        "គ្រប់គ្រងតំណហាងអនឡាញ ការបញ្ជាទិញនៅតុ POS និងការបោះពុម្ពវិក្កយបត្រក្នុងកន្លែងតែមួយ។",
    },
    store: {
      headingLine1: "រៀបចំហាង",
      headingLine2: "ឈ្មោះ និងរូបិយប័ណ្ណ",
      storeNameLabel: "ឈ្មោះហាង",
      storeNamePlaceholder: "Roast & Co. Coffee",
      currencyLabel: "រូបិយប័ណ្ណគោល",
      languageLabel: "ភាសាកម្មវិធី",
      slugLabel: "តំណភ្ជាប់ហាង",
      slugPrefix: resolveStorefrontUrlPrefix(),
      locationLabel: "ទីក្រុង ឬខេត្ត",
      locationPlaceholder: "ភ្នំពេញ",
      seedCategoriesLabel:
        "បង្កើតប្រភេទទំនិញដំបូងដោយស្វ័យប្រវត្តិតាមប្រភេទអាជីវកម្មរបស់ខ្ញុំ",
      errors: {
        storeNameRequired: "សូមបញ្ចូលឈ្មោះហាងរបស់អ្នក។",
        slugInvalid: "សូមប្រើអក្សរតូច លេខ ឬសញ្ញាដកយ៉ាងតិច ៣ តួអក្សរ។",
      },
    },
    businessType: {
      lead: "កាតាឡុករបស់អ្នក",
      headingLine1: "តើហាងរបស់អ្នក",
      headingLine2: "លក់អ្វីខ្លះ?",
      selectOne: "ជ្រើសរើសមួយ",
      otherLabel: "ផ្សេងៗ / កាតាឡុកផ្ទាល់ខ្លួន",
    },
    bot: {
      lead: "រៀបចំ Bot",
      headingLine1: "ជ្រើសរើសមុខងារ",
      headingLine2: "Telegram Bot របស់អ្នក",
      selectAll: "ជ្រើសរើសទាំងអស់ដែលត្រូវការ",
      tokenLabel: "Bot token ពី @BotFather",
      tokenPlaceholder: "123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxx",
      tokenHint: "បិទភ្ជាប់ token ដើម្បីភ្ជាប់ bot ឥឡូវនេះ ឬរំលងដើម្បីភ្ជាប់ពេលក្រោយ។",
      connectAction: "ភ្ជាប់ bot",
      connectedBadge: "បានភ្ជាប់",
      errors: {
        tokenInvalid:
          "សូមបញ្ចូល @BotFather token ត្រឹមត្រូវ (ឧ. 7124890123:AAH...)។",
      },
    },
    plans: {
      heading: "ជ្រើសរើសកញ្ចប់សេវាកម្ម",
      subtitle: "ចាប់ផ្តើមដោយឥតគិតថ្លៃ ហើយដំឡើងកញ្ចប់គ្រប់ពេលដែលហាងរីកចម្រើន។",
      monthly: "ប្រចាំខែ",
      yearly: "ប្រចាំឆ្នាំ",
      savePercent: (pct) => `សន្សំ ${pct}%`,
      mostPopular: "ពេញនិយមបំផុត",
      currentTag: "កញ្ចប់ចាប់ផ្តើម",
      selectPlan: "ជ្រើសរើសកញ្ចប់",
      perMonth: "/ខែ",
      perYear: "/ឆ្នាំ",
      bannerLine1: "ត្រូវការហាងច្រើនសាខា ឬកម្រិត KHQR ពិសេសមែនទេ?",
      bannerLine2:
        "ចាប់ផ្តើមដោយឥតគិតថ្លៃថ្ងៃនេះ ហើយប្តូរកញ្ចប់គ្រប់ពេលនៅ ការកំណត់ → ការទូទាត់។",
      exploreAll: "មើលកញ្ចប់ទាំងអស់",
      nextPlansLabel: "មើលកញ្ចប់ខ្ពស់ជាងនេះ",
      prevPlansLabel: "មើលកញ្ចប់ដំបូង",
    },
  },
}
