import type { Metadata } from "next"
import Link from "next/link"
import { HangBongLogo } from "@/components/brand/hangbong-logo"
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft02Icon } from "@hugeicons/core-free-icons";

export const metadata: Metadata = {
  title: "Terms of service · HangBong",
  description: "Terms governing merchant workspaces, storefronts, and billing on HangBong.",
}

export default function TermsPage() {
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
            Terms of service
          </h1>
          <p className="text-body-small-regular text-text-secondary">
            Effective 2026 · Governs access to HangBong merchant tools and connected storefronts.
          </p>
        </div>

        <section className="flex flex-col gap-2">
          <h2 className="text-body-regular-medium text-text-primary">
            1. Merchant responsibilities
          </h2>
          <p className="text-body-small-regular text-text-secondary">
            Merchants are responsible for catalog accuracy, order fulfillment, customer support, and complying with applicable laws for goods sold through connected channels.
          </p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-body-regular-medium text-text-primary">
            2. Settlements and fees
          </h2>
          <p className="text-body-small-regular text-text-secondary">
            HangBong does not take per-order commission. Subscription fees apply according to your active workspace plan, while direct Bakong KHQR funds settle to your configured account.
          </p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-body-regular-medium text-text-primary">
            3. Workspace security
          </h2>
          <p className="text-body-small-regular text-text-secondary">
            Store owners manage team invitations, role permissions, and connected bot credentials inside their dashboard settings.
          </p>
        </section>
      </main>
    </div>
  )
}
