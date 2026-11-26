import { z } from "zod"

export const accentPresetSchema = z.enum([
  "cobalt",
  "green",
  "orange",
  "amber",
  "purple",
])
export const productLayoutSchema = z.enum([
  "grid_2col",
  "list_compact",
  "featured_cards",
])
export const radiusStyleSchema = z.enum(["sharp", "rounded", "pill"])

export const uiConfigSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
  tagline: z.string().trim().max(160),
  announcement: z.string().trim().max(240),
  showAnnouncement: z.boolean(),
  accentPreset: accentPresetSchema,
  productLayout: productLayoutSchema,
  radius: radiusStyleSchema,
  outOfStockBehavior: z.enum(["show_badge", "hide"]),
  checkoutFields: z.object({
    phone: z.boolean(),
    address: z.boolean(),
    note: z.boolean(),
  }),
})

export type UiConfig = z.infer<typeof uiConfigSchema>

export function defaultUiConfig(displayName: string): UiConfig {
  return {
    displayName,
    tagline: "",
    announcement: "",
    showAnnouncement: false,
    accentPreset: "cobalt",
    productLayout: "grid_2col",
    radius: "rounded",
    outOfStockBehavior: "show_badge",
    checkoutFields: {
      phone: true,
      address: true,
      note: true,
    },
  }
}
