import type { NextConfig } from "next"
import createNextIntlPlugin from "next-intl/plugin"

import { loadRootEnv } from "./lib/load-root-env"
import { MOVED_ROUTES } from "./lib/moved-routes"
import { ensureSystemCaCertificates } from "./lib/system-ca"

loadRootEnv()
ensureSystemCaCertificates()

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts")

const isProduction = process.env.NODE_ENV === "production"

const BASE_SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ...(isProduction
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains",
        },
      ]
    : []),
]

const FRAME_DENY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
]

const NO_REFERRER_HEADERS = [{ key: "Referrer-Policy", value: "no-referrer" }]

const nextConfig: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ["@workspace/ui", "@hangbong/contracts"],
  outputFileTracingIncludes: {
    "/*": ["./messages/**/*.json"],
  },
  images: {
    formats: ["image/avif", "image/webp"],
  },
  async headers() {
    return [
      { source: "/:path*", headers: BASE_SECURITY_HEADERS },
      { source: "/dashboard/:path*", headers: FRAME_DENY_HEADERS },
      { source: "/admin/:path*", headers: FRAME_DENY_HEADERS },
      { source: "/settings/:path*", headers: FRAME_DENY_HEADERS },
      { source: "/onboarding/:path*", headers: FRAME_DENY_HEADERS },
      { source: "/login", headers: FRAME_DENY_HEADERS },
      { source: "/signup", headers: FRAME_DENY_HEADERS },
      { source: "/forgot-password", headers: FRAME_DENY_HEADERS },
      { source: "/reset-password", headers: FRAME_DENY_HEADERS },
      {
        source: "/invite/:path*",
        headers: [...FRAME_DENY_HEADERS, ...NO_REFERRER_HEADERS],
      },
      { source: "/pay/:path*", headers: NO_REFERRER_HEADERS },
      { source: "/track/:path*", headers: NO_REFERRER_HEADERS },
    ]
  },
  async redirects() {
    return MOVED_ROUTES.map((route) => ({ ...route, permanent: false }))
  },
  experimental: {
    optimizePackageImports: ["@remixicon/react", "@workspace/ui", "recharts"],
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
    serverActions: {
      bodySizeLimit: "8mb",
    },
  },
}

export default withNextIntl(nextConfig)
