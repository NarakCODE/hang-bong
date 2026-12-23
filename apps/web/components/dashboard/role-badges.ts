import type { ChipTone } from "@/lib/chip-color"
import type { StoreRole } from "@/lib/hangbong-types"

export const ROLE_BADGE_TYPES: Record<StoreRole, ChipTone> = {
  owner: "blue",
  manager: "purple",
  cashier: "green",
  fulfillment: "amber",
  catalog_editor: "gray",
}
