import type { BadgeType } from "@workspace/ui/components/ui/badge"

import type { StoreRole } from "@/lib/hangbong-types"

export const ROLE_BADGE_TYPES: Record<StoreRole, BadgeType> = {
  owner: "blue",
  manager: "purple",
  cashier: "green",
  fulfillment: "amber",
  catalog_editor: "gray",
}
