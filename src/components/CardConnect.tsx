"use client";

import { useState } from "react";
import Link from "next/link";
import ConnectConfirm from "@/components/ConnectConfirm";

// A full-width "Send a connection request" button for the cards in the feed and on the People page.
// Tapping it opens the confirmation box (or the points packages if the person has none).
export default function CardConnect({
  receiverId,
  listingId = null,
  points,
  name,
  summary,
  avatarUrl,
  needsListing = false,
}: {
  receiverId: string;
  listingId?: string | null;
  points: number;
  name: string;
  summary?: string;
  avatarUrl?: string | null;
  /** An owner without a listing is sent to create one first */
  needsListing?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const cls =
    "block w-full rounded-xl bg-brand-600 px-4 py-2.5 text-center text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700";

  if (needsListing) {
    return (
      <Link href="/listings/new" className={cls}>
        Add an apartment to send requests
      </Link>
    );
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cls}>
        Send a connection request
      </button>
      <ConnectConfirm
        open={open}
        onClose={() => setOpen(false)}
        receiverId={receiverId}
        listingId={listingId}
        points={points}
        name={name}
        summary={summary}
        avatarUrl={avatarUrl}
        tone="brand"
      />
    </>
  );
}
