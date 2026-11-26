import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  transpilePackages: ["@workspace/ui", "@hangbong/contracts"],
  experimental: {
    serverActions: {
      bodySizeLimit: "8mb",
    },
  },
}

export default nextConfig
