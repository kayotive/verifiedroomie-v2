"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useConfirm } from "@/components/ConfirmDialog";
import { createClient } from "@/lib/supabase/client";

/** Stop (or resume) ordinary emails to one person. The bell and phone alerts keep working. */
export default function StopEmails({ userId, stopped }: { userId: string; stopped: boolean }) {
  const router = useRouter();
  const { ask, dialog } = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function change(value: boolean) {
    setError("");
    const ok = await ask(
      value
        ? "Stop ordinary emails to this person? They still get the bell and phone alerts, and emails about account deletion and points paid."
        : "Start sending emails to this person again?",
      {
        title: value ? "Stop emails to this person?" : "Resume emails?",
        confirmLabel: value ? "Yes, stop emails" : "Yes, resume",
        tone: value ? "danger" : "brand",
      }
    );
    if (!ok) return;
    setBusy(true);
    const { error: e } = await createClient().rpc("set_emails_stopped", { p_user: userId, p_value: value });
    setBusy(false);
    if (e) {
      setError(e.message);
      return;
    }
    router.refresh();
  }

  return (
    <div>
      {dialog}
      <p>
        {stopped
          ? "Emails to this person are stopped. They still see everything in the bell and get phone alerts."
          : "Use this when emails to this address keep bouncing, so no more are wasted on it."}
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => change(!stopped)}
        className={`mt-3 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-60 ${
          stopped ? "bg-brand-600 text-white hover:bg-brand-700" : "border border-slate-300 text-slate-700 hover:bg-slate-50"
        }`}
      >
        {busy ? "Saving..." : stopped ? "Resume emails" : "Stop emails to this person"}
      </button>
      {error && <p className="mt-2 text-xs text-red-700">{error}</p>}
    </div>
  );
}
