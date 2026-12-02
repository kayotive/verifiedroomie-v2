"use client";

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

  async function remove() {
    const message =
      kind === "connection"
        ? "Remove this connection from your list? Their phone number will no longer show here, so save it first if you still need it. The other person's list is not affected. No Connect Points are refunded."
        : "Remove this declined request from your list?";
    if (!window.confirm(message)) return;
    setLoading(true);
    setError("");
    const { error } = await createClient().rpc("remove_connection", { p_id: id });
    setLoading(false);
    if (error) {
      setError(error.message);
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
        className="flex h-8 w-8 items-center justify-center rounded-full text-lg leading-none text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-60"
      >
        {loading ? "…" : "×"}
      </button>
      {error && <p className="mt-1 max-w-[12rem] text-xs text-red-700">{error}</p>}
    </div>
  );
}