import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Sem `output: "standalone"`: o app roda com `next start` (npm/bun, Windows/Linux)
  // e na Vercel. O bundle standalone não era consumido por nenhum Dockerfile.
  reactStrictMode: false,
};

export default nextConfig;
