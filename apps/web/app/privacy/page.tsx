import type { Metadata } from "next"
import Link from "next/link"
import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft02Icon } from "@hugeicons/core-free-icons";

export const metadata: Metadata = {
  title: "Privacy policy · HangBong",
  description: "How HangBong collects, processes, and safeguards merchant and shopper data.",
}

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-bg-primary text-text-primary">
      <header className="border-b border-border-gray bg-bg-primary">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-5 sm:px-8">
          <Link href="/" aria-label="HangBong home" className="flex items-center">
            <HangBongLogo className="h-5 w-auto text-text-primary" />
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-body-small-medium text-text-secondary transition-colors duration-150 ease-out hover:text-text-primary"
          >
            <HugeiconsIcon icon={ArrowLeft02Icon} strokeWidth={2} className="size-4" aria-hidden="true" />
            <span>Back to home</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-5 py-10 sm:px-8">
        <div className="flex flex-col gap-2">
          <h1 className="text-title-medium-medium text-text-primary">
            Privacy policy
          </h1>
          <p className="text-body-small-regular text-text-secondary">
            Effective 2026 · Applies to HangBong merchant workspaces and Mini App storefronts.
          </p>
        </div>

        <section className="flex flex-col gap-2">
          <h2 className="text-body-regular-medium text-text-primary">
            1. Information we collect
          </h2>
          <p className="text-body-small-regular text-text-secondary">
            We store merchant account details, store configuration, product catalogs, order records, and connected channel identifiers solely to operate your storefront and inbox workflows.
          </p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-body-regular-medium text-text-primary">
            2. Payments and verification
          </h2>
          <p className="text-body-small-regular text-text-secondary">
            Bakong KHQR transaction references and uploaded transfer slips are retained within the store workspace so staff can verify settlement and reconcile orders.
          </p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-body-regular-medium text-text-primary">
            3. Credentials and access control
          </h2>
          <p className="text-body-small-regular text-text-secondary">
            Connected channel tokens are encrypted at rest and scoped to authorized team roles configured by the store owner.
          </p>
        </section>
      </main>
    </div>
  )
}
