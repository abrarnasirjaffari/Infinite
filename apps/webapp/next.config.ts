import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@infinite/shared"],
  devIndicators: false,
};

export default nextConfig;
