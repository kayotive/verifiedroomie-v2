"use client";

import { useState } from "react";
import { useConfirm } from "@/components/ConfirmDialog";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import RpcButton from "@/components/RpcButton";

const input =
  "w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100";

/** Ask the owner for proof, or remove the listing with a reason the owner will read. */
export default function AdminListingActions({
  listingId,
  redirectTo,
  proofAskedRecently,
  verified,
}: {
  listingId: string;
  redirectTo?: string;
  proofAskedRecently?: boolean;
  /** false = not verified yet, so the Mark verified button is shown. Leave out to hide it. */
  verified?: boolean;
}) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const { ask, dialog } = useConfirm();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    setError("");
    if (reason.trim().length < 5) {
      setError("Write the reason first. The owner will read it.");
      return;
    }
    if (!(await ask("Remove this apartment and its photos for good? The owner will be told why.", { title: "Remove this apartment?", confirmLabel: "Yes, remove it", tone: "danger" }))) return;
    setBusy(true);
    const supabase = createClient();
    const { data, error: err } = await supabase.rpc("admin_remove_listing", {
      p_listing: listingId,
      p_reason: reason.trim(),
    });
    if (err) {
      setBusy(false);
      setError(err.message);
      return;
    }
    const paths = (data as { paths?: string[] } | null)?.paths ?? [];
    if (paths.length > 0) {
      try {
        await fetch("/api/admin/listing-files", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paths }),
        });
      } catch {
        // The listing is already gone; leftover files are cleaned by the orphan-file check.
      }
    }
    setBusy(false);
    if (redirectTo) router.push(redirectTo);
    else router.refresh();
  }

  return (
    <div className="mt-3 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3">
      {verified === false && (
        <div className="flex flex-col gap-2 border-b border-slate-100 pb-3">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Looks genuine</p>
          <RpcButton
            fn="set_apartment_verified"
            args={{ p_listing: listingId, p_value: true }}
            tone="green"
            successText="Marked as verified."
          >
            🏠 Mark apartment verified
          </RpcButton>
        </div>
      )}
      <div className="flex flex-col gap-2">
        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Not sure? Ask for proof</p>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Optional extra line for the owner"
          maxLength={200}
          className={input}
        />
        <RpcButton
          fn="admin_request_proof"
          args={{ p_listing: listingId, p_note: note.trim() || null }}
          tone="soft"
          successText={proofAskedRecently ? "Asked again." : "The owner has been asked."}
        >
          {proofAskedRecently ? "Ask for proof again" : "Ask for proof"}
        </RpcButton>
      </div>
      <div className="flex flex-col gap-2 border-t border-slate-100 pt-3">
        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Remove apartment</p>
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason (the owner will see it)"
          maxLength={300}
          className={input}
        />
        <button
          type="button"
          onClick={remove}
          disabled={busy}
          className="inline-flex items-center justify-center rounded-xl border border-red-200 bg-white px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
        >
          {busy ? "Removing…" : "Remove apartment"}
        </button>
        {error && <p className="text-sm text-red-700">{error}</p>}
      </div>
      {dialog}
    </div>
  );
}
