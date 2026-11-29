import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ["@workspace/ui", "@hangbong/contracts"],
  images: {
    formats: ["image/avif", "image/webp"],
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "@workspace/ui"],
    serverActions: {
      bodySizeLimit: "8mb",
    },
  },
}

export default nextConfig
