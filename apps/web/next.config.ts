import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: process.env.TAURI_BUILD === '1' ? 'export' : undefined,
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: 'https', hostname: 'shared.fastly.steamstatic.com' },
    ],
  },
};

export default nextConfig;
