export const PLATFORM_ROLES = [
  "user",
  "platform_support",
  "platform_admin",
  "super_admin",
] as const
export type PlatformRole = (typeof PLATFORM_ROLES)[number]

export const PLATFORM_PERMISSIONS = [
  "stores:read",
  "stores:suspend",
  "entitlements:write",
  "impersonate:create",
  "audit:read",
  "users:manage",
  "billing:read",
  "billing:verify",
  "platform_qr:write",
] as const
export type PlatformPermission = (typeof PLATFORM_PERMISSIONS)[number]

export const PLATFORM_ROLE_PERMISSIONS = {
  user: [],
  platform_support: ["stores:read", "audit:read"],
  platform_admin: [
    "stores:read",
    "stores:suspend",
    "entitlements:write",
    "impersonate:create",
    "audit:read",
    "billing:read",
  ],
  super_admin: [
    "stores:read",
    "stores:suspend",
    "entitlements:write",
    "impersonate:create",
    "audit:read",
    "users:manage",
    "billing:read",
    "billing:verify",
    "platform_qr:write",
  ],
} as const satisfies Record<PlatformRole, readonly PlatformPermission[]>

export const STORE_ROLES = [
  "owner",
  "manager",
  "cashier",
  "fulfillment",
  "catalog_editor",
] as const
export type StoreRole = (typeof STORE_ROLES)[number]

export const STORE_PERMISSIONS = [
  "analytics:view",
  "orders:view",
  "orders:view_all",
  "orders:verify_payment",
  "payment:verify",
  "orders:fulfill",
  "orders:cancel",
  "inbox:view",
  "inbox:reply",
  "catalog:view",
  "catalog:edit",
  "media:delete",
  "inventory:adjust",
  "builder:edit",
  "team:view",
  "team:invite_all",
  "team:invite_below_manager",
  "settings:bot",
  "settings:channels",
  "settings:delivery",
  "settings:payment",
  "settings:billing",
  "orders:override_delivery_fee",
  "finance:view",
  "finance:refund",
  "finance:export",
  "customers:view",
  "customers:edit",
  "broadcasts:view",
  "broadcasts:send",
  "webhooks:manage",
] as const
export type StorePermission = (typeof STORE_PERMISSIONS)[number]

export const ROLE_PERMISSIONS = {
  owner: [
    "analytics:view",
    "orders:view",
    "orders:view_all",
    "orders:verify_payment",
    "payment:verify",
    "orders:fulfill",
    "orders:cancel",
    "inbox:view",
    "inbox:reply",
    "catalog:view",
    "catalog:edit",
    "media:delete",
    "inventory:adjust",
    "builder:edit",
    "team:view",
    "team:invite_all",
    "team:invite_below_manager",
    "settings:bot",
    "settings:channels",
    "settings:delivery",
    "settings:payment",
    "settings:billing",
    "orders:override_delivery_fee",
    "finance:view",
    "finance:refund",
    "finance:export",
    "customers:view",
    "customers:edit",
    "broadcasts:view",
    "broadcasts:send",
    "webhooks:manage",
  ],
  manager: [
    "analytics:view",
    "orders:view",
    "orders:view_all",
    "orders:verify_payment",
    "payment:verify",
    "orders:fulfill",
    "orders:cancel",
    "inbox:view",
    "inbox:reply",
    "catalog:view",
    "catalog:edit",
    "media:delete",
    "inventory:adjust",
    "builder:edit",
    "team:view",
    "team:invite_below_manager",
    "settings:delivery",
    "orders:override_delivery_fee",
    "finance:view",
    "finance:refund",
    "finance:export",
    "customers:view",
    "customers:edit",
    "broadcasts:view",
    "broadcasts:send",
    "webhooks:manage",
  ],
  cashier: [
    "orders:view",
    "orders:view_all",
    "orders:verify_payment",
    "payment:verify",
    "orders:fulfill",
    "inbox:view",
    "inbox:reply",
    "catalog:view",
    "finance:view",
    "customers:view",
  ],
  fulfillment: [
    "orders:view",
    "orders:fulfill",
    "inbox:view",
    "inbox:reply",
    "catalog:view",
    "inventory:adjust",
  ],
  catalog_editor: ["catalog:view", "catalog:edit", "builder:edit"],
} as const satisfies Record<StoreRole, readonly StorePermission[]>

const PLATFORM_SETS: Record<PlatformRole, ReadonlySet<PlatformPermission>> = {
  user: new Set(PLATFORM_ROLE_PERMISSIONS.user),
  platform_support: new Set(PLATFORM_ROLE_PERMISSIONS.platform_support),
  platform_admin: new Set(PLATFORM_ROLE_PERMISSIONS.platform_admin),
  super_admin: new Set(PLATFORM_ROLE_PERMISSIONS.super_admin),
}

const STORE_SETS: Record<StoreRole, ReadonlySet<StorePermission>> = {
  owner: new Set(ROLE_PERMISSIONS.owner),
  manager: new Set(ROLE_PERMISSIONS.manager),
  cashier: new Set(ROLE_PERMISSIONS.cashier),
  fulfillment: new Set(ROLE_PERMISSIONS.fulfillment),
  catalog_editor: new Set(ROLE_PERMISSIONS.catalog_editor),
}

export const WRITE_STORE_PERMISSIONS: ReadonlySet<StorePermission> =
  new Set<StorePermission>([
    "orders:verify_payment",
    "payment:verify",
    "orders:fulfill",
    "orders:cancel",
    "inbox:reply",
    "catalog:edit",
    "media:delete",
    "inventory:adjust",
    "builder:edit",
    "team:invite_all",
    "team:invite_below_manager",
    "settings:bot",
    "settings:channels",
    "settings:delivery",
    "settings:payment",
    "settings:billing",
    "orders:override_delivery_fee",
    "finance:refund",
    "customers:edit",
    "broadcasts:send",
    "webhooks:manage",
  ])

export function hasPlatformPermission(
  role: PlatformRole,
  permission: PlatformPermission
): boolean {
  return PLATFORM_SETS[role].has(permission)
}

export function hasStorePermission(
  role: StoreRole,
  permission: StorePermission
): boolean {
  return STORE_SETS[role].has(permission)
}
