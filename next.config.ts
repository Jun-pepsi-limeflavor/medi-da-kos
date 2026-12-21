import type { NextConfig } from "next";

/**
 * Brand card QR code (2026-12-22): the printed URL https://www.medidakos.com/card never changes, only this
 * destination does. Temporary (307) so browsers do not cache it and a later change applies at once.
 * Campaign parameters can be added here later (e.g. "/?utm_source=…"); a visitor's own query string is kept.
 */
const BRAND_CARD_DESTINATION = "/";

const nextConfig: NextConfig = {
  // Pages of the previous site that the renewal removed (destinations confirmed 2026-11-13). Query strings (UTM)
  // pass through. /test and /admin/* stay 404 on purpose.
  async redirects() {
    return [
      // Confirmed, permanent (308)
      { source: "/business", destination: "/about-us", permanent: true },
      { source: "/process", destination: "/services#how-it-works", permanent: true },
      { source: "/how-it-works", destination: "/services#how-it-works", permanent: true },
      { source: "/landing/catalog", destination: "/portfolio", permanent: true },
      { source: "/compare", destination: "/services", permanent: true },
      { source: "/pricing", destination: "/services", permanent: true },
      // Dashboard comes back in V2.1: temporary (307, not cached by browsers). Remove this entry then.
      // `:path*` matches /dashboard itself and every sub-path (/dashboard/orders, /dashboard/tracking).
      { source: "/dashboard/:path*", destination: "/contact", permanent: false },
      // Cold-mail landing pages: destination confirmed 2026-11-17, permanent (308).
      // Tests: tests/redirects/legacy-urls.test.ts.
      { source: "/korea", destination: "/portfolio", permanent: true },
      { source: "/landing/korea", destination: "/portfolio", permanent: true },
      { source: "/landing/dashboard", destination: "/portfolio", permanent: true },
      // Brand card QR code: temporary (307), destination above.
      { source: "/card", destination: BRAND_CARD_DESTINATION, permanent: false },
    ];
  },
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 2678400,
    // Required from Next 16 on: a `quality` prop not listed here returns 400.
    qualities: [60, 75],
  },
};

export default nextConfig;
