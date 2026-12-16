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

const coverImageUrlSchema = z
  .string()
  .trim()
  .max(2000)
  .refine(
    (value) =>
      value.startsWith("https://") ||
      value.startsWith("http://") ||
      value.startsWith("/media/") ||
      value.startsWith("/api/media/") ||
      value.startsWith("r2:"),
    "Invalid cover image URL"
  )

export const uiConfigSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
  tagline: z.string().trim().max(160),
  announcement: z.string().trim().max(240),
  showAnnouncement: z.boolean(),
  coverImageUrl: coverImageUrlSchema.nullable().optional(),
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
    coverImageUrl: null,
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
