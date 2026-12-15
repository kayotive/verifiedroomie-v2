"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import RpcButton from "@/components/RpcButton";

const MESSAGES: Record<string, string> = {
  credited: "Paystack confirmed the payment. The points were added.",
  already: "This payment was already paid.",
  pending: "Paystack says it is still pending. The person may not have finished paying. Try again later.",
  failed: "Paystack says this payment did not succeed. No points were added.",
  mismatch: "Paystack reports a different amount from what we asked for. Check it in the Paystack dashboard.",
  unknown: "Paystack does not know this reference. The person may have closed the page before paying. No money was taken. You can dismiss it.",
};

const ABANDONED =
  "Paystack says the person opened the payment page but did not pay. No money was taken. You can dismiss it.";

const DISMISS_MESSAGES: Record<string, string> = {
  dismissed: "Dismissed. It stays under All, with a Dismissed label.",
  credited: "Paystack says this payment did go through, so the points were added instead.",
  in_progress: "Paystack says the person is still in the middle of paying, so it cannot be dismissed yet.",
  mismatch: "Paystack reports a different amount from what we asked for. Check it in the Paystack dashboard.",
  error: "Could not reach Paystack. Try again in a minute.",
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
      const j = (await res.json()) as { result?: string; state?: string; error?: string };
      setMsg(j.error ?? (j.result === "pending" && j.state === "abandoned" ? ABANDONED : MESSAGES[j.result ?? ""]) ?? "Done.");
      if (j.result === "credited" || j.result === "already") router.refresh();
    } catch {
      setMsg("Could not reach the server. Try again.");
    }
    setBusy(false);
  }

  async function dismiss() {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/admin/payments-dismiss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const j = (await res.json()) as { result?: string; error?: string };
      setMsg(j.error ?? DISMISS_MESSAGES[j.result ?? ""] ?? "Done.");
      if (j.result === "dismissed" || j.result === "credited") router.refresh();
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
        {busy ? "Asking Paystack…" : "1. Check with Paystack"}
      </button>
      {msg && <p className="rounded-lg bg-slate-50 p-2.5 text-sm text-slate-700">{msg}</p>}
      <button
        type="button"
        onClick={dismiss}
        disabled={busy}
        className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
      >
        Dismiss (they never paid)
      </button>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="text-left text-sm font-semibold text-slate-600 underline">
          2. Paystack could not settle it, but I can see the money in my Paystack dashboard
        </button>
      ) : (
        <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
          <p className="text-sm text-amber-900">
            Only do this after you have seen the payment in your Paystack dashboard. The points are added and it is
            written to the history with your note.
          </p>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            placeholder="What you checked, e.g. Paystack shows ₦1,500 success for this reference"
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
