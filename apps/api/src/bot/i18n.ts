import {
  isDeprecatedBotMenuAction,
  type BotMenuAction,
  type BotMenuItem,
  type BotUiConfig,
} from "@hangbong/contracts"

import type { BotLanguage } from "./state-pure.js"

export type BuiltinBotMenuAction = Exclude<BotMenuAction, "reply" | "url">

const ACTION_KM_LABELS: Record<BuiltinBotMenuAction, string> = {
  catalog: "🛒 ទំនិញ",
  wallet: "💼 បញ្ចូលទឹកប្រាក់",
  profile: "👤 គណនី",
  orders: "📦 ប្រវត្តិបញ្ជាទិញ",
  language: "🌐 ភាសា",
  transactions: "📜 ប្រតិបត្តិការ",
  keys: "🔑 កូដរបស់ខ្ញុំ",
  support: "💬 ជំនួយ",
  miniapp: "🛍 បើកហាង",
}

const ACTION_EN_LABELS: Record<BuiltinBotMenuAction, string> = {
  catalog: "🛒 Products",
  wallet: "💼 Add Funds",
  profile: "👤 Profile",
  orders: "📦 Order History",
  language: "🌐 Language",
  transactions: "📜 History",
  keys: "🔑 My Keys",
  support: "💬 Support",
  miniapp: "🛍 Open Shop",
}

const KHMER_CHAR_RE = /[\u1780-\u17FF]/

export function resolveBotLocale(
  config: BotUiConfig,
  screen?: { language?: BotLanguage | null } | null,
  customerLanguageCode?: string | null
): BotLanguage {
  if (screen?.language === "en" || screen?.language === "km") {
    return screen.language
  }
  if (config.language === "km") return "km"
  if (
    config.language === "both" &&
    customerLanguageCode?.toLowerCase().startsWith("km")
  ) {
    return "km"
  }
  return "en"
}

export function localizedName(
  item: { name: string; nameKm?: string | null },
  locale: BotLanguage
): string {
  if (locale === "km") {
    const km = item.nameKm?.trim()
    if (km) return km
  }
  return item.name
}

export function localizedPersistentLabel(
  item: Pick<BotMenuItem, "label" | "action">,
  locale: BotLanguage
): string {
  if (item.action === "reply" || item.action === "url") {
    return item.label
  }
  if (locale === "km") {
    return KHMER_CHAR_RE.test(item.label)
      ? item.label
      : ACTION_KM_LABELS[item.action]
  }
  return item.label
}

function stripLeadingEmoji(label: string): string {
  return (
    label.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D]+\s*/u, "").trim() ||
    label
  )
}

export function resolvePersistentMenuItemFromText(
  config: BotUiConfig,
  rawText: string
): BotMenuItem | null {
  const normalized = rawText.trim()
  if (!normalized) return null
  const normalizedLower = normalized.toLowerCase()
  const stripped = stripLeadingEmoji(normalized)
  const strippedLower = stripped.toLowerCase()

  for (const item of config.persistentMenu) {
    if (isDeprecatedBotMenuAction(item.action)) continue
    const itemLabel = item.label.trim()
    const itemStripped = stripLeadingEmoji(itemLabel)
    if (
      itemLabel.toLowerCase() === normalizedLower ||
      itemStripped.toLowerCase() === strippedLower
    ) {
      return item
    }
  }

  for (const item of config.persistentMenu) {
    if (
      isDeprecatedBotMenuAction(item.action) ||
      item.action === "reply" ||
      item.action === "url"
    ) {
      continue
    }
    if (
      ACTION_KM_LABELS[item.action] === normalized ||
      stripLeadingEmoji(ACTION_KM_LABELS[item.action]) === stripped ||
      ACTION_EN_LABELS[item.action].toLowerCase() === normalizedLower ||
      stripLeadingEmoji(ACTION_EN_LABELS[item.action]).toLowerCase() === strippedLower
    ) {
      return item
    }
  }

  for (const [action, kmLabel] of Object.entries(ACTION_KM_LABELS) as Array<
    [BuiltinBotMenuAction, string]
  >) {
    if (isDeprecatedBotMenuAction(action)) continue
    if (
      kmLabel === normalized ||
      stripLeadingEmoji(kmLabel) === stripped ||
      ACTION_EN_LABELS[action].toLowerCase() === normalizedLower ||
      stripLeadingEmoji(ACTION_EN_LABELS[action]).toLowerCase() === strippedLower
    ) {
      return { label: normalized, action }
    }
  }

  return null
}

