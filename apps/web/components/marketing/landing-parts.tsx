import type { CSSProperties, ReactNode } from "react"
import Image from "next/image"

import { cx } from "@workspace/ui/utils/cx"
import { QR_PATH, QR_SIZE } from "@/components/marketing/demo-qr"

export type MotionVarName =
  | "--delay"
  | "--enter-x"
  | "--enter-y"
  | "--enter-dur"
  | "--exit-x"
  | "--exit-y"
  | "--exit-dur"
  | "--bubble-dur"
  | "--bubble-y"
  | "--bubble-scale"

/** Typed CSS custom properties for marketing choreography classes in globals.css. */
export function motionVars(
  vars: Partial<Record<MotionVarName, string>>
): CSSProperties {
  return vars as CSSProperties
}

const PHOTOS = {
  shophouse: { src: "/editorial/auth-shophouse-dusk.jpg", w: 1530, h: 2720 },
  city: { src: "/landing/evening/city.jpg", w: 1376, h: 768 },
  khqr: { src: "/landing/evening/khqr.jpg", w: 1100, h: 1956 },
  packing: { src: "/landing/evening/packing.jpg", w: 1100, h: 1956 },
  parcels: { src: "/landing/evening/parcels.jpg", w: 1024, h: 1024 },
  cafe: { src: "/landing/evening/cafe.jpg", w: 864, h: 1152 },
  logo: { src: "/landing/evening/logo.jpg", w: 400, h: 400 },
  watch: { src: "/landing/evening/watch.jpg", w: 480, h: 480 },
  headphones: { src: "/landing/evening/headphones.jpg", w: 480, h: 480 },
  camera: { src: "/landing/evening/camera.jpg", w: 480, h: 480 },
  cardholder: { src: "/landing/evening/cardholder.jpg", w: 480, h: 480 },
  serum: { src: "/landing/evening/serum.jpg", w: 480, h: 480 },
  cream: { src: "/landing/evening/cream.jpg", w: 480, h: 480 },
} as const

export type PhotoId = keyof typeof PHOTOS

export function Photo({
  id,
  alt = "",
  sizes,
  priority,
  position,
  className,
}: {
  id: PhotoId
  alt?: string
  /** How wide the photo is on screen, so the browser picks a file to match. */
  sizes: string
  priority?: boolean
  position?: string
  className?: string
}) {
  const photo = PHOTOS[id]
  return (
    <Image
      src={photo.src}
      alt={alt}
      width={photo.w}
      height={photo.h}
      sizes={sizes}
      priority={priority}
      style={position ? { objectPosition: position } : undefined}
      className={cx("object-cover", className)}
    />
  )
}

export const COURIERS = [
  { id: "jnt_express", name: "J&T Express" },
  { id: "vireak_buntham", name: "Vireak Buntham" },
  { id: "grab_express", name: "GrabExpress" },
  { id: "ce_express", name: "CE Express" },
  { id: "kerry_express", name: "Kerry Express" },
  { id: "cambodia_post", name: "Cambodia Post" },
] as const

export function CourierLogo({
  id,
  className,
}: {
  id: (typeof COURIERS)[number]["id"]
  className?: string
}) {
  return (
    <Image
      src={`/couriers/${id}.png`}
      alt=""
      width={88}
      height={88}
      className={cx(
        "size-8 shrink-0 rounded-lg bg-white object-contain",
        className
      )}
    />
  )
}

/** KHQR stays dark on white in both themes, so phones can scan it. */
export function DemoKhqr({
  amount,
  badge,
  alt,
  className,
}: {
  amount: string
  badge: string
  alt: string
  className?: string
}) {
  return (
    <div
      className={cx(
        "overflow-hidden rounded-2xl bg-white text-neutral-950 shadow-md",
        className
      )}
    >
      <div className="flex items-center justify-between bg-[#e1232e] px-4 py-2 text-white">
        <span className="text-body-semibold">KHQR</span>
        <span className="text-caption-1-medium">{badge}</span>
      </div>
      <div className="px-4 pt-3">
        <p className="text-caption-1-medium text-neutral-600">Sala Goods</p>
        <p className="text-title-3-semibold tabular-nums">{amount}</p>
      </div>
      <svg
        viewBox={`0 0 ${QR_SIZE} ${QR_SIZE}`}
        className="mx-auto block w-full p-4"
        shapeRendering="crispEdges"
        role="img"
        aria-label={alt}
      >
        <path d={QR_PATH} fill="#0a0a0a" />
      </svg>
    </div>
  )
}

/** Khmer stacks marks above and below its letters, so its lines stay apart. */
export function LandingHeading({
  isKm,
  id,
  className,
  children,
}: {
  isKm: boolean
  id?: string
  className?: string
  children: ReactNode
}) {
  return (
    <h2
      id={id}
      className={cx(
        "font-medium",
        isKm
          ? "text-[clamp(1.75rem,3.6vw,2.75rem)] leading-normal"
          : "text-[clamp(2rem,4.5vw,3.5rem)] leading-tight tracking-[-0.03em]",
        className
      )}
    >
      {children}
    </h2>
  )
}
