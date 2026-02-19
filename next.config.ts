import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  allowedDevOrigins: [
    'preview-chat-48001cb3-e55d-4ee5-864c-dd6573b2d755.space.z.ai',
    '.space.z.ai',
    'localhost'
  ],
};

export default nextConfig;
