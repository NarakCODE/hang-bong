import type { NextConfig } from "next"
import createNextIntlPlugin from "next-intl/plugin"

import { loadRootEnv } from "./lib/load-root-env"
import { MOVED_ROUTES } from "./lib/moved-routes"
import { ensureSystemCaCertificates } from "./lib/system-ca"

loadRootEnv()
ensureSystemCaCertificates()

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts")

const nextConfig: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ["@workspace/ui", "@hangbong/contracts"],
  outputFileTracingIncludes: {
    "/*": ["./messages/**/*.json"],
  },
  images: {
    formats: ["image/avif", "image/webp"],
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
