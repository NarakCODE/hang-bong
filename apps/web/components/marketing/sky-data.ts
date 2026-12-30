import type { Locale } from "@/lib/hangbong-types"

export const SKY_PRICES = [45, 39, 129, 18, 16, 14] as const
export const SKY_STOCK = [9, 27, 6, 12, 15, 25] as const
export const SKY_CUSTOMERS = [
  "Sophea Chan",
  "Dara Lim",
  "Sreyneang Sok",
  "Rothana Keo",
  "Sokha Meas",
  "Nita Kim",
] as const
export const SKY_COURIERS = [
  "J&T Express",
  "Vireak Buntham",
  "GrabExpress",
] as const

export const SKY_NAV_IDS = [
  "how-it-works",
  "features",
  "how",
  "pricing",
  "faq",
] as const

export type SkyPlanId = "free" | "starter" | "growth" | "pro"

export type SkyPlan = {
  id: SkyPlanId
  name: string
  monthlyUsd: number
  yearlyUsd: number
  features: readonly string[]
}

export type SkyCopy = {
  skip: string
  nav: readonly string[]
  langButton: string
  langAria: string
  logIn: string
  openDashboard: string
  tryFree: string
  tryDemo: string
  heroLine1: string
  heroLine2: string
  heroSubtitle: string
  heroTrust: string
  noteFirst: readonly [string, string]
  noteSecond: readonly [string, string]
  previewLabel: string
  pauseAnim: string
  playAnim: string
  expandDash: string
  shrinkDash: string
  orderPreview: string
  dashboard: string
  store: string
  demo: string
  demoStore: string
  sampleData: string
  previewSubtitle: string
  searchOrders: string
  searchPlaceholder: string
  all: string
  noMatchingOrders: string
  clearFilters: string
  orderDetails: string
  viewOrders: string
  viewDashboard: string
  payment: string
  delivery: string
  toPack: string
  total: string
  trySampleOrder: string
  tabs: readonly [string, string, string, string, string]
  states: readonly [string, string, string]
  periods: readonly [string, string, string]
  stats: readonly [string, string, string]
  dateRange: string
  recentOrders: string
  viewAll: string
  sampleCustomer: string
  inStock: string
  partnersLead: string
  inboxPreviews: readonly [string, string, string]
  walkthroughTitle: readonly [string, string]
  walkthroughLead: string
  steps: readonly {
    title: string
    copy: string
    short: string
  }[]
  samplePayment: string
  shopTypesTitle: readonly [string, string]
  shopTypesLead: string
  shopTypes: readonly { title: string; copy: string }[]
  featuresTitle: readonly [string, string]
  featuresLead: string
  bentoSalesTitle: string
  bentoSalesCopy: string
  sampleSales: string
  bentoCards: readonly [
    { title: string; copy: string },
    { title: string; copy: string },
    { title: string; copy: string },
  ]
  bentoExtra: {
    slipTitle: string
    slipCopy: string
    slipBadge: string
    slipRows: readonly [string, string, string]
    mobileTitle: string
    mobileCopy: string
    mobileBadge: string
    mobileItems: readonly [string, string, string]
  }
  demoTitle: string
  demoLead: string
  customerView: string
  sellerView: string
  miniApp: string
  chooseProduct: string
  decreaseQty: string
  increaseQty: string
  placeDemoOrder: string
  khqrSimNote: string
  khqrPayTitle: string
  khqrConfirmPaid: string
  khqrCancel: string
  waitingTitle: string
  waitingCopy: string
  paymentReceived: string
  paymentThanks: string
  onTheWay: string
  orderWord: string
  hasShippedWith: string
  tryAnotherOrder: string
  chooseCourierHint: string
  customerNotified: string
  deliveryCompany: string
  markAsShipped: string
  announcePaid: string
  announceShipped: string
  goods: readonly string[]
  shortGoods: readonly string[]
  pricingTitle: readonly [string, string]
  monthly: string
  yearly: string
  perMonth: string
  freePlanLabel: string
  billedYearly: string
  billedMonthly: string
  startFree: string
  choosePrefix: string
  popularBadge: string
  savePrefix: string
  saveSuffix: string
  pricingNote: string
  plans: readonly SkyPlan[]
  faqTitle: readonly [string, string]
  faqLead: string
  faq: readonly { question: string; answer: string }[]
  endTitle: string
  endSubtitle: string
  footerTagline: string
  copy: string
  copied: string
  productLabel: string
  accountLabel: string
  openShop: string
  companyLabel: string
  privacy: string
  terms: string
}

