"use client";

import { useState } from "react";
import { useConfirm } from "@/components/ConfirmDialog";
import { useRouter } from "next/navigation";

// Clears the "Needs a look" pile in one go. Paystack is asked about every payment first:
// real payments are credited, only the ones Paystack says were never paid are dismissed.
export default function DismissAll() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const { ask, dialog } = useConfirm();
  const [msg, setMsg] = useState("");

  async function run() {
    if (!(await ask("Ask the payment provider about each payment here and dismiss the ones that were never paid? Real payments are never hidden.", { title: "Dismiss unpaid payments?", confirmLabel: "Yes, check and dismiss", tone: "brand" }))) return;
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/admin/payments-dismiss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      const j = (await res.json()) as {
        dismissed?: number;
        credited?: number;
        in_progress?: number;
        skipped?: number;
        remaining?: number;
        error?: string;
      };
      if (j.error) setMsg(j.error);
      else {
        const parts = [`${j.dismissed ?? 0} dismissed`];
        if (j.credited) parts.push(`${j.credited} turned out to be paid and got their points`);
        if (j.in_progress) parts.push(`${j.in_progress} still in progress, left here`);
        if (j.skipped) parts.push(`${j.skipped} could not be checked, left here`);
        setMsg(parts.join(", ") + "." + ((j.remaining ?? 0) > 0 ? ` ${j.remaining} still on the list: press again.` : ""));
        router.refresh();
      }
    } catch {
      setMsg("Could not reach the server. Try again.");
    }
    setBusy(false);
  }

  return (
    <div className="mt-4 flex flex-col gap-2">
      <button
        type="button"
        onClick={run}
        disabled={busy}
        className="inline-flex w-fit items-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
      >
        {busy ? "Asking Paystack about each one…" : "Dismiss all that were never paid"}
      </button>
      {msg && <p className="max-w-2xl rounded-lg bg-slate-50 p-2.5 text-sm text-slate-700">{msg}</p>}
      {dialog}
    </div>
  );
}