export function resolvePersistentActionFromText(
  config: BotUiConfig,
  rawText: string
): BotMenuAction | null {
  return resolvePersistentMenuItemFromText(config, rawText)?.action ?? null
}

export type BotCopy = {
  menuButton: string
  backButton: string
  shopButton: string
  welcomeHeading: string
  accountInfo: string
  features: string
  availableProducts: string
  chooseOption: string
  refresh: string
  imageView: string
  listView: string
  viewCart: string
  addToCart: string
  payWithWallet: string
  payWithKhqr: string
  clearSearch: string
  searchAgain: string
  searchProducts: string
  showAllProducts: string
  showAllCategories: string
  allCategories: string
  viewOptions: string
  viewDetails: string
  outOfStock: string
  onlyLeft: (qty: number) => string
  inStock: (qty: number) => string
  prevButton: string
  nextButton: string
  pageLabel: string
  qtyLabel: string
  noResultsFor: (q: string) => string
  noResultsHint: string
  noProductsYet: string
  productUnlisted: string
  adjustQtyPrompt: string
  searchHeading: string
  searchPrompt: string
  profileStatus: string
  productView: string
  profileThanks: string
  addFunds: string
  orderHistory: string
  languageTitle: string
  languagePrompt: string
  languageCurrent: string
  languageSwitched: string
  selectGateway: string
  enterKhqrAmount: string
  minMaxDeposit: (min: string, max: string) => string
  generatingKhqr: string
  khqrProcessing: string
  khqrCaptionLine: (amount: string) => string
  khqrOnce: string
  sendSlip: string
  checkPayment: string
  cancelOrder: string
  history: string
  walletButton: string
  ordersButton: string
  keysButton: string
  yourOrders: string
  noOrders: string
  walletHistory: string
  noWalletTx: string
  deliveredKeys: string
  noKeys: string
  yourCart: string
  emptyCart: string
  browseShop: string
  searchButton: string
  keepShopping: string
  clearCart: string
  subtotal: string
  delivery: string
  free: string
  total: string
  walletBalance: string
  cartAdjusted: string
  supportTitle: string
  supportDefault: string
  supportAiHint: string
  askAiButton: string
  talkToHumanButton: string
  endAiChatButton: string
  aiSupportPrompt: string
  aiSupportEnded: string
  humanHandoverConfirmed: string
  aiSupportUnavailable: string
  directContact: string
  notEnoughWalletTitle: string
  payKhqrShort: string
  payCashOnDelivery: string
  khqrUnavailable: string
  topUpUnavailable: string
  noPaymentMethod: string
  paymentFailed: string
  topUpWallet: string
  productsLabel: string
  addFundsLabel: string
  profileLabel: string
  ordersLabel: string
  languageLabel: string
  supportLabel: string
  interfaceSynced: string
}

