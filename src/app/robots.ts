import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Tells search engines what they may read. Private areas are blocked.
// Served automatically at /robots.txt
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/admin",
        "/api/",
        "/auth/",
        "/blocked",
        "/dashboard",
        "/feed",
        "/listings",
        "/login",
        "/notifications",
        "/onboarding",
        "/payment/",
        "/people",
        "/profile",
        "/forgot-password",
        "/requests",
        "/reset-password",
        "/saved",
        "/suspended",
        "/verify",
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}