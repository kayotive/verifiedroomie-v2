"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// Records money that was handed back to a buyer (you refund in Paystack first). Keeps the totals true.
export default function RefundButton({ paymentId, maxKobo }: { paymentId: string; maxKobo: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [naira, setNaira] = useState(String(maxKobo / 100));
  const [reason, setReason] = useState("");
  const [takePoints, setTakePoints] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setBusy(true);
    setError("");
    const { error: e } = await createClient().rpc("admin_record_refund", {
      p_payment: paymentId,
      p_amount_kobo: Math.round(Number(naira) * 100),
      p_reason: reason,
      p_take_points: takePoints,
    });
    setBusy(false);
    if (e) {
      setError(e.message);
      return;
    }
    setOpen(false);
    router.refresh();
  }

  if (maxKobo <= 0) return null;
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="mt-1 text-xs font-semibold text-slate-500 underline">
        Record a refund
      </button>
    );
  }
  return (
    <div className="mt-2 w-64 rounded-xl border border-slate-200 bg-slate-50 p-3 text-left text-xs">
      <p className="text-slate-600">Record money you handed back in Paystack. Up to ₦{(maxKobo / 100).toLocaleString("en-NG")}.</p>
      <label className="mt-2 block font-semibold text-slate-700">
        Amount (₦)
        <input value={naira} onChange={(e) => setNaira(e.target.value)} inputMode="decimal" className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 font-normal" />
      </label>
      <label className="mt-2 block font-semibold text-slate-700">
        Why (at least 10 letters)
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 font-normal" />
      </label>
      <label className="mt-2 flex items-center gap-2 text-slate-700">
        <input type="checkbox" checked={takePoints} onChange={(e) => setTakePoints(e.target.checked)} />
        Also take back the points (only what they still have)
      </label>
      {error && <p className="mt-2 text-red-700">{error}</p>}
      <div className="mt-2 flex gap-2">
        <button onClick={save} disabled={busy} className="rounded-lg bg-brand-600 px-3 py-1.5 font-semibold text-white disabled:opacity-60">
          {busy ? "Saving…" : "Save"}
        </button>
        <button onClick={() => setOpen(false)} className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700">
          Cancel
        </button>
      </div>
    </div>
  );
}
