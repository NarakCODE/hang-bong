import {
  formatMoney,
  type Currency,
  type ProductRecord,
  type ProductVariant,
} from "@/lib/hangbong-types"

export type CatalogFixtureKey = "demo" | "worst" | "one" | "empty"

export interface ProductStockSummary {
  variantCount: number
  isMultiVariant: boolean
  variantCountLabel: string
  totalOnHand: number
  totalReserved: number
  totalAvailable: number
  outVariantCount: number
  lowVariantCount: number
  minPriceMinor: number | null
  maxPriceMinor: number | null
  priceRangeLabel: string
  stockTone: "red" | "amber" | "green"
  stockBadgeLabel: string
  singleSku: string
}

const PLURAL_VARIANTS = new Intl.PluralRules("en-US")

export function formatVariantCount(count: number): string {
  const formatted = count.toLocaleString("en-US")
  return PLURAL_VARIANTS.select(count) === "one"
    ? `${formatted} variant`
    : `${formatted} variants`
}

export function getVariantAvailable(variant: ProductVariant): number {
  return Math.max(0, variant.onHand - variant.reserved)
}

export function summarizeProduct(
  product: ProductRecord,
  currency: Currency
): ProductStockSummary {
  const variants = product.variants
  const variantCount = variants.length
  const isMultiVariant = variantCount > 1

  let totalOnHand = 0
  let totalReserved = 0
  let totalAvailable = 0
  let outVariantCount = 0
  let lowVariantCount = 0
  let minPriceMinor: number | null = null
  let maxPriceMinor: number | null = null

  for (const variant of variants) {
    const available = getVariantAvailable(variant)
    totalOnHand += variant.onHand
    totalReserved += variant.reserved
    totalAvailable += available
    if (available === 0) outVariantCount += 1
    else if (available <= variant.lowStockThreshold) lowVariantCount += 1

    if (minPriceMinor === null || variant.priceMinor < minPriceMinor) {
      minPriceMinor = variant.priceMinor
    }
    if (maxPriceMinor === null || variant.priceMinor > maxPriceMinor) {
      maxPriceMinor = variant.priceMinor
    }
  }

  let priceRangeLabel = "—"
  if (minPriceMinor !== null && maxPriceMinor !== null) {
    priceRangeLabel =
      minPriceMinor === maxPriceMinor
        ? formatMoney(minPriceMinor, currency)
        : `${formatMoney(minPriceMinor, currency)} – ${formatMoney(maxPriceMinor, currency)}`
  }

  let stockTone: "red" | "amber" | "green" = "green"
  let stockBadgeLabel = `${totalAvailable.toLocaleString("en-US")} available`

  if (variantCount === 0 || totalAvailable === 0) {
    stockTone = "red"
    stockBadgeLabel = "Out of stock"
  } else if (outVariantCount > 0 || lowVariantCount > 0) {
    stockTone = "amber"
    const flagged = outVariantCount + lowVariantCount
    stockBadgeLabel = isMultiVariant
      ? `${totalAvailable.toLocaleString("en-US")} avail · ${flagged} alert`
      : `${totalAvailable.toLocaleString("en-US")} left`
  }

  const singleSku =
    variantCount === 1
      ? variants[0]?.sku?.trim() || "No SKU"
      : `${variantCount} SKUs`

  return {
    variantCount,
    isMultiVariant,
    variantCountLabel: formatVariantCount(variantCount),
    totalOnHand,
    totalReserved,
    totalAvailable,
    outVariantCount,
    lowVariantCount,
    minPriceMinor,
    maxPriceMinor,
    priceRangeLabel,
    stockTone,
    stockBadgeLabel,
    singleSku,
  }
}

