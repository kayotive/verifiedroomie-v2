"use client";

import { useState } from "react";
import Link from "next/link";
import ConnectConfirm from "@/components/ConnectConfirm";

// A small Connect button for the cards in the feed and on the People page.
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
    "rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700";

  if (needsListing) {
    return (
      <Link href="/listings/new" className={cls}>
        Add listing to connect
      </Link>
    );
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cls}>
        Connect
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
