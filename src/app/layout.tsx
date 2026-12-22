import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import SiteHeader from "@/components/SiteHeader";
import IdleLogout from "@/components/IdleLogout";
import PresenceHeartbeat from "@/components/PresenceHeartbeat";
import PushSync from "@/components/PushSync";
import { SITE_URL } from "@/lib/site";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "VerifiedRoomie | Find a verified housemate in Nigeria",
    template: "%s | VerifiedRoomie",
  },
  description:
    "VerifiedRoomie helps students, corps members, working professionals and other adults across all 36 Nigerian states and the FCT find compatible, verified housemates.",
  openGraph: {
    siteName: "VerifiedRoomie",
    type: "website",
    locale: "en_NG",
  },
};

// Tells search engines the brand name (both spellings) and the official profiles.
// Visitors do not see this. Keep the profile list in step with src/components/ContactLinks.tsx.
const SOCIAL_HANDLE = "verifiedroomie.ng";
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: "VerifiedRoomie",
      alternateName: ["Verified Roomie"],
      url: SITE_URL,
      logo: `${SITE_URL}/icons/icon-512.png`,
      sameAs: [
        `https://www.instagram.com/${SOCIAL_HANDLE}`,
        `https://www.facebook.com/${SOCIAL_HANDLE}`,
        `https://www.tiktok.com/@${SOCIAL_HANDLE}`,
      ],
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: "VerifiedRoomie",
      alternateName: ["Verified Roomie", "VerifiedRoomie.com"],
      inLanguage: "en-NG",
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
  ],
};

export const viewport: Viewport = {
  themeColor: "#1f6bf0",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={jakarta.variable}>
      <body className="min-h-screen bg-white font-sans text-slate-900 antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <SiteHeader />
        <IdleLogout />
        <PresenceHeartbeat />
        <PushSync />
        {children}
      </body>
    </html>
  );
}