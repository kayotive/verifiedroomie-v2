import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { SITE_URL } from "@/lib/site";
import { SOCIAL, instagramUrl, tiktokUrl, waLink } from "@/lib/social";

const description =
  "Find a verified housemate in Nigeria. Chat with us on WhatsApp, follow us on Instagram and TikTok, or join VerifiedRoomie.";

export const metadata: Metadata = {
  title: "VerifiedRoomie links",
  description,
  alternates: { canonical: `${SITE_URL}/links` },
  openGraph: {
    title: "VerifiedRoomie | Find a verified housemate in Nigeria",
    description,
    url: `${SITE_URL}/links`,
    siteName: "VerifiedRoomie",
    type: "website",
    images: [{ url: `${SITE_URL}/icons/icon-512.png`, width: 512, height: 512 }],
  },
  twitter: { card: "summary", title: "VerifiedRoomie", description, images: [`${SITE_URL}/icons/icon-512.png`] },
};

function Ico({ children }: { children: React.ReactNode }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      {children}
    </svg>
  );
}

const base =
  "flex w-full items-center gap-3 rounded-2xl px-5 py-4 text-base font-semibold transition active:scale-[0.99]";

export default function LinksPage() {
  return (
    <main className="mx-auto flex min-h-[80vh] max-w-md flex-col items-center px-5 py-10">
      <div className="w-full rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col items-center text-center">
          <Image src="/logo-stacked.png" alt="VerifiedRoomie" width={112} height={104} priority />
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900">VerifiedRoomie</h1>
          <p className="mt-1 text-sm text-slate-600">
            Find a verified housemate in Nigeria. Real people, checked profiles, safer sharing.
          </p>
        </div>

        <div className="mt-6 flex flex-col gap-3">
          <Link href="/register" className={`${base} bg-brand-600 text-white hover:bg-brand-700`}>
            <Ico>
              <path d="M3 11l9-8 9 8" />
              <path d="M5 10v10h14V10" />
            </Ico>
            Join VerifiedRoomie
          </Link>

          <a href={waLink()} target="_blank" rel="noopener noreferrer"
            className={`${base} bg-emerald-600 text-white hover:bg-emerald-700`}>
            <Ico>
              <path d="M3 21l1.65 -3.8a9 9 0 1 1 3.4 2.9l-5.05 .9" />
              <path d="M9 10a.5 .5 0 0 0 1 0v-1a.5 .5 0 0 0 -1 0v1a5 5 0 0 0 5 5h1a.5 .5 0 0 0 0 -1h-1a.5 .5 0 0 0 0 1" />
            </Ico>
            Chat with us on WhatsApp
          </a>

          <a href={instagramUrl} target="_blank" rel="me noopener noreferrer"
            className={`${base} border border-slate-200 bg-white text-slate-900 hover:bg-slate-50`}>
            <Ico>
              <rect x="4" y="4" width="16" height="16" rx="4" />
              <circle cx="12" cy="12" r="3" />
              <path d="M16.5 7.5v.01" />
            </Ico>
            <span>
              Instagram
              <span className="block text-sm font-normal text-slate-500">@{SOCIAL.instagram}</span>
            </span>
          </a>

          <a href={tiktokUrl} target="_blank" rel="me noopener noreferrer"
            className={`${base} border border-slate-200 bg-white text-slate-900 hover:bg-slate-50`}>
            <Ico>
              <path d="M21 7.917v4.034a9.948 9.948 0 0 1 -5 -1.951v4.5a6.5 6.5 0 1 1 -8 -6.326v4.326a2.5 2.5 0 1 0 4 2v-11.5h4.083a6.005 6.005 0 0 0 4.917 4.917z" />
            </Ico>
            <span>
              TikTok
              <span className="block text-sm font-normal text-slate-500">@{SOCIAL.tiktok}</span>
            </span>
          </a>

          <a href={`mailto:${SOCIAL.email}`}
            className={`${base} border border-slate-200 bg-white text-slate-900 hover:bg-slate-50`}>
            <Ico>
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path d="M3 7l9 6l9 -6" />
            </Ico>
            <span>
              Email us
              <span className="block break-all text-sm font-normal text-slate-500">{SOCIAL.email}</span>
            </span>
          </a>

          <Link href="/faq" className={`${base} border border-slate-200 bg-white text-slate-900 hover:bg-slate-50`}>
            <Ico>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 17v.01" />
              <path d="M12 13.5a1.5 1.5 0 0 1 1 -1.5a2.6 2.6 0 1 0 -3 -4" />
            </Ico>
            How it works (FAQ)
          </Link>
        </div>

        <p className="mt-6 text-center text-xs text-slate-500">
          verifiedroomie.com · Operated by Atel Solprovider Enterprise, Abuja
        </p>
      </div>
    </main>
  );
}
