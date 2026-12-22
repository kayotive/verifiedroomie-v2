import type { NextConfig } from "next";

const securityHeaders = [
  // Stops browsers guessing file types
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Stops other sites showing yours inside a frame (link mirroring / clickjacking)
  { key: "X-Frame-Options", value: "DENY" },
  // Sends less information to other sites when people click links
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Camera is allowed on your own site (for "Take a photo"); other features are off
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(self)" },
  // A safe, light Content Security Policy. It does not block scripts or images,
  // so it cannot break the site. A stricter one can be added later.
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  },
];

const nextConfig: NextConfig = {
  /* config options here */
  // Do not tell visitors which framework the site uses
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async redirects() {
    return [
      {
        // Short WhatsApp link: verifiedroomie.com/whatsapp opens a chat with a message already typed.
        // Not permanent, so the destination can be changed later without breaking old links.
        source: "/whatsapp",
        destination:
          "https://wa.me/2349077383439?text=Hi%20VerifiedRoomie%2C%20I%20would%20like%20to%20know%20more%20about%20the%20app.",
        permanent: false,
      },
      {
        // The earlier "I want to post on the app" version, kept for anyone who already uses it
        source: "/whatsapp-post",
        destination:
          "https://wa.me/2349077383439?text=Hi%20VerifiedRoomie%2C%20I%20want%20to%20post%20on%20the%20app",
        permanent: false,
      },
      { source: "/instagram", destination: "https://www.instagram.com/verifiedroomieofficial/", permanent: false },
      { source: "/tiktok", destination: "https://www.tiktok.com/@verifiedroomie.ng", permanent: false },
      {
        // Anyone arriving on the old vercel.app address is sent to the real domain.
        // The notification webhook path is left alone so it never gets redirected.
        source: "/:path((?!api/notify-email).*)",
        has: [{ type: "host", value: "verifiedroomie-v2.vercel.app" }],
        destination: "https://verifiedroomie.com/:path",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      {
        // The phone-alerts worker must always be fetched fresh so updates reach phones
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
};

export default nextConfig;