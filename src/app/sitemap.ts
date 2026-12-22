import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// The public pages we want search engines to list. Pages that need a login are left out on purpose.
// Served automatically at /sitemap.xml
export default function sitemap(): MetadataRoute.Sitemap {
  const pages: { path: string; priority: number; change: "weekly" | "monthly" | "yearly" }[] = [
    { path: "", priority: 1, change: "weekly" },
    { path: "/register", priority: 0.9, change: "monthly" },
    { path: "/links", priority: 0.6, change: "monthly" },
    { path: "/faq", priority: 0.7, change: "monthly" },
    { path: "/safety", priority: 0.7, change: "monthly" },
    { path: "/contact", priority: 0.5, change: "yearly" },
    { path: "/community-guidelines", priority: 0.4, change: "yearly" },
    { path: "/terms", priority: 0.3, change: "yearly" },
    { path: "/privacy", priority: 0.3, change: "yearly" },
  ];

  return pages.map((p) => ({
    url: `${SITE_URL}${p.path}`,
    changeFrequency: p.change,
    priority: p.priority,
  }));
}