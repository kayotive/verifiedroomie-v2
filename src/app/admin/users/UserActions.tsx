"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const input =
  "w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100";

async function sendAccountEmail(userId: string, type: "suspended" | "reinstated") {
  try {
    await fetch("/api/admin/account-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, type }),
    });
  } catch {
    // A failed email never blocks the action
  }
}

/** Suspend with a reason the person will read, or reinstate. Both are logged in the admin history. */
export default function UserActions({ userId, suspended }: { userId: string; suspended: boolean }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function suspend() {
    setError("");
    if (reason.trim().length < 5) {
      setError("Write the reason first (at least 5 letters). The person will read it.");
      return;
    }
    if (!window.confirm("Suspend this account? The person is emailed the reason.")) return;
    setBusy(true);
    const supabase = createClient();
    const { error: e1 } = await supabase.rpc("set_user_suspended", { p_user: userId, p_value: true });
    if (e1) {
      setBusy(false);
      setError(e1.message);
      return;
    }
    const { error: e2 } = await supabase.rpc("set_suspension_reason", { p_user: userId, p_reason: reason.trim() });
    if (e2) {
      setBusy(false);
      setError(`Suspended, but the reason was not saved: ${e2.message}`);
      return;
    }
    await sendAccountEmail(userId, "suspended");
    setBusy(false);
    setReason("");
    router.refresh();
  }

  async function reinstate() {
    if (!window.confirm("Reinstate this account? The person is emailed.")) return;
    setBusy(true);
    setError("");
    const { error: e } = await createClient().rpc("set_user_suspended", { p_user: userId, p_value: false });
    if (e) {
      setBusy(false);
      setError(e.message);
      return;
    }
    await sendAccountEmail(userId, "reinstated");
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      {suspended ? (
        <button
          onClick={reinstate}
          disabled={busy}
          className="rounded-xl border border-emerald-600 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60"
        >
          {busy ? "..." : "Reinstate this account"}
        </button>
      ) : (
        <>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            maxLength={300}
            placeholder="Reason the person will read (required)"
            className={input}
          />
          <button
            onClick={suspend}
            disabled={busy}
            className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
          >
            {busy ? "..." : "Suspend this account"}
          </button>
        </>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
