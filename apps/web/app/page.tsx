import type { Metadata } from "next"
import { cookies } from "next/headers"
import { getLocale } from "next-intl/server"

import { LANDING_COPY } from "@/components/marketing/landing-copy"
import { SaasLandingPage } from "@/components/marketing/saas-landing-page"
import "@/components/marketing/sky-landing.css"
import { landingPath } from "@/lib/models/access"
import { readAccessClaims } from "@/lib/models/session"
import { resolveSupportedLocale } from "@/src/i18n/config"

const SESSION_COOKIE = "hb_session"

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveSupportedLocale(await getLocale())
  const copy = LANDING_COPY[locale].metadata

  return {
    title: copy.title,
    description: copy.description,
  }
}

export default async function HomePage() {
  const [cookieStore, rawLocale] = await Promise.all([cookies(), getLocale()])
  const locale = resolveSupportedLocale(rawLocale)
  const claims = readAccessClaims(cookieStore.get(SESSION_COOKIE)?.value)
  const signedIn = Boolean(claims)
  const dashboardHref = claims
    ? landingPath(claims.platformRole, claims.amr)
    : "/dashboard"

  return (
    <SaasLandingPage
      signedIn={signedIn}
      dashboardHref={dashboardHref}
      initialLocale={locale}
    />
  )
}
