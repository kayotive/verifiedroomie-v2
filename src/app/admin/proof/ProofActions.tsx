"use client";

import { useState } from "react";
import { useConfirm } from "@/components/ConfirmDialog";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import RpcButton from "@/components/RpcButton";

const input =
  "w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100";

/** What you can do with one proof request: close it, ask again, or take action. */
export default function ProofActions({ kind, id }: { kind: "listing" | "apartment"; id: string }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const { ask, dialog } = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function proofAndVerify() {
    setError("");
    setBusy(true);
    const supabase = createClient();
    const { error: e1 } = await supabase.rpc("admin_resolve_proof", { p_kind: "listing", p_id: id });
    if (e1) {
      setBusy(false);
      setError(e1.message);
      return;
    }
    const { error: e2 } = await supabase.rpc("set_apartment_verified", { p_listing: id, p_value: true });
    setBusy(false);
    if (e2) {
      setError(e2.message);
      return;
    }
    router.refresh();
  }

  async function removeListing() {
    setError("");
    if (reason.trim().length < 5) {
      setError("Write the reason first. The owner will read it.");
      return;
    }
    if (!(await ask("Remove this apartment and its photos for good? The owner will be told why.", { title: "Remove this apartment?", confirmLabel: "Yes, remove it", tone: "danger" }))) return;
    setBusy(true);
    const { data, error: err } = await createClient().rpc("admin_remove_listing", {
      p_listing: id,
      p_reason: reason.trim(),
    });
    if (err) {
      setBusy(false);
      setError(err.message);
      return;
    }
    const paths = (data as { paths?: string[] } | null)?.paths ?? [];
    if (paths.length) {
      try {
        await fetch("/api/admin/listing-files", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paths }),
        });
      } catch {
        // the listing is gone already
      }
    }
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="mt-3 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <RpcButton fn="admin_resolve_proof" args={{ p_kind: kind, p_id: id }} tone="green">
          Proof received, all fine
        </RpcButton>
        {kind === "listing" && (
          <button
            type="button"
            onClick={proofAndVerify}
            disabled={busy}
            className="inline-flex items-center justify-center rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-60 sm:col-span-2"
          >
            🏠 Proof received, mark apartment verified
          </button>
        )}
        <RpcButton
          fn={kind === "listing" ? "admin_request_proof" : "admin_request_vacant_proof"}
          args={kind === "listing" ? { p_listing: id, p_note: null } : { p_id: id, p_note: null }}
          tone="soft"
          successText="Asked again. The 3 days start over."
        >
          Ask again
        </RpcButton>
      </div>
      <div className="flex flex-col gap-2 border-t border-slate-100 pt-3">
        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">No proof? Take it down</p>
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={300}
          placeholder="Reason (the person will see it)"
          className={input}
        />
        {kind === "listing" ? (
          <button
            type="button"
            onClick={removeListing}
            disabled={busy}
            className="inline-flex items-center justify-center rounded-xl border border-red-200 bg-white px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
          >
            {busy ? "Removing…" : "Remove apartment"}
          </button>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            <RpcButton
              fn="admin_review_vacant"
              args={{ p_id: id, p_approve: false, p_note: reason.trim() || null }}
              tone="danger"
              confirm="Take this apartment down? The agent will be told."
            >
              Reject apartment
            </RpcButton>
            <RpcButton
              fn="admin_mark_vacant_rented"
              args={{ p_id: id, p_note: reason.trim() || null }}
              tone="soft"
              confirm="Mark this apartment as rented? The agent will be told."
            >
              Mark as rented
            </RpcButton>
          </div>
        )}
        {error && <p className="text-sm text-red-700">{error}</p>}
      </div>
      {dialog}
    </div>
  );
}
