"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export type CancelNote = { id: string; created_at: string };

function when(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return "a few minutes ago";
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} ${h === 1 ? "hour" : "hours"} ago`;
  const d = Math.round(h / 24);
  return `${d} ${d === 1 ? "day" : "days"} ago`;
}

/** Tells the receiver why an email about a request leads to an empty page. Shows no details about the sender. */
export default function CancelledNotes({ notes }: { notes: CancelNote[] }) {
  const router = useRouter();
  const [hidden, setHidden] = useState<string[]>([]);
  const shown = notes.filter((n) => !hidden.includes(n.id));
  if (shown.length === 0) return null;

  async function clear(id: string) {
    setHidden((h) => [...h, id]);
    await createClient().from("request_cancel_notes").delete().eq("id", id);
    router.refresh();
  }

  return (
    <ul className="mb-4 flex flex-col gap-3">
      {shown.map((n) => (
        <li key={n.id} className="flex items-start justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <div className="min-w-0 text-sm text-amber-900">
            <p className="font-bold">A request was cancelled ({when(n.created_at)})</p>
            <p className="mt-1">
              Someone sent you a connection request and then cancelled it before you answered. That is why there is
              nothing to answer now. We do not show any details about them. Nothing is wrong with your account, and
              nothing is needed from you.
            </p>
          </div>
          <button
            type="button"
            onClick={() => clear(n.id)}
            className="shrink-0 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
          >
            Got it
          </button>
        </li>
      ))}
    </ul>
  );
}
