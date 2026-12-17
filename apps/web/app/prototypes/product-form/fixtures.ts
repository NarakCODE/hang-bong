import {
  defaultAiAutoReplyConfig,
  type StoreRole,
} from "@hangbong/contracts"

import {
  getStoreLogoUrl,
  type CategoryRecord,
  type Currency,
  type ProductRecord,
  type ProductVariant,
  type StoreWorkspace,
} from "@/lib/hangbong-types"

export type BreakUiDataset = "demo" | "worst" | "worst-usd" | "empty" | "readonly"

function svgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

const DEMO_LATTE_IMG = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><rect width="400" height="400" fill="#e8f5e9"/><circle cx="200" cy="190" r="95" fill="#2e7d32"/><rect x="145" y="135" width="110" height="140" rx="16" fill="#ffffff"/><rect x="155" y="175" width="90" height="85" rx="8" fill="#81c784"/></svg>`
)

const DEMO_CUP_IMG = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><rect width="400" height="400" fill="#ede7f6"/><rect x="120" y="90" width="160" height="220" rx="22" fill="#5e35b1"/><circle cx="200" cy="200" r="46" fill="#d1c4e9"/></svg>`
)

const PANORAMA_IMG = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="200" viewBox="0 0 4000 200"><rect width="4000" height="200" fill="#1e293b"/><text x="120" y="125" font-family="sans-serif" font-size="72" fill="#f8fafc">4000x200 PANORAMA PRODUCT BANNER — EXTREME ASPECT RATIO</text></svg>`
)

const TALL_IMG = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="4000" viewBox="0 0 200 4000"><rect width="200" height="4000" fill="#0f766e"/><circle cx="100" cy="2000" r="70" fill="#fef08a"/></svg>`
)

const WHITE_TRANSPARENT_IMG = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><rect x="70" y="70" width="260" height="260" rx="28" fill="#ffffff"/><text x="115" y="210" font-family="sans-serif" font-size="28" fill="#f8fafc">WHITE PNG</text></svg>`
)

const DARK_TRANSPARENT_IMG = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><rect x="70" y="70" width="260" height="260" rx="28" fill="#090d16"/><text x="115" y="210" font-family="sans-serif" font-size="28" fill="#111827">DARK PNG</text></svg>`
)

export const DEMO_CATEGORIES: CategoryRecord[] = [
  {
    id: "11111111-1111-4111-8111-111111111101",
    name: "Signature drinks",
    nameKm: "ភេសជ្ជៈពិសេស",
    active: true,
    order: 0,
  },
  {
    id: "11111111-1111-4111-8111-111111111102",
    name: "Pastries & snacks",
    nameKm: "នំ និងអាហារសម្រន់",
    active: true,
    order: 1,
  },
  {
    id: "11111111-1111-4111-8111-111111111103",
    name: "Coffee beans",
    nameKm: "គ្រាប់កាហ្វេ",
    active: true,
    order: 2,
  },
]

export const WORST_CATEGORIES: CategoryRecord[] = [
  {
    id: "22222222-2222-4222-8222-222222222201",
    name: "Specialty Single-Origin Highland Arabica & Artisanal Cold-Brew Reserve Collection",
    nameKm:
      "កាហ្វេអារ៉ាប៊ីកាពិសេសប្រចាំតំបន់ខ្ពង់រាបមណ្ឌលគិរីនិងភេសជ្ជៈដកស្រង់ត្រជាក់បែបប្រពៃណី",
    active: true,
    order: 0,
  },
  {
    id: "22222222-2222-4222-8222-222222222202",
    name: "Benachrichtigungseinstellungen-Enterprise-Merchandise-Wholesale-Supply-Pack",
    nameKm: "ប្រភេទទំនិញលក់ដុំសម្រាប់ហាងកាហ្វេនិងភោជនីយដ្ឋានទូទាំងព្រះរាជាណាចក្រកម្ពុជា",
    active: true,
    order: 1,
  },
  {
    id: "22222222-2222-4222-8222-222222222203",
    name: "A",
    nameKm: "ក",
    active: true,
    order: 2,
  },
  {
    id: "22222222-2222-4222-8222-222222222204",
    name: "Đặng Thị Ngọc Hân — Tea & Herbal Infusions",
    nameKm: "តែបៃតង និងភេសជ្ជៈរុក្ខជាតិធម្មជាតិ ១០០%",
    active: true,
    order: 3,
  },
]

