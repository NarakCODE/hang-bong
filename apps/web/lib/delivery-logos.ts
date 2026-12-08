export const DELIVERY_PROVIDER_LOGO_PATHS: Readonly<Record<string, string>> = {
  vireak_buntham: "/couriers/vireak_buntham.png",
  jnt_express: "/couriers/jnt_express.png",
  capitol_express: "/couriers/capitol_express.png",
  zto_express: "/couriers/zto_express.png",
  kerry_express: "/couriers/kerry_express.png",
  ce_express: "/couriers/ce_express.png",
  grab_express: "/couriers/grab_express.png",
  l192_express: "/couriers/l192_express.png",
  cambodia_post: "/couriers/cambodia_post.png",
  tl_express: "/couriers/tl_express.png",
}

export function getDeliveryProviderLogoUrl(
  code?: string | null
): string | null {
  if (!code) return null
  const normalized = code.trim().toLowerCase()
  return DELIVERY_PROVIDER_LOGO_PATHS[normalized] ?? null
}