const EN_COPY: BotCopy = {
  menuButton: "🏠 Menu",
  backButton: "◀ Back",
  shopButton: "🛍 Shop",
  welcomeHeading: "Welcome to",
  accountInfo: "Account Info",
  features: "Features",
  availableProducts: "Available Products",
  chooseOption: "👇 CHOOSE AN OPTION BELOW TO BUY:",
  refresh: "🔄 Refresh",
  imageView: "🖼 Image view",
  listView: "📋 List view",
  viewCart: "🛒 View cart",
  addToCart: "🛒 Add to cart",
  payWithWallet: "👛 Pay with Wallet",
  payWithKhqr: "💳 Pay with KHQR",
  clearSearch: "✖ Clear search",
  searchAgain: "🔍 Search again",
  searchProducts: "🔍 Search products",
  showAllProducts: "🛍 Show all products",
  showAllCategories: "🏷 Show all categories",
  allCategories: "All",
  viewOptions: "🔎 View options",
  viewDetails: "🔎 View details",
  outOfStock: "❌ Out of stock",
  onlyLeft: (qty) => `Only ${qty} left`,
  inStock: (qty) => `${qty} in stock`,
  prevButton: "◀ Prev",
  nextButton: "Next ▶",
  pageLabel: "Page",
  qtyLabel: "Qty",
  noResultsFor: (q) => `No results for "${q}"`,
  noResultsHint:
    "Try another keyword, clear the search, or browse a category below.",
  noProductsYet: "No published products in this view yet.",
  productUnlisted: "That product is no longer listed.",
  adjustQtyPrompt: "adjust quantity and checkout below:",
  searchHeading: "Search",
  searchPrompt:
    "Send a product name, keyword, or SKU in this chat — or pick a category below.",
  profileStatus: "PROFILE STATUS",
  productView: "Product View",
  profileThanks: "🙏 Thank you for being with us!",
  addFunds: "💼 Add funds",
  orderHistory: "📦 Order history",
  languageTitle: "Language Settings",
  languagePrompt: "Choose your preferred chat language:",
  languageCurrent: "Current language",
  languageSwitched: "✅ Language updated to English.",
  selectGateway:
    "Please select your preferred payment gateway below to recharge your balance.",
  enterKhqrAmount: "Enter the amount you want to deposit via KHQR",
  minMaxDeposit: (min, max) =>
    `Minimum Deposit: <b>${min}</b> | Maximum Deposit: <b>${max}</b>`,
  generatingKhqr: "⏳ Generating your secure KHQR Code... Please wait.",
  khqrProcessing: "KHQR PROCESSING PAYMENT",
  khqrCaptionLine: (amount) =>
    `Please send the exact amount (<b>${amount}</b>) using the store KHQR above.`,
  khqrOnce: "One QR Code can only be paid once.",
  sendSlip: "📎 Send transfer slip",
  checkPayment: "🔄 Check payment",
  cancelOrder: "❌ Cancel order",
  history: "📜 History",
  walletButton: "💼 Wallet",
  ordersButton: "📦 Orders",
  keysButton: "🔑 My keys",
  yourOrders: "📦 Your Orders",
  noOrders: "You have no orders yet. Browse the shop to place your first order.",
  walletHistory: "📜 Wallet History",
  noWalletTx: "No wallet transactions yet.",
  deliveredKeys: "🔑 Delivered Keys",
  noKeys: "No delivered keys yet.",
  yourCart: "🛒 Your Cart",
  emptyCart: "Your cart is empty. Browse products or type a keyword to search.",
  browseShop: "🛍 Browse shop",
  searchButton: "🔍 Search",
  keepShopping: "🛍 Keep shopping",
  clearCart: "🗑 Clear cart",
  subtotal: "Subtotal",
  delivery: "Delivery",
  free: "Free",
  total: "Total",
  walletBalance: "Wallet balance",
  cartAdjusted: "Some unavailable items were adjusted to live stock.",
  supportTitle: "💬 Support",
  supportDefault: "Send a message here and the store will reply in this chat.",
  supportAiHint:
    "Choose AI assistant for instant answers, or talk directly with our staff.",
  askAiButton: "💬 Ask AI assistant",
  talkToHumanButton: "👤 Talk to human",
  endAiChatButton: "✖ End AI chat",
  aiSupportPrompt:
    "You are now chatting with our AI assistant. Ask your question about products, pricing, delivery, or store policy below. Tap \"End AI chat\" or \"Talk to human\" anytime (auto-ends after 15 min of inactivity).",
  aiSupportEnded:
    "AI chat ended. Send /support anytime if you want to chat with AI again.",
  humanHandoverConfirmed:
    "Connected to our team. A staff member has been notified and will reply to you here shortly.",
  aiSupportUnavailable:
    "AI assistant is currently unavailable or reached its daily limit. Our staff can help you here.",
  directContact: "Direct contact",
  notEnoughWalletTitle: "Not enough wallet balance",
  payKhqrShort: "💳 Pay with KHQR",
  payCashOnDelivery: "💵 Cash on Delivery",
  khqrUnavailable: "KHQR isn't available at this shop right now.",
  topUpUnavailable: "Wallet top-up isn't available at this shop right now.",
  noPaymentMethod:
    "This shop can't take payment right now. Your cart is saved. Please contact the shop to finish your order.",
  paymentFailed: "Payment didn't go through. Please try again.",
  topUpWallet: "💼 Top up wallet",
  productsLabel: "Products",
  addFundsLabel: "Add Funds",
  profileLabel: "Profile",
  ordersLabel: "Order History",
  languageLabel: "Language",
  supportLabel: "Support",
  interfaceSynced: "⚡ Interface Synchronized.",
}