function buildStore(overrides: Partial<StoreWorkspace>): StoreWorkspace {
  return {
    id: "33333333-3333-4333-8333-333333333301",
    name: "Sokha Specialty Coffee",
    slug: "sokha-coffee",
    location: "Phnom Penh",
    logoUrl: getStoreLogoUrl("sokha-coffee"),
    currency: "USD",
    plan: "Pro",
    maxProducts: 500,
    walletEnabled: true,
    botUsername: "@sokha_coffee_bot",
    botConnected: true,
    webhookHealthy: true,
    supportHandle: "@sokha_support",
    telegramChannelId: "@sokha_coffee_channel",
    paymentMode: "emvco_khqr",
    bakongAccountId: "sokha_coffee@aba",
    kycStatus: "verified",
    onboarding: {
      basicsDone: true,
      botDone: true,
      khqrDone: true,
      dismissed: true,
    },
    uiConfig: {
      displayName: "Sokha Specialty Coffee",
      tagline: "",
      announcement: "",
      showAnnouncement: false,
      accentPreset: "cobalt",
      productLayout: "grid_2col",
      radius: "rounded",
      outOfStockBehavior: "show_badge",
      checkoutFields: { phone: true, address: true, note: true },
    },
    aiAutoReplyConfig: defaultAiAutoReplyConfig(),
    ...overrides,
  }
}

export const DEMO_PRODUCT: ProductRecord = {
  id: "44444444-4444-4444-8444-444444444401",
  name: "Iced pandan latte",
  nameKm: "កាហ្វេតើយទឹកកក",
  categoryId: DEMO_CATEGORIES[0]!.id,
  description:
    "Double espresso layered with fresh pandan cream and chilled oat milk.",
  active: true,
  imageLabel: "IL",
  imageUrl: DEMO_LATTE_IMG,
  galleryUrls: [DEMO_LATTE_IMG, DEMO_CUP_IMG],
  telegramChannelMessageId: 4012,
  telegramChannelPostedAt: "2026-12-16T08:00:00.000Z",
  variants: [
    {
      id: "55555555-5555-4555-8555-555555555501",
      title: "Regular (16oz)",
      sku: "HB-LATTE-REG",
      priceMinor: 350,
      onHand: 42,
      reserved: 4,
      lowStockThreshold: 10,
      barcode: "8850123456789",
      liveCode: "A01",
    },
    {
      id: "55555555-5555-4555-8555-555555555502",
      title: "Large (22oz)",
      sku: "HB-LATTE-LRG",
      priceMinor: 450,
      onHand: 8,
      reserved: 3,
      lowStockThreshold: 5,
      barcode: "8850123456796",
      liveCode: "A02",
    },
  ],
}

const WORST_DESCRIPTION = [
  "Mondulkiri single-origin honey-processed highland Arabica roasted weekly in Phnom Penh, Cambodia (កាហ្វេអារ៉ាប៊ីកាពិសេសប្រចាំតំបន់មណ្ឌលគិរី ដុតថ្មីៗរៀងរាល់សប្តាហ៍ សម្រាប់ហាងកាហ្វេ និងអតិថិជនដែលចូលចិត្តរសជាតិដើម).",
  "Includes full wholesale carton specification, cold-chain storage guidelines, Bakong KHQR bulk invoicing notes, Telegram Mini App fulfillment SLA, and allergen disclosures for dairy, oat, soy, coconut, and pandan extract.",
  "Special characters test: <script>alert(1)</script> &amp; **bold** _italic_ `code` — line breaks & long unbreakable URL: https://example.com/catalog/cambodia/mondulkiri-single-origin-arabica-reserve-batch-2026-q4-wholesale-specification?currency=KHR&locale=km.",
]
  .join("\n\n")
  .repeat(6)
  .slice(0, 3950)