export const SKY_COPY: Record<Locale, SkyCopy> = {
  en: {
    skip: "Skip to content",
    nav: ["How It Works", "Features", "Live Demo", "Pricing", "FAQ"],
    langButton: "ខ្មែរ",
    langAria: "ខ្មែរ, switch to Khmer",
    logIn: "Log In",
    openDashboard: "Open dashboard",
    tryFree: "Try It For Free",
    tryDemo: "Try the Demo",
    heroLine1: "Your online shop,",
    heroLine2: "right in",
    heroSubtitle:
      "Open a Telegram shop with HangBong. Let customers browse your products, place orders, and pay with KHQR in one chat.",
    heroTrust: "Free forever plan · 0% sales commission · Set up in 5 minutes",
    noteFirst: ["Every order,", "in one place"],
    noteSecond: ["Check payments", "before packing"],
    previewLabel: "Interactive dashboard with example data",
    pauseAnim: "Pause order animation",
    playAnim: "Play order animation",
    expandDash: "Expand dashboard",
    shrinkDash: "Exit expanded view",
    orderPreview: "Order preview",
    dashboard: "Dashboard",
    store: "Store",
    demo: "Demo",
    demoStore: "Demo store",
    sampleData: "Sample data",
    previewSubtitle:
      "Manage orders, confirm payments, and track deliveries for your Telegram shop.",
    searchOrders: "Search orders",
    searchPlaceholder: "Filter by customer, product, or #...",
    all: "All",
    noMatchingOrders: "No matching orders",
    clearFilters: "Clear filters",
    orderDetails: "Order details",
    viewOrders: "View orders",
    viewDashboard: "View dashboard",
    payment: "Payment",
    delivery: "Delivery",
    toPack: "To pack",
    total: "Total",
    trySampleOrder: "Try a sample order",
    tabs: ["Overview", "Orders", "Products", "Customers", "Inbox"],
    states: ["Paid", "Packing", "Shipped"],
    periods: ["Last 7 days", "Last 30 days", "Last 90 days"],
    stats: ["Total sales", "Orders", "Customers"],
    dateRange: "Date range",
    recentOrders: "Recent orders",
    viewAll: "View all",
    sampleCustomer: "Sample customer",
    inStock: "in stock",
    partnersLead: "Works with the tools you already use",
    inboxPreviews: [
      "Can I get the watch delivered to Siem Reap?",
      "Thank you! I’ve paid for the headphones.",
      "When will my camera arrive?",
    ],
    walkthroughTitle: ["Open your shop,", "right where people chat"],
    walkthroughLead:
      "Set up your storefront, take a payment, and send a delivery update without switching chats.",
    steps: [
      {
        title: "Open a Telegram shop",
        copy: "Connect a Telegram bot and add your products. Share one link so customers can open your shop in a chat.",
        short: "Storefront",
      },
      {
        title: "Take a KHQR payment",
        copy: "Show the total in dollars and riel. Customers scan the code with their banking app to pay.",
        short: "Payments",
      },
      {
        title: "Pack and ship",
        copy: "Choose a courier in HangBong. The customer gets a shipping update in the same Telegram chat.",
        short: "Delivery",
      },
    ],
    samplePayment: "Sample payment",
    shopTypesTitle: ["Built for shops", "across Cambodia"],
    shopTypesLead:
      "Start with category presets tailored to how local merchants sell every day.",
    shopTypes: [
      {
        title: "Cafés & Bakery",
        copy: "Size & ice options, pickup alerts, and fast KHQR counter checkout.",
      },
      {
        title: "Fashion & Boutique",
        copy: "Color/size variants, low-stock holds, and provincial courier rates.",
      },
      {
        title: "Beauty & Skincare",
        copy: "Bundle sets, customer notes, and restock alerts.",
      },
      {
        title: "Digital Goods",
        copy: "Instant license-key delivery right inside Telegram after payment.",
      },
    ],
    featuresTitle: ["Focus on selling,", "keep every order in sight"],
    featuresLead:
      "Follow conversations, check stock, and arrange delivery from one place, even across branches.",
    bentoSalesTitle: "Track your sales",
    bentoSalesCopy:
      "Compare sales and order volume over the last 7, 30, or 90 days.",
    sampleSales: "Sample sales",
    bentoCards: [
      {
        title: "One inbox for three channels",
        copy: "Answer Telegram, Messenger, and Instagram messages from the same inbox.",
      },
      {
        title: "Stock by branch",
        copy: "See what’s available at each location. HangBong reserves items for 15 minutes during checkout.",
      },
      {
        title: "Local delivery",
        copy: "Send orders with J&T Express, Vireak Buntham, GrabExpress, and other local couriers.",
      },
    ],
    bentoExtra: {
      slipTitle: "KHQR & duplicate-slip guard",
      slipCopy:
        "Auto-verify Bakong KHQR payments and flag reused bank transfer slips before your team packs.",
      slipBadge: "Fraud protection",
      slipRows: [
        "Instant Bakong KHQR match",
        "Duplicate slip image alert",
        "USD & KHR dual totals",
      ],
      mobileTitle: "Run your shop from your phone",
      mobileCopy:
        "Check orders, verify slips, reply in chat, and adjust stock in the HangBong mobile app.",
      mobileBadge: "iOS & Android",
      mobileItems: ["Verify payments", "Reply to chats", "Adjust stock"],
    },
    demoTitle: "See both sides of a sale",
    demoLead:
      "Pick a product in Telegram and place a demo order. Then ship it from HangBong.",
    customerView: "Customer view",
    sellerView: "Seller view",
    miniApp: "Mini App",
    chooseProduct: "Choose a product",
    decreaseQty: "Decrease quantity",
    increaseQty: "Increase quantity",
    placeDemoOrder: "Place demo order",
    khqrSimNote: "KHQR simulation · No money changes hands",
    khqrPayTitle: "Scan to pay (demo)",
    khqrConfirmPaid: "I’ve paid (Simulate)",
    khqrCancel: "Back",
    waitingTitle: "Waiting for your order",
    waitingCopy: "When the customer pays, the new order will appear here.",
    paymentReceived: "Payment received",
    paymentThanks: "Thank you! We’ll send your shipping update here.",
    onTheWay: "On the way",
    orderWord: "Order #",
    hasShippedWith: "has shipped with",
    tryAnotherOrder: "Try another order",
    chooseCourierHint: "Now choose a courier in the seller view.",
    customerNotified: "Customer notified in Telegram",
    deliveryCompany: "Delivery company",
    markAsShipped: "Mark as shipped",
    announcePaid: "Demo order paid. Choose a courier to ship it.",
    announceShipped:
      "Order shipped. The customer received an update in Telegram.",
    goods: [
      "Leather strap watch",
      "Studio headphones",
      "Compact camera",
      "Card holder",
      "Amber face serum",
      "Daily face cream",
    ],
    shortGoods: [
      "Watch",
      "Headphones",
      "Camera",
      "Card holder",
      "Serum",
      "Face cream",
    ],
    pricingTitle: ["Simple plans,", "no sales commission"],
    monthly: "Monthly",
    yearly: "Yearly",
    perMonth: "/ month",
    freePlanLabel: "Free plan",
    billedYearly: "Billed yearly",
    billedMonthly: "Billed monthly",
    startFree: "Start for free",
    choosePrefix: "Choose ",
    popularBadge: "Most popular",
    savePrefix: "Save $",
    saveSuffix: "/year",
    pricingNote:
      "Pay in USD or KHR via KHQR · Cancel or downgrade anytime · No per-order fees.",
    plans: [
      {
        id: "free",
        name: "Free",
        monthlyUsd: 0,
        yearlyUsd: 0,
        features: [
          "1 branch",
          "20 products",
          "2 staff accounts",
          "Khmer & English Mini App",
        ],
      },
      {
        id: "starter",
        name: "Starter",
        monthlyUsd: 15,
        yearlyUsd: 12,
        features: [
          "1 branch",
          "100 products",
          "5 staff accounts",
          "5 broadcasts a month",
          "Stock and order alerts",
        ],
      },
      {
        id: "growth",
        name: "Growth",
        monthlyUsd: 39,
        yearlyUsd: 31,
        features: [
          "Up to 3 branches",
          "500 products",
          "15 staff accounts",
          "25 broadcasts a month",
          "Cart reminders and coupons",
          "Loyalty points and couriers",
        ],
      },
      {
        id: "pro",
        name: "Pro",
        monthlyUsd: 89,
        yearlyUsd: 71,
        features: [
          "Up to 15 branches",
          "5,000 products",
          "50 staff accounts",
          "100 broadcasts a month",
          "Priority webhooks",
          "Access and finance logs",
        ],
      },
    ],
    faqTitle: ["Everything you need", "to know about HangBong."],
    faqLead:
      "Find answers about setting up your shop, getting paid, and managing your team.",
    faq: [
      {
        question: "What do I need to open a shop?",
        answer:
          "Start with a Telegram account and a few product photos. Create a bot in Telegram, connect it to HangBong with its token, then add your products.",
      },
      {
        question: "Which chat apps can I connect?",
        answer:
          "Telegram, Messenger, and Instagram today. All land in the same inbox. WhatsApp is coming soon.",
      },
      {
        question: "Does HangBong take a cut of each sale?",
        answer:
          "No. HangBong charges a flat subscription fee on paid plans. The Free plan has no monthly fee or per-order commission.",
      },
      {
        question: "Do customers need another app?",
        answer:
          "Your shop opens directly in Telegram in Khmer or English. Customers can use their existing banking app to pay by KHQR.",
      },
      {
        question: "Can I list prices in both riel and dollars?",
        answer:
          "Yes. Set prices in either currency and display both totals in the shop and on receipts.",
      },
      {
        question: "Can I limit staff access by branch?",
        answer:
          "Yes. Assign a role and a branch to each team member so they only see work for their location.",
      },
      {
        question: "How do I verify bank transfer slips?",
        answer:
          "Bakong KHQR payments confirm automatically. For manual bank QR transfers, HangBong shows the slip side by side and flags duplicate slip images before you pack.",
      },
      {
        question: "Do you have a mobile app?",
        answer:
          "Yes. Manage orders, verify payment slips, reply to customer chats, adjust stock, and track settlements right from your phone.",
      },
    ],
    endTitle: "Try HangBong for free.",
    endSubtitle: "Start free with 20 products and two staff accounts.",
    footerTagline: "Your online shop, right in Telegram.",
    copy: "Copy",
    copied: "Copied",
    productLabel: "Product",
    accountLabel: "Account",
    openShop: "Open a shop",
    companyLabel: "Company",
    privacy: "Privacy",
    terms: "Terms",
  },
  km: {
    skip: "ចូលទៅមាតិកា",
    nav: ["របៀបប្រើ", "មុខងារ", "សាកល្បង", "តម្លៃ", "សំណួរញឹកញាប់"],
    langButton: "EN",
    langAria: "EN, switch to English",
    logIn: "ចូលគណនី",
    openDashboard: "ចូលផ្ទាំងគ្រប់គ្រង",
    tryFree: "ចាប់ផ្តើមឥតគិតថ្លៃ",
    tryDemo: "សាកល្បង",
    heroLine1: "ហាងអនឡាញរបស់អ្នក",
    heroLine2: "នៅក្នុង",
    heroSubtitle:
      "បើកហាង Telegram ជាមួយ HangBong។ អតិថិជនអាចមើលទំនិញ បញ្ជាទិញ និងបង់ប្រាក់តាម KHQR ក្នុងឆាត។",
    heroTrust: "គម្រោងឥតគិតថ្លៃ · កម្រៃ 0% · រៀបចំបានក្នុង 5 នាទី",
    noteFirst: ["រាល់ការបញ្ជាទិញ", "នៅកន្លែងតែមួយ"],
    noteSecond: ["ពិនិត្យការទូទាត់", "មុនខ្ចប់"],
    previewLabel: "ផ្ទាំងគំរូ",
    pauseAnim: "ផ្អាកចលនា",
    playAnim: "លេងចលនា",
    expandDash: "ពង្រីកផ្ទាំង",
    shrinkDash: "បង្រួមផ្ទាំង",
    orderPreview: "ការបញ្ជាទិញ",
    dashboard: "ផ្ទាំងគ្រប់គ្រង",
    store: "ហាង",
    demo: "គំរូ",
    demoStore: "ហាងគំរូ",
    sampleData: "ទិន្នន័យគំរូ",
    previewSubtitle:
      "គ្រប់គ្រងការបញ្ជាទិញ ការទូទាត់ និងដឹកជញ្ជូនសម្រាប់ហាង Telegram របស់អ្នក។",
    searchOrders: "ស្វែងរកការបញ្ជាទិញ",
    searchPlaceholder: "ស្វែងរកអតិថិជន ទំនិញ ឬលេខ...",
    all: "ទាំងអស់",
    noMatchingOrders: "រកមិនឃើញការបញ្ជាទិញ",
    clearFilters: "លុបការច្រោះ",
    orderDetails: "ព័ត៌មានបញ្ជាទិញ",
    viewOrders: "មើលការបញ្ជាទិញ",
    viewDashboard: "មើលផ្ទាំងគ្រប់គ្រង",
    payment: "ការទូទាត់",
    delivery: "ដឹកជញ្ជូន",
    toPack: "ត្រូវខ្ចប់",
    total: "សរុប",
    trySampleOrder: "សាកល្បងបញ្ជាទិញ",
    tabs: ["ទិដ្ឋភាពទូទៅ", "ការបញ្ជាទិញ", "ផលិតផល", "អតិថិជន", "ប្រអប់សារ"],
    states: ["បានបង់", "កំពុងខ្ចប់", "បានផ្ញើ"],
    periods: ["៧ ថ្ងៃចុងក្រោយ", "៣០ ថ្ងៃចុងក្រោយ", "៩០ ថ្ងៃចុងក្រោយ"],
    stats: ["ការលក់សរុប", "ការបញ្ជាទិញ", "អតិថិជន"],
    dateRange: "រយៈពេល",
    recentOrders: "ការបញ្ជាទិញថ្មីៗ",
    viewAll: "មើលទាំងអស់",
    sampleCustomer: "អតិថិជនគំរូ",
    inStock: "ក្នុងស្តុក",
    partnersLead: "ប្រើជាមួយឧបករណ៍របស់អ្នក",
    inboxPreviews: [
      "តើអ្នកអាចផ្ញើនាឡិកាទៅសៀមរាបបានទេ?",
      "អរគុណ! ខ្ញុំបានបង់ប្រាក់សម្រាប់កាសហើយ។",
      "តើកាមេរ៉ារបស់ខ្ញុំនឹងមកដល់ពេលណា?",
    ],
    walkthroughTitle: ["បើកហាងនៅក្នុងឆាត", "មិនបាច់ប្តូរកម្មវិធី"],
    walkthroughLead:
      "បង្កើតហាង ទទួលប្រាក់ និងផ្ញើព័ត៌មានដឹកជញ្ជូនក្នុងឆាតតែមួយ។",
    steps: [
      {
        title: "បើកហាងក្នុង Telegram",
        copy: "ភ្ជាប់បូត Telegram រួចដាក់ទំនិញ។ ចែករំលែកតំណហាងដើម្បីឱ្យអតិថិជនចូលទិញតាមឆាត។",
        short: "ហាង",
      },
      {
        title: "ទទួលការទូទាត់ KHQR",
        copy: "បង្ហាញតម្លៃជាដុល្លារ និងរៀល។ អតិថិជនស្កេនកូដតាមកម្មវិធីធនាគារ។",
        short: "ការទូទាត់",
      },
      {
        title: "ខ្ចប់ និងផ្ញើ",
        copy: "ជ្រើសរើសក្រុមហ៊ុនដឹកជញ្ជូន ហើយអតិថិជនទទួលសារក្នុង Telegram។",
        short: "ដឹកជញ្ជូន",
      },
    ],
    samplePayment: "ការទូទាត់គំរូ",
    shopTypesTitle: ["បង្កើតឡើងសម្រាប់ហាង", "នៅទូទាំងប្រទេសកម្ពុជា"],
    shopTypesLead:
      "ចាប់ផ្តើមជាមួយគំរូប្រភេទហាងដែលសាកសមនឹងរបៀបលក់ប្រចាំថ្ងៃ។",
    shopTypes: [
      {
        title: "ហាងកាហ្វេ និងនំ",
        copy: "ជម្រើសទំហំ និងកម្រិតទឹកកក ជូនដំណឹងពេលរួចរាល់ និង KHQR រហ័ស។",
      },
      {
        title: "ម៉ូដ និងសម្លៀកបំពាក់",
        copy: "ជម្រើសពណ៌/ទំហំ រក្សាស្តុកទុក និងថ្លៃដឹកជញ្ជូនតាមខេត្ត។",
      },
      {
        title: "សម្រស់ និងថែរក្សាស្បែក",
        copy: "ឈុតផលិតផល កំណត់ចំណាំអតិថិជន និងផ្សាយដំណឹងពេលចូលស្តុក។",
      },
      {
        title: "ផលិតផលឌីជីថល",
        copy: "ផ្ញើកូដផលិតផលភ្លាមៗក្នុង Telegram បន្ទាប់ពីបង់ប្រាក់រួច។",
      },
    ],
    featuresTitle: ["ផ្តោតលើការលក់", "តាមដានរាល់ការបញ្ជាទិញ"],
    featuresLead:
      "គ្រប់គ្រងសារ ស្តុក និងការដឹកជញ្ជូនគ្រប់សាខាក្នុងកន្លែងតែមួយ។",
    bentoSalesTitle: "តាមដានការលក់",
    bentoSalesCopy:
      "ប្រៀបធៀបការលក់ និងការបញ្ជាទិញក្នុងរយៈពេល ៧, ៣០ ឬ ៩០ ថ្ងៃ។",
    sampleSales: "ការលក់គំរូ",
    bentoCards: [
      {
        title: "ប្រអប់សារតែមួយសម្រាប់បីបណ្តាញ",
        copy: "ឆ្លើយសារ Telegram, Messenger និង Instagram ពីប្រអប់សារតែមួយ។",
      },
      {
        title: "ស្តុកតាមសាខា",
        copy: "មើលទំនិញនៅតាមសាខានីមួយៗ។ HangBong រក្សាទំនិញទុករយៈពេល ១៥ នាទីពេលទូទាត់។",
      },
      {
        title: "សេវាដឹកជញ្ជូនក្នុងស្រុក",
        copy: "ផ្ញើទំនិញតាម J&T Express វីរៈប៊ុនថាំ GrabExpress និងក្រុមហ៊ុនដឹកជញ្ជូនផ្សេងទៀត។",
      },
    ],
    bentoExtra: {
      slipTitle: "KHQR និងការពារបង្កាន់ដៃស្ទួន",
      slipCopy:
        "បញ្ជាក់ការបង់ប្រាក់ Bakong KHQR ដោយស្វ័យប្រវត្តិ និងជូនដំណឹងពេលមានរូបបង្កាន់ដៃស្ទួន។",
      slipBadge: "សុវត្ថិភាព",
      slipRows: [
        "ផ្ទៀងផ្ទាត់ Bakong KHQR ភ្លាមៗ",
        "ដាស់តឿនរូបបង្កាន់ដៃស្ទួន",
        "បង្ហាញតម្លៃទាំងដុល្លារ និងរៀល",
      ],
      mobileTitle: "គ្រប់គ្រងហាងតាមទូរស័ព្ទ",
      mobileCopy:
        "ពិនិត្យការបញ្ជាទិញ បង្កាន់ដៃបង់ប្រាក់ ឆ្លើយឆាត និងកែស្តុកពីកម្មវិធីទូរស័ព្ទ HangBong។",
      mobileBadge: "iOS និង Android",
      mobileItems: ["បញ្ជាក់ការទូទាត់", "ឆ្លើយសារអតិថិជន", "កែប្រែស្តុក"],
    },
    demoTitle: "សាកល្បងទិញ និងលក់",
    demoLead:
      "ជ្រើសរើសទំនិញក្នុង Telegram រួចសាកល្បងបញ្ជាទិញ។ បន្ទាប់មក ផ្ញើទំនិញពី HangBong។",
    customerView: "ផ្នែកអតិថិជន",
    sellerView: "ផ្នែកអ្នកលក់",
    miniApp: "កម្មវិធីតូច",
    chooseProduct: "ជ្រើសរើសទំនិញ",
    decreaseQty: "បន្ថយចំនួន",
    increaseQty: "បន្ថែមចំនួន",
    placeDemoOrder: "សាកល្បងបញ្ជាទិញ",
    khqrSimNote: "សាកល្បង KHQR · គ្មានការផ្ទេរប្រាក់ពិតទេ",
    khqrPayTitle: "ស្កេនដើម្បីបង់ប្រាក់ (គំរូ)",
    khqrConfirmPaid: "ខ្ញុំបានបង់រួច (សាកល្បង)",
    khqrCancel: "ត្រឡប់",
    waitingTitle: "កំពុងរង់ចាំការបញ្ជាទិញ",
    waitingCopy: "នៅពេលអតិថិជនទូទាត់រួច ការបញ្ជាទិញនឹងបង្ហាញនៅទីនេះ។",
    paymentReceived: "បានទទួលប្រាក់",
    paymentThanks: "អរគុណ! យើងនឹងជូនដំណឹងអំពីការដឹកជញ្ជូននៅទីនេះ។",
    onTheWay: "កំពុងដឹកជញ្ជូន",
    orderWord: "ការបញ្ជាទិញ #",
    hasShippedWith: "បានផ្ញើតាម",
    tryAnotherOrder: "សាកល្បងម្តងទៀត",
    chooseCourierHint: "សូមជ្រើសរើសក្រុមហ៊ុនដឹកជញ្ជូននៅផ្នែកអ្នកលក់។",
    customerNotified: "បានជូនដំណឹងទៅអតិថិជនក្នុង Telegram",
    deliveryCompany: "ក្រុមហ៊ុនដឹកជញ្ជូន",
    markAsShipped: "បានផ្ញើទំនិញ",
    announcePaid: "បានទូទាត់រួច។ សូមជ្រើសរើសក្រុមហ៊ុនដឹកជញ្ជូន។",
    announceShipped: "បានផ្ញើរួច។ អតិថិជនបានទទួលសារក្នុង Telegram។",
    goods: [
      "នាឡិកាខ្សែស្បែក",
      "កាសស្តាប់ត្រចៀក",
      "កាមេរ៉ាតូច",
      "កាបូបដាក់កាត",
      "សេរ៉ូមលាបមុខ",
      "ក្រែមលាបមុខ",
    ],
    shortGoods: ["នាឡិកា", "កាស", "កាមេរ៉ា", "កាបូបកាត", "សេរ៉ូម", "ក្រែមលាបមុខ"],
    pricingTitle: ["គម្រោងសាមញ្ញ", "គ្មានកម្រៃជើងសា"],
    monthly: "ប្រចាំខែ",
    yearly: "ប្រចាំឆ្នាំ",
    perMonth: "/ ខែ",
    freePlanLabel: "គម្រោងឥតគិតថ្លៃ",
    billedYearly: "ទូទាត់ប្រចាំឆ្នាំ",
    billedMonthly: "ទូទាត់ប្រចាំខែ",
    startFree: "ចាប់ផ្តើមឥតគិតថ្លៃ",
    choosePrefix: "ជ្រើសរើស ",
    popularBadge: "ពេញនិយមបំផុត",
    savePrefix: "ចំណេញ $",
    saveSuffix: "/ឆ្នាំ",
    pricingNote:
      "បង់ប្រាក់ជាដុល្លារ ឬរៀលតាម KHQR · បោះបង់ ឬប្តូរគម្រោងបានគ្រប់ពេល · គ្មានកម្រៃក្នុងមួយការលក់។",
    plans: [
      {
        id: "free",
        name: "Free",
        monthlyUsd: 0,
        yearlyUsd: 0,
        features: [
          "១ សាខា",
          "ទំនិញ ២០ មុខ",
          "គណនីបុគ្គលិក ២",
          "Mini App ខ្មែរ និងអង់គ្លេស",
        ],
      },
      {
        id: "starter",
        name: "Starter",
        monthlyUsd: 15,
        yearlyUsd: 12,
        features: [
          "១ សាខា",
          "ទំនិញ ១០០ មុខ",
          "គណនីបុគ្គលិក ៥",
          "ផ្សាយសារ ៥ ដងក្នុងមួយខែ",
          "ជូនដំណឹងពីស្តុក និងការបញ្ជាទិញ",
        ],
      },
      {
        id: "growth",
        name: "Growth",
        monthlyUsd: 39,
        yearlyUsd: 31,
        features: [
          "រហូតដល់ ៣ សាខា",
          "ទំនិញ ៥០០ មុខ",
          "គណនីបុគ្គលិក ១៥",
          "ផ្សាយសារ ២៥ ដងក្នុងមួយខែ",
          "រំលឹកអំពីកន្ត្រក និងគូប៉ុង",
          "ពិន្ទុសន្សំ និងដឹកជញ្ជូន",
        ],
      },
      {
        id: "pro",
        name: "Pro",
        monthlyUsd: 89,
        yearlyUsd: 71,
        features: [
          "រហូតដល់ ១៥ សាខា",
          "ទំនិញ ៥,០០០ មុខ",
          "គណនីបុគ្គលិក ៥០",
          "ផ្សាយសារ ១០០ ដងក្នុងមួយខែ",
          "អាទិភាព webhooks",
          "កំណត់ត្រាសិទ្ធិ និងហិរញ្ញវត្ថុ",
        ],
      },
    ],
    faqTitle: ["សំណួរដែលម្ចាស់ហាង", "តែងសួរញឹកញាប់"],
    faqLead: "ចម្លើយអំពីការបើកហាង ការទទួលប្រាក់ និងការគ្រប់គ្រងក្រុម។",
    faq: [
      {
        question: "តើខ្ញុំត្រូវការអ្វីដើម្បីបើកហាង?",
        answer:
          "អ្នកត្រូវមានគណនី Telegram និងរូបទំនិញ។ បង្កើតបូតក្នុង Telegram ភ្ជាប់វាទៅ HangBong ដោយប្រើកូដសម្ងាត់ រួចបន្ថែមទំនិញ។",
      },
      {
        question: "តើអាចភ្ជាប់កម្មវិធីឆាតណាខ្លះ?",
        answer:
          "Telegram, Messenger និង Instagram ឥឡូវនេះ។ សារទាំងអស់ចូលប្រអប់សារតែមួយ។ WhatsApp នឹងមកដល់ឆាប់ៗនេះ។",
      },
      {
        question: "តើ HangBong កាត់កម្រៃពីការលក់ទេ?",
        answer:
          "ទេ។ គម្រោងបង់ប្រាក់មានតម្លៃថេរ។ គម្រោងឥតគិតថ្លៃមិនមានថ្លៃប្រចាំខែ ឬកម្រៃក្នុងមួយការលក់ទេ។",
      },
      {
        question: "តើអតិថិជនត្រូវដំឡើងកម្មវិធីផ្សេងទេ?",
        answer:
          "ហាងបើកក្នុង Telegram ជាភាសាខ្មែរ ឬអង់គ្លេស។ អតិថិជនអាចប្រើកម្មវិធីធនាគាររបស់ពួកគេដើម្បីបង់តាម KHQR។",
      },
      {
        question: "តើអាចដាក់តម្លៃជារៀល និងដុល្លារបានទេ?",
        answer:
          "បាន។ ដាក់តម្លៃជារូបិយប័ណ្ណណាមួយ រួចបង្ហាញទាំងពីរនៅក្នុងហាង និងលើបង្កាន់ដៃ។",
      },
      {
        question: "តើអាចកំណត់សិទ្ធិបុគ្គលិកតាមសាខាបានទេ?",
        answer:
          "បាន។ កំណត់តួនាទី និងសាខាឱ្យបុគ្គលិកម្នាក់ៗ ដើម្បីឱ្យពួកគេឃើញតែការងាររបស់សាខាខ្លួន។",
      },
      {
        question: "តើខ្ញុំផ្ទៀងផ្ទាត់បង្កាន់ដៃផ្ទេរប្រាក់យ៉ាងដូចម្តេច?",
        answer:
          "ការទូទាត់ Bakong KHQR បញ្ជាក់ដោយស្វ័យប្រវត្តិ។ សម្រាប់ QR ធនាគារ HangBong បង្ហាញបង្កាន់ដៃ និងដាស់តឿនពេលមានរូបបង្កាន់ដៃស្ទួនមុនខ្ចប់។",
      },
      {
        question: "តើមានកម្មវិធីទូរស័ព្ទទេ?",
        answer:
          "មាន។ អ្នកអាចពិនិត្យការបញ្ជាទិញ បង្កាន់ដៃ ឆ្លើយឆាត កែស្តុក និងតាមដានការលក់ពីកម្មវិធីទូរស័ព្ទ HangBong។",
      },
    ],
    endTitle: "បើកហាង Telegram របស់អ្នក",
    endSubtitle: "ចាប់ផ្តើមឥតគិតថ្លៃជាមួយទំនិញ ២០ មុខ និងគណនីបុគ្គលិក ២។",
    footerTagline: "ហាងអនឡាញរបស់អ្នកនៅក្នុង Telegram។",
    copy: "ចម្លង",
    copied: "បានចម្លង",
    productLabel: "ផលិតផល",
    accountLabel: "គណនី",
    openShop: "បើកហាង",
    companyLabel: "ក្រុមហ៊ុន",
    privacy: "ឯកជនភាព",
    terms: "លក្ខខណ្ឌ",
  },
}