const KM_COPY: BotCopy = {
  menuButton: "🏠 ម៉ឺនុយ",
  backButton: "◀ ត្រឡប់ក្រោយ",
  shopButton: "🛍 ទំនិញ",
  welcomeHeading: "សូមស្វាគមន៍មកកាន់",
  accountInfo: "ព័ត៌មានគណនី",
  features: "មុខងារ",
  availableProducts: "ទំនិញដែលមាន",
  chooseOption: "👇 សូមជ្រើសរើសទំនិញខាងក្រោមដើម្បីទិញ៖",
  refresh: "🔄 ធ្វើបច្ចុប្បន្នភាព",
  imageView: "🖼 មើលជារូបភាព",
  listView: "📋 មើលជាបញ្ជី",
  viewCart: "🛒 មើលកន្ត្រក",
  addToCart: "🛒 ដាក់ចូលកន្ត្រក",
  payWithWallet: "👛 បង់តាមកាបូប",
  payWithKhqr: "💳 បង់តាម KHQR",
  clearSearch: "✖ សម្អាតការស្វែងរក",
  searchAgain: "🔍 ស្វែងរកម្តងទៀត",
  searchProducts: "🔍 ស្វែងរកទំនិញ",
  showAllProducts: "🛍 បង្ហាញទំនិញទាំងអស់",
  showAllCategories: "🏷 បង្ហាញប្រភេទទាំងអស់",
  allCategories: "ទាំងអស់",
  viewOptions: "🔎 មើលជម្រើស",
  viewDetails: "🔎 មើលព័ត៌មាន",
  outOfStock: "❌ អស់ស្តុក",
  onlyLeft: (qty) => `នៅសល់តែ ${qty}`,
  inStock: (qty) => `មានស្តុក ${qty}`,
  prevButton: "◀ មុន",
  nextButton: "បន្ទាប់ ▶",
  pageLabel: "ទំព័រ",
  qtyLabel: "ចំនួន",
  noResultsFor: (q) => `រកមិនឃើញលទ្ធផលសម្រាប់ "${q}"`,
  noResultsHint:
    "សូមសាកល្បងពាក្យផ្សេង សម្អាតការស្វែងរក ឬជ្រើសរើសប្រភេទទំនិញខាងក្រោម។",
  noProductsYet: "មិនទាន់មានទំនិញនៅក្នុងផ្នែកនេះនៅឡើយទេ។",
  productUnlisted: "ទំនិញនេះលែងមាននៅក្នុងបញ្ជីហើយ។",
  adjustQtyPrompt: "កែសម្រួលចំនួន និងទូទាត់ខាងក្រោម៖",
  searchHeading: "ស្វែងរក",
  searchPrompt:
    "សូមផ្ញើឈ្មោះទំនិញ ពាក្យគន្លឹះ ឬ SKU ក្នុងឆាតនេះ — ឬជ្រើសរើសប្រភេទខាងក្រោម។",
  profileStatus: "ស្ថានភាពគណនី",
  productView: "ទម្រង់បង្ហាញទំនិញ",
  profileThanks: "🙏 សូមអរគុណដែលបានប្រើប្រាស់សេវាកម្មរបស់យើង!",
  addFunds: "💼 បញ្ចូលទឹកប្រាក់",
  orderHistory: "📦 ប្រវត្តិបញ្ជាទិញ",
  languageTitle: "ការកំណត់ភាសា",
  languagePrompt: "សូមជ្រើសរើសភាសាដែលអ្នកចង់ប្រើ៖",
  languageCurrent: "ភាសាបច្ចុប្បន្ន",
  languageSwitched: "✅ បានប្តូរភាសាទៅជា ភាសាខ្មែរ។",
  selectGateway: "សូមជ្រើសរើសវិធីបង់ប្រាក់ខាងក្រោមដើម្បីបញ្ចូលទឹកប្រាក់៖",
  enterKhqrAmount: "សូមបញ្ចូលចំនួនទឹកប្រាក់ដែលអ្នកចង់ដាក់តាម KHQR",
  minMaxDeposit: (min, max) =>
    `ដាក់ប្រាក់អប្បបរមា៖ <b>${min}</b> | អតិបរមា៖ <b>${max}</b>`,
  generatingKhqr: "⏳ កំពុងបង្កើត KHQR... សូមរង់ចាំបន្តិច។",
  khqrProcessing: "កំពុងរង់ចាំការទូទាត់ KHQR",
  khqrCaptionLine: (amount) =>
    `សូមផ្ទេរប្រាក់ចំនួន <b>${amount}</b> តាម KHQR ខាងលើ។`,
  khqrOnce: "កូដ QR មួយអាចបង់បានតែម្តងប៉ុណ្ណោះ។",
  sendSlip: "📎 ផ្ញើវិក្កយបត្រ",
  checkPayment: "🔄 ពិនិត្យការទូទាត់",
  cancelOrder: "❌ បោះបង់ការបញ្ជាទិញ",
  history: "📜 ប្រវត្តិ",
  walletButton: "💼 កាបូប",
  ordersButton: "📦 ការបញ្ជាទិញ",
  keysButton: "🔑 កូដរបស់ខ្ញុំ",
  yourOrders: "📦 ការបញ្ជាទិញរបស់អ្នក",
  noOrders: "អ្នកមិនទាន់មានការបញ្ជាទិញនៅឡើយទេ។ សូមមើលទំនិញដើម្បីបញ្ជាទិញ។",
  walletHistory: "📜 ប្រវត្តិប្រតិបត្តិការកាបូប",
  noWalletTx: "មិនទាន់មានប្រតិបត្តិការកាបូបនៅឡើយទេ។",
  deliveredKeys: "🔑 កូដដែលបានផ្ញើ",
  noKeys: "មិនទាន់មានកូដដែលបានផ្ញើនៅឡើយទេ។",
  yourCart: "🛒 កន្ត្រករបស់អ្នក",
  emptyCart: "កន្ត្រករបស់អ្នកទទេ។ សូមមើលទំនិញ ឬវាយឈ្មោះទំនិញដើម្បីស្វែងរក។",
  browseShop: "🛍 មើលទំនិញ",
  searchButton: "🔍 ស្វែងរក",
  keepShopping: "🛍 ទិញបន្ថែម",
  clearCart: "🗑 សម្អាតកន្ត្រក",
  subtotal: "សរុបរង",
  delivery: "ថ្លៃដឹកជញ្ជូន",
  free: "ឥតគិតថ្លៃ",
  total: "សរុប",
  walletBalance: "សមតុល្យកាបូប",
  cartAdjusted: "ទំនិញខ្លះត្រូវបានកែសម្រួលតាមស្តុកជាក់ស្តែង។",
  supportTitle: "💬 ជំនួយ",
  supportDefault: "សូមផ្ញើសារនៅទីនេះ ហើយខាងហាងនឹងឆ្លើយតបវិញក្នុងឆាតនេះ។",
  supportAiHint:
    "ជ្រើសរើសជំនួយការ AI សម្រាប់ចម្លើយរហ័ស ឬនិយាយផ្ទាល់ជាមួយបុគ្គលិកហាង។",
  askAiButton: "💬 សួរជំនួយការ AI",
  talkToHumanButton: "👤 និយាយជាមួយបុគ្គលិក",
  endAiChatButton: "✖ បញ្ចប់ការជជែក AI",
  aiSupportPrompt:
    "អ្នកកំពុងជជែកជាមួយជំនួយការ AI របស់ហាង។ សូមសួរសំណួរអំពីទំនិញ តម្លៃ ការដឹកជញ្ជូន ឬគោលការណ៍ហាងខាងក្រោម។ ចុច «បញ្ចប់ការជជែក AI» ឬ «និយាយជាមួយបុគ្គលិក» គ្រប់ពេល (បិទស្វ័យប្រវត្តិក្រោយ 15 នាទី)។",
  aiSupportEnded:
    "បានបញ្ចប់ការជជែកជាមួយ AI។ សូមផ្ញើ /support គ្រប់ពេលប្រសិនបើចង់សួរ AI ម្តងទៀត។",
  humanHandoverConfirmed:
    "បានជូនដំណឹងដល់បុគ្គលិកហាងហើយ។ បុគ្គលិកនឹងឆ្លើយតបអ្នកនៅក្នុងឆាតនេះឆាប់ៗ។",
  aiSupportUnavailable:
    "ជំនួយការ AI មិនអាចប្រើបាននៅពេលនេះ ឬឈានដល់កម្រិតប្រចាំថ្ងៃហើយ។ បុគ្គលិកហាងនឹងជួយអ្នកនៅទីនេះ។",
  directContact: "ទំនាក់ទំនងផ្ទាល់",
  notEnoughWalletTitle: "សមតុល្យកាបូបមិនគ្រប់គ្រាន់",
  payKhqrShort: "💳 បង់តាម KHQR",
  payCashOnDelivery: "💵 បង់ប្រាក់ពេលទំនិញទៅដល់",
  khqrUnavailable: "ហាងនេះមិនអាចទទួលការបង់ប្រាក់តាម KHQR បានទេនៅពេលនេះ។",
  topUpUnavailable: "ហាងនេះមិនអាចទទួលការបញ្ចូលទឹកប្រាក់បានទេនៅពេលនេះ។",
  noPaymentMethod:
    "ហាងនេះមិនអាចទទួលការបង់ប្រាក់បានទេនៅពេលនេះ។ កន្ត្រករបស់អ្នកត្រូវបានរក្សាទុក។ សូមទាក់ទងហាងដើម្បីបញ្ចប់ការបញ្ជាទិញ។",
  paymentFailed: "ការបង់ប្រាក់មិនបានសម្រេចទេ។ សូមព្យាយាមម្តងទៀត។",
  topUpWallet: "💼 បញ្ចូលទឹកប្រាក់",
  productsLabel: "ទំនិញ",
  addFundsLabel: "បញ្ចូលទឹកប្រាក់",
  profileLabel: "គណនី",
  ordersLabel: "ប្រវត្តិបញ្ជាទិញ",
  languageLabel: "ភាសា",
  supportLabel: "ជំនួយ",
  interfaceSynced: "⚡ បានធ្វើសមកាលកម្មម៉ឺនុយ។",
}

export function getBotCopy(locale: BotLanguage): BotCopy {
  return locale === "km" ? KM_COPY : EN_COPY
}
