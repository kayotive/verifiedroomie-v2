"use client";

import { friendlyError } from "@/lib/friendlyError";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const STALE_DAYS = 30;

const reasonOptions = [
  { value: "found_here", label: "Found someone on VerifiedRoomie 🎉" },
  { value: "found_elsewhere", label: "Found someone elsewhere" },
  { value: "paused", label: "Just pausing for now" },
];

function daysSince(date: string) {
  return Math.floor((Date.now() - new Date(date).getTime()) / (24 * 60 * 60 * 1000));
}

function agoLabel(days: number) {
  if (days <= 0) return "today";
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

export default function OwnerListingControls({
  listingId,
  roomAvailable,
  hiddenReason,
  lastConfirmedAt,
}: {
  listingId: string;
  roomAvailable: boolean;
  hiddenReason: string | null;
  lastConfirmedAt: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false); // delete confirmation
  const [choosingReason, setChoosingReason] = useState(false);
  // Opens by itself when the owner arrives from the "Did you find your roommate?" message
  const [choosingFound, setChoosingFound] = useState(searchParams.get("found") === "1");
  const [error, setError] = useState("");

  const days = daysSince(lastConfirmedAt);
  const stale = roomAvailable && days >= STALE_DAYS;
  const reasonLabel =
    reasonOptions.find((o) => o.value === hiddenReason)?.label ?? "Hidden by you";

  async function updateListing(changes: Record<string, unknown>) {
    setLoading(true);
    setError("");
    const { error } = await supabase.from("listings").update(changes).eq("id", listingId);
    setLoading(false);
    if (error) {
      setError(friendlyError(error.message));
      return false;
    }
    router.refresh();
    return true;
  }

  async function hide(reason: string) {
    const ok = await updateListing({ room_available: false, hidden_reason: reason });
    if (ok) {
      setChoosingReason(false);
      setChoosingFound(false);
    }
  }

  function showAgain() {
    return updateListing({
      room_available: true,
      hidden_reason: null,
      last_confirmed_at: new Date().toISOString(),
    });
  }

  function stillAvailable() {
    return updateListing({ last_confirmed_at: new Date().toISOString() });
  }

  async function remove() {
    setLoading(true);
    setError("");

    // Delete the photos first
    const { data: media } = await supabase
      .from("listing_media")
      .select("path")
      .eq("listing_id", listingId);
    const paths = (media ?? []).map((m) => m.path);
    if (paths.length > 0) {
      const { error: removeError } = await supabase.storage
        .from("listing-media")
        .remove(paths);
      if (removeError) {
        setLoading(false);
        setError(friendlyError(removeError.message));
        return;
      }
    }

    const { error } = await supabase.from("listings").delete().eq("id", listingId);
    if (error) {
      setLoading(false);
      setError(friendlyError(error.message));
      return;
    }

    router.push("/dashboard");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      {roomAvailable ? (
        <>
          <p className="text-center font-semibold text-gray-900">
            {stale ? "⚠️ Hidden from the feed until you confirm" : "✅ Apartment is live"}
          </p>
          <p className="text-center text-xs text-gray-500">
            Availability confirmed {agoLabel(days)}. Apartments not confirmed for {STALE_DAYS} days
            are hidden from the feed.
          </p>
          <button
            onClick={stillAvailable}
            disabled={loading}
            className="rounded-xl bg-emerald-600 px-4 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            ✓ Yes, still available
          </button>
        </>
      ) : (
        <>
          <p className="text-center font-semibold text-gray-900">🔒 Hidden from the feed</p>
          <p className="text-center text-xs text-gray-500">
            {reasonLabel}. Seekers can&apos;t see this apartment until you show it again.
          </p>
          {(hiddenReason === "found_here" || hiddenReason === "found_elsewhere") && (
            <p className="text-center text-sm font-semibold text-emerald-800">
              🎉 Congratulations! Nobody can see this apartment now. You can delete it whenever you like (below),
              or show it again if things change.
            </p>
          )}
          <button
            onClick={showAgain}
            disabled={loading}
            className="rounded-xl bg-emerald-600 px-4 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            Show apartment again
          </button>
        </>
      )}

      {roomAvailable &&
        (!choosingFound ? (
          <button
            onClick={() => setChoosingFound(true)}
            className="rounded-xl border-2 border-emerald-600 bg-emerald-50 px-4 py-3 font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            🎉 I found my roommate
          </button>
        ) : (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
            <p className="text-sm font-medium text-emerald-900">
              Great news! Where did you find them? Your apartment will be hidden from everyone straight away.
            </p>
            <div className="mt-2 flex flex-col gap-2">
              {reasonOptions
                .filter((o) => o.value !== "paused")
                .map((o) => (
                  <button
                    key={o.value}
                    onClick={() => hide(o.value)}
                    disabled={loading}
                    className="rounded-xl border border-emerald-300 bg-white px-3 py-2 text-left text-sm font-semibold text-gray-800 hover:bg-emerald-100 disabled:opacity-60"
                  >
                    {o.label}
                  </button>
                ))}
            </div>
            <button
              onClick={() => setChoosingFound(false)}
              disabled={loading}
              className="mt-2 text-sm font-semibold text-brand-700 underline decoration-brand-300 underline-offset-4 transition hover:text-brand-800 hover:decoration-brand-600"
            >
              Not yet
            </button>
          </div>
        ))}

      {roomAvailable &&
        (!choosingReason ? (
          <button
            onClick={() => setChoosingReason(true)}
            className="rounded-xl border border-gray-300 px-4 py-3 font-semibold text-gray-700 hover:bg-white"
          >
            Hide apartment from feed
          </button>
        ) : (
          <div className="rounded-xl border border-gray-200 bg-white p-3">
            <p className="text-sm font-medium text-gray-700">Why are you hiding it?</p>
            <div className="mt-2 flex flex-col gap-2">
              {reasonOptions.map((o) => (
                <button
                  key={o.value}
                  onClick={() => hide(o.value)}
                  disabled={loading}
                  className="rounded-xl border border-gray-300 px-3 py-2 text-left text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-60"
                >
                  {o.label}
                </button>
              ))}
            </div>
            <button
              onClick={() => setChoosingReason(false)}
              disabled={loading}
              className="mt-2 text-sm font-semibold text-brand-700 underline decoration-brand-300 underline-offset-4 transition hover:text-brand-800 hover:decoration-brand-600"
            >
              Cancel
            </button>
          </div>
        ))}

      {!confirming ? (
        <button
          onClick={() => setConfirming(true)}
          className="text-sm font-semibold text-red-600 hover:text-red-700"
        >
          Delete this apartment
        </button>
      ) : (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3">
          <p className="text-sm text-red-800">
            This permanently deletes the apartment, its photos, and ends every connection made through it (phone numbers will stop showing). Seekers with unanswered requests get their Connect Point back. This cannot be undone.
          </p>
          <div className="mt-2 flex gap-2">
            <button
              onClick={remove}
              disabled={loading}
              className="flex-1 rounded-xl bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {loading ? "Deleting..." : "Yes, delete"}
            </button>
            <button
              onClick={() => setConfirming(false)}
              disabled={loading}
              className="flex-1 rounded-xl border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-white"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && <p className="text-center text-sm text-red-700">{error}</p>}
    </div>
  );
}