import type { NextConfig } from "next";

const WEBAPP_SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Content-Security-Policy",
    value:
      "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), geolocation=(), payment=(), usb=(), microphone=(self)",
  },
];

const nextConfig: NextConfig = {
  transpilePackages: ["@infinite/shared"],
  devIndicators: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: WEBAPP_SECURITY_HEADERS,
      },
    ];
  },
};

export default nextConfig;
