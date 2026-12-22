"use client";

import { usePathname } from "next/navigation";
import { waLink } from "@/lib/social";

/** Round green help button in the corner. Opens a WhatsApp chat with the VerifiedRoomie team. */
export default function WhatsAppHelp({ above = false }: { above?: boolean }) {
  const pathname = usePathname();
  // Not shown where it would be in the way
  if (pathname === "/reset-password" || pathname === "/links") return null;

  return (
    <a
      href={waLink("Hi VerifiedRoomie, I need some help.")}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with us on WhatsApp"
      title="Chat with us on WhatsApp"
      className={`fixed right-4 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg transition hover:bg-emerald-700 ${
        above ? "bottom-20" : "bottom-4"
      }`}
    >
      <svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 21l1.65 -3.8a9 9 0 1 1 3.4 2.9l-5.05 .9" />
        <path d="M9 10a.5 .5 0 0 0 1 0v-1a.5 .5 0 0 0 -1 0v1a5 5 0 0 0 5 5h1a.5 .5 0 0 0 0 -1h-1a.5 .5 0 0 0 0 1" />
      </svg>
    </a>
  );
}