export const DEMO_PRODUCTS: ProductRecord[] = [
  {
    id: "prod-pandan-latte",
    name: "Iced pandan latte",
    nameKm: "កាហ្វេតើយទឹកកក",
    categoryId: "coffee",
    description: "Cold brew with fresh pandan cream and house palm syrup.",
    active: true,
    imageLabel: "Pandan latte",
    variants: [
      {
        id: "var-pandan-reg",
        title: "Regular (12oz)",
        sku: "COF-PAN-REG",
        priceMinor: 250,
        onHand: 42,
        reserved: 4,
        lowStockThreshold: 10,
      },
      {
        id: "var-pandan-lrg",
        title: "Large (16oz)",
        sku: "COF-PAN-LRG",
        priceMinor: 325,
        onHand: 9,
        reserved: 2,
        lowStockThreshold: 10,
      },
      {
        id: "var-pandan-btl",
        title: "500ml takeaway bottle",
        sku: "COF-PAN-500",
        priceMinor: 490,
        onHand: 0,
        reserved: 0,
        lowStockThreshold: 5,
      },
    ],
  },
  {
    id: "prod-mondulkiri-beans",
    name: "Mondulkiri whole beans",
    nameKm: "គ្រាប់កាហ្វេមណ្ឌលគិរី",
    categoryId: "beans",
    description: "Medium dark single-origin highland Arabica roasted weekly.",
    active: true,
    imageLabel: "Whole beans",
    variants: [
      {
        id: "var-mnd-250",
        title: "250g bag",
        sku: "BNS-MND-250",
        priceMinor: 850,
        onHand: 30,
        reserved: 3,
        lowStockThreshold: 8,
      },
      {
        id: "var-mnd-500",
        title: "500g bag",
        sku: "BNS-MND-500",
        priceMinor: 1550,
        onHand: 18,
        reserved: 1,
        lowStockThreshold: 5,
      },
      {
        id: "var-mnd-1kg",
        title: "1kg wholesale pack",
        sku: "BNS-MND-1KG",
        priceMinor: 2800,
        onHand: 12,
        reserved: 0,
        lowStockThreshold: 4,
      },
    ],
  },
  {
    id: "prod-matcha-whisk",
    name: "Uji ceremonial matcha tin",
    nameKm: "ម្សៅតែបៃតងអ៊ូជី",
    categoryId: "tea",
    description: "First-harvest shade-grown tin sealed for bar and home use.",
    active: true,
    imageLabel: "Matcha",
    variants: [
      {
        id: "var-mat-30g",
        title: "30g tin",
        sku: "TEA-UJI-030",
        priceMinor: 1400,
        onHand: 22,
        reserved: 2,
        lowStockThreshold: 5,
      },
    ],
  },
  {
    id: "prod-croissant",
    name: "Kampot pepper butter croissant",
    nameKm: "នំក្រូអាសង់ម្រេចកំពត",
    categoryId: "pastry",
    description: "Laminated French butter dough finished with cracked Kampot pepper.",
    active: false,
    imageLabel: "Croissant",
    variants: [
      {
        id: "var-crs-sgl",
        title: "Single pastry",
        sku: "PST-KMP-01",
        priceMinor: 275,
        onHand: 14,
        reserved: 0,
        lowStockThreshold: 6,
      },
      {
        id: "var-crs-box4",
        title: "Box of 4",
        sku: "PST-KMP-04",
        priceMinor: 1000,
        onHand: 4,
        reserved: 1,
        lowStockThreshold: 4,
      },
    ],
  },
  {
    id: "prod-tumbler",
    name: "Insulated ceramic tumbler",
    nameKm: "កែវរក្សាកម្ដៅសេរ៉ាមិច",
    categoryId: "merch",
    description: "Matte double-wall cup compatible with vehicle holders.",
    active: true,
    imageLabel: "Tumbler",
    variants: [
      {
        id: "var-tmb-blk",
        title: "Obsidian black",
        sku: "MRC-TMB-BLK",
        priceMinor: 1850,
        onHand: 19,
        reserved: 1,
        lowStockThreshold: 5,
      },
      {
        id: "var-tmb-oat",
        title: "Warm oat",
        sku: "MRC-TMB-OAT",
        priceMinor: 1850,
        onHand: 11,
        reserved: 2,
        lowStockThreshold: 5,
      },
    ],
  },
  {
    id: "prod-gift-box",
    name: "Phnom Penh tasting flight box",
    nameKm: "ឈុតកាហ្វេភ្នំពេញ",
    categoryId: "gifts",
    description: "Four roast profiles curated for corporate gifting.",
    active: false,
    imageLabel: "Gift box",
    variants: [
      {
        id: "var-gft-std",
        title: "Standard set",
        sku: "GFT-PNH-01",
        priceMinor: 2400,
        onHand: 0,
        reserved: 0,
        lowStockThreshold: 3,
      },
    ],
  },
  {
    id: "prod-palm-syrup",
    name: "Kampong Speu palm sugar syrup",
    nameKm: "ទឹកស្ករត្នោតកំពង់ស្ពឺ",
    categoryId: "pantry",
    description: "Slow-reduced organic palm nectar for cold brew and desserts.",
    active: true,
    imageLabel: "Syrup",
    variants: [
      {
        id: "var-syr-250",
        title: "250ml glass",
        sku: "PNT-PLM-250",
        priceMinor: 520,
        onHand: 36,
        reserved: 4,
        lowStockThreshold: 8,
      },
      {
        id: "var-syr-750",
        title: "750ml bar bottle",
        sku: "PNT-PLM-750",
        priceMinor: 1290,
        onHand: 8,
        reserved: 0,
        lowStockThreshold: 4,
      },
    ],
  },
]

