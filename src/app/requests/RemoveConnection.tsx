"use client";

import { friendlyError } from "@/lib/friendlyError";
import { useConfirm } from "@/components/ConfirmDialog";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function RemoveConnection({
  id,
  kind,
}: {
  id: string;
  kind: "connection" | "declined";
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { ask, dialog } = useConfirm();

  async function remove() {
    const message =
      kind === "connection"
        ? "Their phone number will no longer show here, so save it first if you still need it. The other person's list is not affected. No Connect Points are refunded."
        : "It will be removed from your list.";
    if (!(await ask(message, { title: kind === "connection" ? "Remove this connection?" : "Remove this request?", confirmLabel: "Yes, remove", tone: "danger" }))) return;
    setLoading(true);
    setError("");
    const { error } = await createClient().rpc("remove_connection", { p_id: id });
    setLoading(false);
    if (error) {
      setError(friendlyError(error.message));
      return;
    }
    router.refresh();
  }

  return (
    <div className="shrink-0 text-right">
      <button
        type="button"
        onClick={remove}
        disabled={loading}
        aria-label="Remove from my list"
        title="Remove from my list"
        className="flex h-9 items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-600 shadow-sm transition hover:border-red-300 hover:bg-red-50 hover:text-red-600 active:scale-95 disabled:opacity-60"
      >
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.75}
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
        <span>{loading ? "Removing..." : "Remove"}</span>
      </button>
      {error && <p className="mt-1 max-w-[12rem] text-xs text-red-700">{error}</p>}
      {dialog}
    </div>
  );
}