function buildWorstVariants(currency: Currency): ProductVariant[] {
  const isKhr = currency === "KHR"
  const variants: ProductVariant[] = [
    {
      id: "66666666-6666-4666-8666-666666666001",
      title:
        "ឈុតពិសេសខ្នាតធំបំផុត-Mondulkiri-Arabica-DarkRoast-Wholesale-Box-25kg-Edition",
      sku: "HB-CAMBODIA-MONDULKIRI-ARABICA-DARKROAST-2026-LIMITED-BATCH-0001",
      priceMinor: isKhr ? 99_999_999_900 : 99_999_999_99,
      onHand: 1_000_000,
      reserved: 999_999,
      lowStockThreshold: 1_000_000,
      barcode:
        "8850123456789012345678901234567890123456789012345678901234567890",
      liveCode: "LIVE-2026-SPECIAL-EDITION-ITEM01",
    },
    {
      id: "66666666-6666-4666-8666-666666666002",
      title: "S",
      sku: "A",
      priceMinor: 0,
      onHand: 0,
      reserved: 0,
      lowStockThreshold: 0,
      barcode: "",
      liveCode: "",
    },
    {
      id: "66666666-6666-4666-8666-666666666003",
      title: "<script>alert(1)</script> &amp; **bold**",
      sku: "HB-XSS-TEST-2026-CAMBODIA-SPECIAL-EDITION-VARIANT-NUMBER-0000003",
      priceMinor: isKhr ? 450_000_000 : 12_345_678_90,
      onHand: 1_000_000,
      reserved: 0,
      lowStockThreshold: 500_000,
      barcode: "BARCODE-UNBREAKABLE-STRING-WITHOUT-SPACES-1234567890-ABCDEFGH003",
      liveCode: "PROMO_MEGA_FLASH_SALE_2026_NO003",
    },
    {
      id: "66666666-6666-4666-8666-666666666004",
      title:
        "ទឹកដោះគោស្រស់ដាក់គ្រាប់គុជស្ករត្នោត — Đặng Thị Ngọc Hân Special Reserve",
      sku: "HB-DIACRITICS-KHMER-VIETNAMESE-STACKED-TONE-MARKS-EDITION-000004",
      priceMinor: isKhr ? 18_500 : 450,
      onHand: 12_840,
      reserved: 1_284,
      lowStockThreshold: 2_500,
      barcode: "885900123456789012345678901234567890",
      liveCode: "KH-VN-LIVE-2026-04",
    },
    {
      id: "66666666-6666-4666-8666-666666666005",
      title: `${String.fromCodePoint(0x1f469, 0x1f3fd, 0x200d, 0x1f4bb)} Limited Bundle ${String.fromCodePoint(0x1f98a)} — Aleksandra Wiśniewska-Kowalczyk Pack`,
      sku: "HB-EMOJI-ZWJ-HYPHENATED-SURNAME-BUNDLE-2026-EDITION-VARIANT-0005",
      priceMinor: isKhr ? 2_500_000 : 62_500,
      onHand: 1,
      reserved: 0,
      lowStockThreshold: 5,
      barcode: "0000000000000000000000000000000000000000000000000000000000000005",
      liveCode: "BUNDLE_2026_05",
    },
  ]

  for (let i = 6; i <= 28; i += 1) {
    const num = String(i).padStart(2, "0")
    variants.push({
      id: `66666666-6666-4666-8666-6666666660${num}`,
      title:
        i % 2 === 0
          ? `កញ្ចប់លក់ដុំខ្នាត ${i} — Phnom Penh Flagship Roast Level ${num}`
          : `Northwind-Holdings-Unbreakable-Option-Identifier-Batch-2026-${num}`,
      sku: `HB-MONDULKIRI-BATCH-2026-ROAST-PROFILE-EXPORT-WAREHOUSE-SKU-00${num}`,
      priceMinor: isKhr ? i * 1_250_000 : i * 31_250,
      onHand: i * 1_500,
      reserved: i * 125,
      lowStockThreshold: i * 100,
      barcode: `88501234567890123456789012345678901234567890123456789012345600${num}`,
      liveCode: `LIVE2026_CAMBODIA_FLASH_CODE_${num}`,
    })
  }

  return variants
}

const WORST_GALLERY: string[] = [
  "r2:private/legacy-cover-unproxied.jpg",
  "https://example.invalid/broken-product-cover-404.jpg",
  "https://api.telegram.org/file/bot123456789:ABCDEF1234567890abcdef/photos/file_0.jpg",
  PANORAMA_IMG,
  TALL_IMG,
  WHITE_TRANSPARENT_IMG,
  DARK_TRANSPARENT_IMG,
  "https://example.invalid/missing-gallery-photo-8.png",
  DEMO_LATTE_IMG,
  DEMO_CUP_IMG,
]

