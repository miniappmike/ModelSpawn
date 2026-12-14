import type { NextConfig } from "next";

// 16 MB so an admin can upload a marketplace preview (up to 15 MB) through a server action.
const config: NextConfig = {
  experimental: { serverActions: { bodySizeLimit: "16mb" } },
  // The SpicyAPI SDK reads files next to itself at runtime, so it is loaded from node_modules instead of bundled.
  serverExternalPackages: ["@spicyapi/sdk"],
  // The New Drop flyer picture is drawn on the server with these fonts.
  outputFileTracingIncludes: { "/api/email/flyer/*": ["./src/assets/fonts/**", "./public/email/**"] },
  // The signed-in dashboard used to live at /home; old links and bookmarks still land on it.
  async redirects() {
    return [{ source: "/home", destination: "/dashboard", permanent: true }];
  },
};

export default config;
