import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Signed-in pages render in the browser: the access token lives only in memory (PRD §6.1),
  // so there is no server-rendered shell for Cache Components or partial prefetching to build.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
