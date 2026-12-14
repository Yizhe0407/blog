import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  output: "standalone",
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "yizhe.dev",
      },
      {
        protocol: "https",
        hostname: "img.yizhe.dev",
      },
    ],
  },
}

export default nextConfig
