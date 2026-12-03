import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dev server allows `localhost` only. Agents and browsers that open
  // 127.0.0.1 are otherwise blocked from dev assets, so the page never hydrates.
  allowedDevOrigins: ['127.0.0.1'],
};

export default nextConfig;
