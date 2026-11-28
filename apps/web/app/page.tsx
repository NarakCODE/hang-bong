import type { Metadata } from "next"
import { Playfair_Display } from "next/font/google"
import { cookies } from "next/headers"

import { SaasLandingPage } from "@/components/marketing/saas-landing-page"
import { landingPath } from "@/lib/models/access"
import { readAccessClaims } from "@/lib/models/session"

const playfairDisplay = Playfair_Display({
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
  variable: "--font-editorial",
})

export const metadata: Metadata = {
  title: "HangBong: Telegram Mini App commerce and KHQR checkout",
  description:
    "Sell inside Telegram with a bilingual Khmer and English Mini App storefront, instant Bakong KHQR settlement, and multi-branch inventory controls.",
}

const SESSION_COOKIE = "hb_session"

export default async function HomePage() {
  const cookieStore = await cookies()
  const claims = readAccessClaims(cookieStore.get(SESSION_COOKIE)?.value)
  const signedIn = Boolean(claims)
  const dashboardHref = claims
    ? landingPath(claims.platformRole, claims.amr)
    : "/dashboard"

  return (
    <SaasLandingPage
      signedIn={signedIn}
      dashboardHref={dashboardHref}
      editorialFontClass={playfairDisplay.variable}
    />
  )
}
