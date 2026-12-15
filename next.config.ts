import type { NextConfig } from "next";
import { validatePublicSupabaseKey } from "./game/public-config";

validatePublicSupabaseKey(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  ...(process.env.SURAT_DIST_DIR?{distDir:process.env.SURAT_DIST_DIR}:{}),
  async headers() {
    return [
      { source: "/data/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=86400" }] },
      { source: "/:asset(models|garage|audio|workers)/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=86400" }] },
    ];
  },
};

export default config;
