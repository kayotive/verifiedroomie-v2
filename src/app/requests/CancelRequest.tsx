"use client";

import { friendlyError } from "@/lib/friendlyError";
import { useConfirm } from "@/components/ConfirmDialog";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function CancelRequest({ id }: { id: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { ask, dialog } = useConfirm();

  async function cancel() {
    if (
      !(await ask(
        "The other person will not be told. Your Connect Point is not refunded, but you can send a new request later.",
        { title: "Cancel this request?", confirmLabel: "Yes, cancel it", tone: "danger" }
      ))
    )
      return;
    setLoading(true);
    setError("");
    const { error } = await createClient().rpc("cancel_request", { p_id: id });
    setLoading(false);
    if (error) {
      setError(friendlyError(error.message));
      return;
    }
    router.refresh();
  }

  return (
    <div className="text-right">
      <button
        type="button"
        onClick={cancel}
        disabled={loading}
        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-60"
      >
        {loading ? "..." : "Cancel request"}
      </button>
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
      {dialog}
    </div>
  );
}