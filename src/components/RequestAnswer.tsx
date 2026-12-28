"use client";

import { friendlyError } from "@/lib/friendlyError";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// Quick reasons a person can tap when declining. They are optional, and the person can also write a short note.
const REASONS = [
  "I already found a roommate",
  "I'm talking to someone else",
  "Looking for someone of a different gender",
  "Budget or location doesn't match",
  "Not a match",
];
const NOTE_MAX = 140;

/**
 * Accept / Decline for a request that is waiting for me.
 *  - kind "connection": owner <-> seeker request.  kind "roommate": seeker <-> seeker request.
 *  - Accept goes straight through, then offers to hide the apartment or pause the profile.
 *  - Decline opens a box with quick reasons and an optional note. The reason is shown only to the person who sent the request.
 */
export default function RequestAnswer({
  kind,
  id,
  isOwner,
  listingId,
}: {
  kind: "connection" | "roommate";
  id: string;
  /** True when the person answering is an apartment owner (so the tip is about hiding the apartment). */
  isOwner: boolean;
  /** The owner's apartment this request is about, when there is one. */
  listingId?: string | null;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [mounted, setMounted] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [accepted, setAccepted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!declining) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setDeclining(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [declining]);

  async function accept() {
    setLoading(true);
    setError("");
    const supabase = createClient();
    const { error } =
      kind === "connection"
        ? await supabase.from("connections").update({ status: "accepted" }).eq("id", id)
        : await supabase.rpc("respond_roommate_request", { p_id: id, p_accept: true });
    setLoading(false);
    if (error) {
      setError(friendlyError(error.message));
      return;
    }
    // The tip box opens first. The page refreshes when it is closed (the card moves to "Your connections").
    setAccepted(true);
  }

  async function decline() {
    setLoading(true);
    setError("");
    const text = [reason, note.trim()].filter(Boolean).join(". ");
    const supabase = createClient();
    const { error } =
      kind === "connection"
        ? await supabase.rpc("decline_connection", { p_id: id, p_reason: text || null })
        : await supabase.rpc("respond_roommate_request", { p_id: id, p_accept: false, p_reason: text || null });
    setLoading(false);
    if (error) {
      setError(friendlyError(error.message));
      return;
    }
    setDeclining(false);
    router.refresh();
  }

  function closeTip() {
    setAccepted(false);
    router.refresh();
  }

  const tipHref = isOwner ? (listingId ? `/listings/${listingId}` : "/dashboard") : "/profile";

  return (
    <div className="mt-3">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void accept()}
          disabled={loading}
          className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
        >
          {loading && !declining ? "Please wait..." : "Accept"}
        </button>
        <button
          type="button"
          onClick={() => {
            setError("");
            setDeclining(true);
          }}
          disabled={loading}
          className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
        >
          Decline
        </button>
      </div>
      {error && !declining && (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 p-2.5 text-sm text-red-700">
          {error}
        </p>
      )}

      {declining &&
        mounted &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Decline this request"
            className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-4 sm:items-center"
            onClick={() => setDeclining(false)}
          >
            <div
              className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-3xl bg-white p-6 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-lg font-extrabold text-slate-900">Decline this request?</h3>
              <p className="mt-2 text-sm text-slate-600">
                You can tell them why. This is optional, and only they will see it. You will not see each other in the
                list again.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReason(reason === r ? "" : r)}
                    aria-pressed={reason === r}
                    className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                      reason === r
                        ? "border-brand-600 bg-brand-50 text-brand-700"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <label className="mt-4 block text-sm font-semibold text-slate-800" htmlFor={`note-${id}`}>
                Add a short note (optional)
              </label>
              <textarea
                id={`note-${id}`}
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, NOTE_MAX))}
                rows={3}
                maxLength={NOTE_MAX}
                placeholder="Be kind and keep it short."
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none"
              />
              <p className="mt-1 text-xs text-slate-500">
                {note.length}/{NOTE_MAX}. Please do not write phone numbers, links or other contact details.
              </p>
              {error && (
                <p role="alert" className="mt-3 rounded-lg bg-red-50 p-2.5 text-sm text-red-700">
                  {error}
                </p>
              )}
              <div className="mt-5 flex gap-3">
                <button
                  type="button"
                  onClick={() => setDeclining(false)}
                  className="flex-1 rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Go back
                </button>
                <button
                  type="button"
                  onClick={() => void decline()}
                  disabled={loading}
                  className="flex-1 rounded-xl bg-brand-600 px-4 py-3 font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                >
                  {loading ? "Please wait..." : "Decline"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {accepted &&
        mounted &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Request accepted"
            className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-4 sm:items-center"
          >
            <div className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-3xl bg-white p-6 shadow-xl">
              <h3 className="text-lg font-extrabold text-slate-900">Request accepted 🎉</h3>
              <p className="mt-2 text-sm text-slate-600">
                Your phone numbers are now on your Requests page, so you can call or WhatsApp each other.
              </p>
              <p className="mt-3 rounded-xl border-2 border-red-600 bg-orange-50 p-3 text-sm font-semibold text-red-900">
                ⚠️ Before you meet: take one or two friends or family members as witnesses{kind === "roommate" ? ", and meet in a public place in daylight" : ""}. Do this whoever you are meeting. Never send money before you have met and seen the apartment.
              </p>
              <p className="mt-3 rounded-xl bg-brand-50 p-3 text-sm text-brand-900">
                {isOwner
                  ? "Tip: to stop more people sending you requests while you talk to this person, hide your apartment from the feed. You can bring it back any time. Leave it live only if you want more options."
                  : "Tip: to stop more requests coming in while you talk to this person, pause your profile or switch off \"Show me to other seekers\" on your Profile page. You can switch back any time. Stay visible only if you want more options."}
              </p>
              <div className="mt-5 flex flex-col gap-2">
                <Link
                  href={tipHref}
                  className="rounded-xl bg-brand-600 px-4 py-3 text-center font-semibold text-white hover:bg-brand-700"
                >
                  {isOwner ? "Hide my apartment" : "Go to my profile"}
                </Link>
                <button
                  type="button"
                  onClick={closeTip}
                  className="rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {isOwner ? "Keep it live" : "Stay visible"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
