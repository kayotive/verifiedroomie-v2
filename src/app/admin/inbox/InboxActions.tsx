"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** Status buttons and a private note for one message. */
export default function InboxActions({ id, status, note }: { id: string; status: string; note: string | null }) {
  const router = useRouter();
  const [text, setText] = useState(note ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function setStatus(next: "new" | "in_progress" | "done") {
    setLoading(true);
    setError("");
    const { error } = await createClient().rpc("admin_set_message_status", {
      p_id: id,
      p_status: next,
      p_note: text.trim() || null,
    });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.refresh();
  }

  const btn = "rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-60";
  return (
    <div className="mt-3">
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={300}
        placeholder="Private note (what you did or decided)"
        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none"
      />
      <div className="mt-2 flex flex-wrap gap-2">
        {status === "new" && (
          <button onClick={() => setStatus("in_progress")} disabled={loading} className={`${btn} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}>
            I am working on it
          </button>
        )}
        {status !== "done" ? (
          <button onClick={() => setStatus("done")} disabled={loading} className={`${btn} bg-green-600 text-white hover:bg-green-700`}>
            Mark as done
          </button>
        ) : (
          <button onClick={() => setStatus("in_progress")} disabled={loading} className={`${btn} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}>
            Open it again
          </button>
        )}
      </div>
      {error && <p role="alert" className="mt-2 rounded-lg bg-red-50 p-2.5 text-sm text-red-700">{error}</p>}
    </div>
  );
}
