import Image from "next/image"
import {
  Megaphone01Icon,
  Message01Icon,
  QrCodeIcon,
  Store01Icon,
  TruckDeliveryIcon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { COURIER_PARTNERS } from "@/components/marketing/demo-data"

const CAPABILITIES = [
  {
    title: "Telegram Mini App",
    detail:
      "Bilingual Khmer and English catalog with variant pricing, cart holds, and direct Telegram launch.",
    icon: Store01Icon,
  },
  {
    title: "Bakong KHQR settlement",
    detail:
      "Dynamic USD and KHR QR codes verified automatically across ABA, ACLEDA, Wing, and Bakong.",
    icon: QrCodeIcon,
  },
  {
    title: "Omnichannel inbox",
    detail:
      "Handle Telegram, Messenger, Instagram, and WhatsApp chats side by side with live order drafts.",
    icon: Message01Icon,
  },
  {
    title: "Customer CRM & loyalty",
    detail:
      "Save buyers automatically from /start, segment repeat shoppers, and reward points or coupons.",
    icon: UserGroupIcon,
  },
  {
    title: "Broadcasts & cart recovery",
    detail:
      "Schedule targeted restock blasts and follow up automatically on unpaid or abandoned checkouts.",
    icon: Megaphone01Icon,
  },
  {
    title: "Branches, couriers & tracking",
    detail:
      "Sync branch stock, attach local courier rate rules, and share public tracking links in chat.",
    icon: TruckDeliveryIcon,
  },
] as const

export function FeatureGrid() {
  return (
    <section
      id="features"
      aria-labelledby="features-heading"
      className="scroll-mt-20 border-b border-border-gray bg-bg-base text-text-primary"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-8 sm:py-24">
        <div className="max-w-xl">
          <h2
            id="features-heading"
            className="text-title-small-medium tracking-tight text-text-primary sm:text-3xl"
          >
            Everything a chat store needs
          </h2>
          <p className="mt-2 max-w-prose text-body-regular text-text-secondary">
            Storefront, payments, inbox, CRM, and dispatch connected in one system.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-border-gray bg-border-gray sm:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map((feature) => (
            <article
              key={feature.title}
              className="flex flex-col gap-3 bg-bg-primary p-6"
            >
              <HugeiconsIcon
                icon={feature.icon}
                strokeWidth={2}
                className="size-5 shrink-0 text-blue-emphasis"
                aria-hidden="true"
              />
              <h3 className="text-body-regular-medium text-text-primary">
                {feature.title}
              </h3>
              <p className="max-w-prose text-body-small-regular leading-relaxed text-text-secondary">
                {feature.detail}
              </p>
            </article>
          ))}
        </div>

        <div className="mt-12 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-body-small-regular text-text-secondary">
            Pre-configured local courier presets across Cambodia
          </p>
          <ul className="flex flex-wrap items-center gap-3">
            {COURIER_PARTNERS.map((partner) => (
              <li
                key={partner.name}
                className="inline-flex items-center gap-2 rounded-lg bg-bg-secondary px-2.5 py-1.5"
              >
                <span className="relative size-5 shrink-0 overflow-hidden rounded-sm bg-text-white outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10">
                  <Image
                    src={partner.logoSrc}
                    alt={partner.name}
                    fill
                    sizes="20px"
                    className="object-contain p-0.5"
                  />
                </span>
                <span className="text-body-mini-medium text-text-secondary">
                  {partner.name}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