export const WORST_PRODUCT_KHR: ProductRecord = {
  id: "44444444-4444-4444-8444-444444444402",
  name: "កាហ្វេអារ៉ាប៊ីកាពិសេសប្រចាំតំបន់មណ្ឌលគិរី — MondulkiriSingleOriginReserveBatch2026LimitedEditionWholesaleExportGrade",
  nameKm:
    "កាហ្វេអារ៉ាប៊ីកាពិសេសប្រចាំតំបន់មណ្ឌលគិរីដុតស្រាលប្រចាំថ្ងៃសម្រាប់ហាងកាហ្វេនិងអតិថិជនពិសេសទូទាំងព្រះរាជាណាចក្រកម្ពុជា",
  categoryId: WORST_CATEGORIES[0]!.id,
  description: WORST_DESCRIPTION,
  active: true,
  imageLabel: "KA",
  imageUrl: WORST_GALLERY[0],
  galleryUrls: WORST_GALLERY,
  telegramChannelMessageId: 99_887_766,
  telegramChannelPostedAt: "2026-12-16T08:00:00.000Z",
  variants: buildWorstVariants("KHR"),
}

export const WORST_PRODUCT_USD: ProductRecord = {
  ...WORST_PRODUCT_KHR,
  id: "44444444-4444-4444-8444-444444444403",
  variants: buildWorstVariants("USD"),
}

export const EMPTY_PRODUCT: ProductRecord = {
  id: "44444444-4444-4444-8444-444444444404",
  name: "J",
  nameKm: "",
  categoryId: "",
  description: "",
  active: false,
  imageLabel: "J",
  imageUrl: null,
  galleryUrls: [],
  telegramChannelMessageId: null,
  telegramChannelPostedAt: null,
  variants: [
    {
      id: "77777777-7777-4777-8777-777777777701",
      title: "Standard",
      sku: "J1",
      priceMinor: 0,
      onHand: 0,
      reserved: 0,
      lowStockThreshold: 0,
      barcode: null,
      liveCode: null,
    },
  ],
}

export interface ProductFormScenario {
  label: string
  store: StoreWorkspace
  displayCurrency: Currency
  role: StoreRole
  categories: CategoryRecord[]
  product: ProductRecord
}

export function getProductFormScenario(
  dataset: BreakUiDataset
): ProductFormScenario {
  switch (dataset) {
    case "worst":
      return {
        label: "Worst (KHR)",
        store: buildStore({
          name: "Northwind Industries Holdings Cambodia Coffee Roasters",
          currency: "KHR",
          botUsername: "@northwind_holdings_cambodia_commerce_bot",
          telegramChannelId: "@thisisaverylongtelegramchannelid",
        }),
        displayCurrency: "KHR",
        role: "owner",
        categories: WORST_CATEGORIES,
        product: WORST_PRODUCT_KHR,
      }
    case "worst-usd":
      return {
        label: "Worst (USD)",
        store: buildStore({
          name: "Northwind Industries Holdings Cambodia Coffee Roasters",
          currency: "USD",
          botUsername: "@northwind_holdings_cambodia_commerce_bot",
          telegramChannelId: "@thisisaverylongtelegramchannelid",
        }),
        displayCurrency: "USD",
        role: "owner",
        categories: WORST_CATEGORIES,
        product: WORST_PRODUCT_USD,
      }
    case "empty":
      return {
        label: "Empty",
        store: buildStore({
          currency: "USD",
          botUsername: "",
          botConnected: false,
          telegramChannelId: "",
        }),
        displayCurrency: "USD",
        role: "owner",
        categories: [],
        product: EMPTY_PRODUCT,
      }
    case "readonly":
      return {
        label: "Read-only",
        store: buildStore({
          currency: "KHR",
          botUsername: "@northwind_holdings_cambodia_commerce_bot",
          telegramChannelId: "@thisisaverylongtelegramchannelid",
        }),
        displayCurrency: "KHR",
        role: "cashier",
        categories: WORST_CATEGORIES,
        product: WORST_PRODUCT_KHR,
      }
    case "demo":
    default:
      return {
        label: "Demo",
        store: buildStore({ currency: "USD" }),
        displayCurrency: "USD",
        role: "owner",
        categories: DEMO_CATEGORIES,
        product: DEMO_PRODUCT,
      }
  }
}