export const WORST_CASE_PRODUCTS: ProductRecord[] = [
  {
    id: "worst-aleksandra-geisha",
    name: "Aleksandra Wiśniewska-Kowalczyk Reserve Single-Origin Geisha Coffee Selection",
    nameKm: "កាហ្វេពិសេស Aleksandra",
    categoryId: "coffee",
    description: "Wide price spread, huge stock, and unbreakable SKU.",
    active: true,
    imageLabel: "Geisha",
    variants: [
      {
        id: "w-v1",
        title: "Tasting sachet — 15g micro-lot sample with COA certificate",
        sku: "NORTHWIND-HOLDINGS-Q3-RESERVE-GEISHA-15G-SAMPLE-001",
        priceMinor: 50,
        onHand: 1200,
        reserved: 14,
        lowStockThreshold: 10,
      },
      {
        id: "w-v2",
        title: "Christopher Alexander Montgomery III Signature Collector Tin",
        sku: "NORTHWIND-GEISHA-COLLECTOR-TIN-UNBREAKABLE-SKU-002",
        priceMinor: 2450,
        onHand: 98,
        reserved: 2,
        lowStockThreshold: 5,
      },
      {
        id: "w-v3",
        title: "Wholesale pallet (100 × 1kg Nitrogen-flushed bags)",
        sku: "GEISHA-PALLET-100KG",
        priceMinor: 1234567890,
        onHand: 6,
        reserved: 4,
        lowStockThreshold: 5,
      },
      {
        id: "w-v4",
        title: "Limited emerald harvest",
        sku: "GEISHA-EMR-0",
        priceMinor: 6800,
        onHand: 0,
        reserved: 0,
        lowStockThreshold: 2,
      },
    ],
  },
  {
    id: "worst-khmer-matrix",
    name: "កាហ្វេទឹកដោះគោទឹកកកពិសេសប្រចាំហាង និងគ្រាប់លីងស្រស់ច្រើនរសជាតិ",
    nameKm: "កាហ្វេទឹកដោះគោទឹកកកពិសេសប្រចាំហាង",
    categoryId: "coffee",
    description: "12 variants testing expanded table height and tall Khmer script.",
    active: false,
    imageLabel: "Khmer",
    variants: Array.from({ length: 12 }, (_, idx) => ({
      id: `w-km-${idx + 1}`,
      title: `ទំហំទី ${idx + 1} · ជាមួយទឹកដោះគោខាប់និងគ្រឿងផ្សំពិសេស`,
      sku: `KHM-MATRIX-VAR-${String(idx + 1).padStart(2, "0")}`,
      priceMinor: 150 + idx * 75,
      onHand: idx === 0 ? 0 : idx < 4 ? 3 : 24,
      reserved: idx === 0 ? 0 : 1,
      lowStockThreshold: 5,
    })),
  },
  {
    id: "worst-single-letter",
    name: "J",
    nameKm: "J",
    categoryId: "misc",
    description: "One-letter name and single variant (non-expandable row test).",
    active: true,
    imageLabel: "J",
    variants: [
      {
        id: "w-j-1",
        title: "J",
        sku: "A",
        priceMinor: 100,
        onHand: 1,
        reserved: 0,
        lowStockThreshold: 2,
      },
    ],
  },
  {
    id: "worst-escaped-blank",
    name: "<script>alert(1)</script> &amp; **Raw Markdown Ceramic Mug**",
    nameKm: "<script>alert(1)</script>",
    categoryId: "merch",
    description: "Tests HTML escaping, whitespace SKU, and zero inventory.",
    active: true,
    imageLabel: "XSS",
    variants: [
      {
        id: "w-xss-1",
        title: "   ",
        sku: "   ",
        priceMinor: 999,
        onHand: 0,
        reserved: 0,
        lowStockThreshold: 5,
      },
      {
        id: "w-xss-2",
        title: "<b>Bold option</b>",
        sku: "XSS-MUG-2",
        priceMinor: 1299,
        onHand: 0,
        reserved: 0,
        lowStockThreshold: 5,
      },
    ],
  },
  {
    id: "worst-long-word",
    name: "Benachrichtigungseinstellungenüberprüfungspaket",
    nameKm: "Benachrichtigung",
    categoryId: "misc",
    description: "46-char unbreakable compound word.",
    active: true,
    imageLabel: "Long",
    variants: [
      {
        id: "w-lw-1",
        title: "Standard",
        sku: "DE-COMPOUND-01",
        priceMinor: 450,
        onHand: 15,
        reserved: 0,
        lowStockThreshold: 5,
      },
    ],
  },
  {
    id: "worst-viet-diacritics",
    name: "Đặng Thị Ngọc Hân Traditional Phin Drip Filter",
    nameKm: "Phin Drip",
    categoryId: "gear",
    description: "Stacked diacritics + equal prices across variants.",
    active: false,
    imageLabel: "Phin",
    variants: [
      {
        id: "w-vn-1",
        title: "Silver aluminum",
        sku: "PHN-SLV-1",
        priceMinor: 650,
        onHand: 40,
        reserved: 8,
        lowStockThreshold: 10,
      },
      {
        id: "w-vn-2",
        title: "Matte charcoal",
        sku: "PHN-CHR-2",
        priceMinor: 650,
        onHand: 40,
        reserved: 8,
        lowStockThreshold: 10,
      },
    ],
  },
]

export const ONE_PRODUCT_FIXTURE: ProductRecord[] = [DEMO_PRODUCTS[0]!]
