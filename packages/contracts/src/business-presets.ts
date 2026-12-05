import { z } from "zod"

import { defaultBotUiConfig, type BotUiConfig } from "./bot-ui.js"
import { defaultUiConfig, type UiConfig } from "./ui-config.js"

export const BUSINESS_TYPES = [
  "clothing_fashion",
  "electronics_gadgets",
  "accessories_jewelry",
  "food_beverage",
  "beauty_skincare",
  "digital_goods",
  "services_bookings",
  "general_retail",
] as const

export const businessTypeSchema = z.enum(BUSINESS_TYPES)
export type BusinessType = z.infer<typeof businessTypeSchema>

export const onboardingMetaSchema = z.object({
  presetVersion: z.number().int().min(1).default(1),
  completedSteps: z
    .array(z.string().trim().min(1).max(40))
    .max(20)
    .default([]),
  skippedSteps: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  dismissedAt: z.string().nullable().optional(),
})

export type OnboardingMeta = z.infer<typeof onboardingMetaSchema>

export type StarterCategorySeed = {
  name: string
  nameKm: string
}

export type BusinessPreset = {
  id: BusinessType
  label: string
  description: string
  defaultFulfillmentType: "physical" | "digital_key" | "service"
  starterCategories: StarterCategorySeed[]
  uiConfig: Pick<
    UiConfig,
    "productLayout" | "outOfStockBehavior" | "checkoutFields"
  >
  includeKeysMenu: boolean
  recommendedFeatures: string[]
  variantHints: string[]
}

export const BUSINESS_TYPE_PRESETS: Record<BusinessType, BusinessPreset> = {
  clothing_fashion: {
    id: "clothing_fashion",
    label: "Clothing & fashion",
    description: "Apparel, footwear, and seasonal collections with size variants",
    defaultFulfillmentType: "physical",
    starterCategories: [
      { name: "Tops", nameKm: "អាវ" },
      { name: "Bottoms", nameKm: "ខោ" },
      { name: "Dresses", nameKm: "រ៉ូប" },
      { name: "Outerwear", nameKm: "អាវក្រៅ" },
      { name: "Footwear", nameKm: "ស្បែកជើង" },
    ],
    uiConfig: {
      productLayout: "grid_2col",
      outOfStockBehavior: "show_badge",
      checkoutFields: { phone: true, address: true, note: true },
    },
    includeKeysMenu: false,
    recommendedFeatures: ["Size and color variants", "Delivery zones", "Broadcasts"],
    variantHints: ["S / M / L / XL", "Black / White / Navy"],
  },
  electronics_gadgets: {
    id: "electronics_gadgets",
    label: "Electronics & gadgets",
    description: "Phones, laptops, audio gear, and tech accessories with SKUs",
    defaultFulfillmentType: "physical",
    starterCategories: [
      { name: "Phones", nameKm: "ទូរស័ព្ទ" },
      { name: "Laptops", nameKm: "កុំព្យូទ័រ" },
      { name: "Audio", nameKm: "សំឡេង និងកាស" },
      { name: "Chargers & Cables", nameKm: "ឆ្នាំងសាក និងខ្សែ" },
      { name: "Accessories", nameKm: "គ្រឿងបន្លាស់" },
    ],
    uiConfig: {
      productLayout: "featured_cards",
      outOfStockBehavior: "show_badge",
      checkoutFields: { phone: true, address: true, note: true },
    },
    includeKeysMenu: false,
    recommendedFeatures: ["SKU stock tracking", "ABA PayWay checkout", "Warranty notes"],
    variantHints: ["128GB / 256GB", "Graphite / Silver"],
  },
  accessories_jewelry: {
    id: "accessories_jewelry",
    label: "Accessories & jewelry",
    description: "Bags, watches, jewelry, and gift items ready for chat orders",
    defaultFulfillmentType: "physical",
    starterCategories: [
      { name: "Bags", nameKm: "កាបូប" },
      { name: "Watches", nameKm: "នាឡិកា" },
      { name: "Jewelry", nameKm: "គ្រឿងអលង្ការ" },
      { name: "Eyewear", nameKm: "វ៉ែនតា" },
      { name: "Gift Sets", nameKm: "ឈុតកាដូ" },
    ],
    uiConfig: {
      productLayout: "grid_2col",
      outOfStockBehavior: "show_badge",
      checkoutFields: { phone: true, address: true, note: true },
    },
    includeKeysMenu: false,
    recommendedFeatures: ["Finish and color variants", "Gift note field", "Inbox replies"],
    variantHints: ["Gold / Silver", "Small / Medium"],
  },
  food_beverage: {
    id: "food_beverage",
    label: "Food & beverage",
    description: "Drinks, meals, bakery items, and quick local delivery menus",
    defaultFulfillmentType: "physical",
    starterCategories: [
      { name: "Drinks", nameKm: "ភេសជ្ជៈ" },
      { name: "Mains", nameKm: "អាហារចម្បង" },
      { name: "Desserts", nameKm: "បង្អែម" },
      { name: "Combos", nameKm: "ឈុតពិសេស" },
      { name: "Add-ons", nameKm: "បន្ថែម" },
    ],
    uiConfig: {
      productLayout: "list_compact",
      outOfStockBehavior: "hide",
      checkoutFields: { phone: true, address: true, note: true },
    },
    includeKeysMenu: false,
    recommendedFeatures: ["Quick POS orders", "Delivery zones", "Portion variants"],
    variantHints: ["Regular / Large", "Hot / Iced"],
  },
  beauty_skincare: {
    id: "beauty_skincare",
    label: "Beauty & skincare",
    description: "Skincare routines, cosmetics, fragrance, and care bundles",
    defaultFulfillmentType: "physical",
    starterCategories: [
      { name: "Skincare", nameKm: "ថែរក្សាស្បែក" },
      { name: "Makeup", nameKm: "គ្រឿងសំអាង" },
      { name: "Haircare", nameKm: "ថែរក្សាសក់" },
      { name: "Fragrance", nameKm: "ទឹកអប់" },
      { name: "Sets", nameKm: "ឈុតផលិតផល" },
    ],
    uiConfig: {
      productLayout: "grid_2col",
      outOfStockBehavior: "show_badge",
      checkoutFields: { phone: true, address: true, note: true },
    },
    includeKeysMenu: false,
    recommendedFeatures: ["Shade and volume variants", "Restock broadcasts", "KHQR checkout"],
    variantHints: ["30ml / 50ml", "Natural / Warm"],
  },
  digital_goods: {
    id: "digital_goods",
    label: "Digital goods & keys",
    description: "Instant-delivery license keys, top-ups, and subscriptions",
    defaultFulfillmentType: "digital_key",
    starterCategories: [
      { name: "Gift Cards", nameKm: "កាតអំណោយ" },
      { name: "Game Top-ups", nameKm: "បញ្ចូលទឹកប្រាក់ហ្គេម" },
      { name: "Subscriptions", nameKm: "ការជាវប្រចាំ" },
      { name: "Software Keys", nameKm: "កូដកម្មវិធី" },
    ],
    uiConfig: {
      productLayout: "featured_cards",
      outOfStockBehavior: "show_badge",
      checkoutFields: { phone: false, address: false, note: true },
    },
    includeKeysMenu: true,
    recommendedFeatures: ["Digital key vault", "Customer wallet", "Instant KHQR"],
    variantHints: ["1 Month / 1 Year", "Global / Region"],
  },
  services_bookings: {
    id: "services_bookings",
    label: "Services & bookings",
    description: "Consultations, appointments, and packages without physical stock",
    defaultFulfillmentType: "service",
    starterCategories: [
      { name: "Consultations", nameKm: "ការប្រឹក្សា" },
      { name: "Packages", nameKm: "កញ្ចប់សេវាកម្ម" },
      { name: "Sessions", nameKm: "វគ្គសេវាកម្ម" },
      { name: "Add-on Services", nameKm: "សេវាបន្ថែម" },
    ],
    uiConfig: {
      productLayout: "list_compact",
      outOfStockBehavior: "show_badge",
      checkoutFields: { phone: true, address: false, note: true },
    },
    includeKeysMenu: false,
    recommendedFeatures: ["Zero-stock services", "Chat payment links", "Inbox scheduling"],
    variantHints: ["30 min / 60 min", "Standard / VIP"],
  },
  general_retail: {
    id: "general_retail",
    label: "General retail",
    description: "Flexible catalog setup for multi-category everyday merchandise",
    defaultFulfillmentType: "physical",
    starterCategories: [
      { name: "Featured", nameKm: "ណែនាំពិសេស" },
      { name: "New Arrivals", nameKm: "ទំនិញថ្មី" },
      { name: "Best Sellers", nameKm: "លក់ដាច់បំផុត" },
      { name: "Deals", nameKm: "បញ្ចុះតម្លៃ" },
    ],
    uiConfig: {
      productLayout: "grid_2col",
      outOfStockBehavior: "show_badge",
      checkoutFields: { phone: true, address: true, note: true },
    },
    includeKeysMenu: false,
    recommendedFeatures: ["Flexible catalog", "POS & orders", "Delivery zones"],
    variantHints: ["Standard", "Pack of 2"],
  },
}

