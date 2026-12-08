"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import RpcButton from "@/components/RpcButton";

const MESSAGES: Record<string, string> = {
  credited: "Squad confirmed the payment. The points were added.",
  already: "This payment was already paid.",
  pending: "Squad says it is still pending. The person may not have finished paying. Try again later.",
  failed: "Squad says this payment did not succeed. No points were added.",
  mismatch: "Squad reports a different amount from what we asked for. Check it in the Squad dashboard.",
  unknown: "Squad does not know this reference. The person may have closed the page before paying.",
};

export default function PaymentActions({ id, txRef }: { id: string; txRef: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);

  async function check() {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/admin/payments-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ref: txRef }),
      });
      const j = (await res.json()) as { result?: string; error?: string };
      setMsg(j.error ?? MESSAGES[j.result ?? ""] ?? "Done.");
      if (j.result === "credited" || j.result === "already") router.refresh();
    } catch {
      setMsg("Could not reach the server. Try again.");
    }
    setBusy(false);
  }

  return (
    <div className="mt-3 flex flex-col gap-2">
      <button
        type="button"
        onClick={check}
        disabled={busy}
        className="inline-flex items-center justify-center rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
      >
        {busy ? "Asking Squad…" : "1. Check with Squad"}
      </button>
      {msg && <p className="rounded-lg bg-slate-50 p-2.5 text-sm text-slate-700">{msg}</p>}
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="text-left text-sm font-semibold text-slate-600 underline">
          2. Squad could not settle it, but I can see the money in my Squad dashboard
        </button>
      ) : (
        <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
          <p className="text-sm text-amber-900">
            Only do this after you have seen the payment in your Squad dashboard. The points are added and it is
            written to the history with your note.
          </p>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            placeholder="What you checked, e.g. Squad shows ₦1,500 success for this reference"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
          />
          <RpcButton
            fn="admin_credit_payment"
            args={{ p_id: id, p_note: note.trim() }}
            tone="danger"
            confirm="Add the points for this payment by hand?"
            successText="Points added."
          >
            Add the points by hand
          </RpcButton>
        </div>
      )}
    </div>
  );
}
