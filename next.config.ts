import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // A parent-level lockfile exists on this machine; pin tracing to this project.
  outputFileTracingRoot: path.resolve(__dirname),
  // Argon2id verification uses a native prebuilt module on the server only.
  serverExternalPackages: ["@node-rs/argon2"],
  experimental: {
    // Keep the client router cache warm so back/forward and repeat clicks are instant.
    staleTimes: { dynamic: 30, static: 180 },
  },
};

export default nextConfig;