export const BUSINESS_TYPE_LIST: BusinessPreset[] = BUSINESS_TYPES.map(
  (type) => BUSINESS_TYPE_PRESETS[type]
)

export function getBusinessPreset(
  type: BusinessType | string | null | undefined
): BusinessPreset {
  if (type && type in BUSINESS_TYPE_PRESETS) {
    return BUSINESS_TYPE_PRESETS[type as BusinessType]
  }
  return BUSINESS_TYPE_PRESETS.general_retail
}

export function buildPresetUiConfig(
  storeName: string,
  businessType: BusinessType | string | null | undefined
): UiConfig {
  const preset = getBusinessPreset(businessType)
  const base = defaultUiConfig(storeName)
  return {
    ...base,
    productLayout: preset.uiConfig.productLayout,
    outOfStockBehavior: preset.uiConfig.outOfStockBehavior,
    checkoutFields: { ...preset.uiConfig.checkoutFields },
  }
}

export function buildPresetBotUiConfig(
  storeName: string,
  businessType: BusinessType | string | null | undefined
): BotUiConfig {
  const preset = getBusinessPreset(businessType)
  const base = defaultBotUiConfig(storeName)
  return {
    ...base,
    persistentMenu: preset.includeKeysMenu
      ? base.persistentMenu
      : base.persistentMenu.filter((item) => item.action !== "keys"),
  }
}

export function isNewOAuthPasswordSetupRequired(input: {
  hasPassword: boolean
  storeCount: number
}): boolean {
  return !input.hasPassword && input.storeCount === 0
}
