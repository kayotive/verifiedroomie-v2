"use client";

import { friendlyError } from "@/lib/friendlyError";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import BuyPointsModal from "@/components/BuyPointsModal";
import PushToggle from "@/components/PushToggle";
import { apartmentWords } from "@/lib/words";

type Tone = "brand" | "emerald";
const SOLID: Record<Tone, string> = {
  brand: "bg-brand-600 hover:bg-brand-700",
  emerald: "bg-emerald-600 hover:bg-emerald-700",
};

// The "are you sure?" box for sending a connection request. Used by the Connect button on cards
// and by the Connect button on the full listing and profile pages, so a mis-tap never costs a point.
export default function ConnectConfirm({
  open,
  onClose,
  receiverId,
  listingId = null,
  points,
  name,
  summary,
  avatarUrl,
  tone = "brand",
  rpcName = "send_connection_request",
  rpcArgs,
  days = 3,
  noun = "connection request",
}: {
  open: boolean;
  onClose: () => void;
  receiverId: string;
  listingId?: string | null;
  points: number;
  /** First name of the person, for the sentence "Send a request to ..." */
  name?: string;
  /** One short line about them (for example "2 Bedroom in Gwarinpa, ₦900,000 a year") */
  summary?: string;
  avatarUrl?: string | null;
  tone?: Tone;
  /** Which database function sends the request (owner and seeker requests use the default). */
  rpcName?: string;
  rpcArgs?: Record<string, unknown>;
  /** After how many days an unanswered request ends and the point comes back. */
  days?: number;
  /** What to call it in the text, for example "roommate request". */
  noun?: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [showPlans, setShowPlans] = useState(false);
  const who = name?.trim() || "this person";
  // The box is drawn on the page body, outside the card, so nothing on the page can paint over it
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sent, loading]);

  function close() {
    if (loading) return;
    const wasSent = sent;
    setError("");
    setSent(false);
    setShowPlans(false);
    onClose();
    if (wasSent) router.refresh(); // the card and the points counter update
  }

  async function send() {
    // First the person always sees what it costs. Only when they go ahead and have no points do the packages open.
    if (points < 1) {
      setShowPlans(true);
      return;
    }
    setLoading(true);
    setError("");
    const { error } = await createClient().rpc(
      rpcName,
      rpcArgs ?? { p_receiver: receiverId, p_listing: listingId }
    );
    setLoading(false);
    if (error) {
      if (error.message.includes("no Connect Points")) {
        setShowPlans(true);
        return;
      }
      setError(friendlyError(apartmentWords(error.message)));
      return;
    }
    setSent(true);
  }

  if (!open || !mounted) return null;

  if (showPlans) {
    return createPortal(
      <BuyPointsModal
        open
        onClose={() => {
          setShowPlans(false);
          onClose();
        }}
      />,
      document.body
    );
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Send a ${noun}`}
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-4 sm:items-center"
      onClick={close}
    >
      <div
        className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {sent ? (
          <>
            <p className="text-4xl" aria-hidden="true">✅</p>
            <h3 className="mt-2 text-xl font-extrabold text-slate-900">Request sent</h3>
            <p className="mt-2 text-sm text-slate-600">
              {who === "this person" ? "They" : who} will get an email and an app notification (if they have turned
              them on), so your request does not go unnoticed. Their phone number shows under Requests once they accept.
            </p>
            <p className="mt-3 text-left text-xs font-bold uppercase tracking-wide text-slate-500">What happens to your point</p>
            <ul className="mt-1 space-y-1 text-left text-sm text-slate-600">
              <li>⏳ <b>No answer in {days} days:</b> your point comes back.</li>
              <li>✅ <b>They accept:</b> your point is used.</li>
              <li>🚫 <b>They decline:</b> your point is used, not returned.</li>
              <li>↩️ <b>You cancel it yourself:</b> your point is not returned.</li>
            </ul>
            <div className="mt-4">
              <PushToggle compact />
            </div>
            <button
              type="button"
              onClick={close}
              className={`mt-5 w-full rounded-xl px-5 py-3 font-semibold text-white ${SOLID[tone]}`}
            >
              Done
            </button>
          </>
        ) : (
          <>
            <div className="flex items-center gap-3">
              {avatarUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarUrl} alt="" className="h-14 w-14 shrink-0 rounded-full object-cover" />
              )}
              <div className="min-w-0">
                <h3 className="text-lg font-extrabold text-slate-900">Send a {noun} to {who}?</h3>
                {summary && <p className="mt-0.5 text-sm text-slate-600">{summary}</p>}
              </div>
            </div>
            <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
              This uses <strong>1 Connect Point</strong>. You have <strong>{points}</strong>.
              <br />
              Your point comes back if they don&apos;t answer within {days} days. It does not come back if they decline or
              you cancel.
            </p>
            {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={close}
                disabled={loading}
                className="flex-1 rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={send}
                disabled={loading}
                className={`flex-1 rounded-xl px-4 py-3 font-semibold text-white disabled:opacity-60 ${SOLID[tone]}`}
              >
                {loading ? "Sending..." : "Send request"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
