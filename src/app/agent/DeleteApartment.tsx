"use client";

import { useConfirm } from "@/components/ConfirmDialog";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** Deletes an apartment: its files go through the Storage API first, then the database row. */
export default function DeleteApartment({ id }: { id: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { ask, dialog } = useConfirm();

  async function onClick() {
    if (!(await ask("This apartment and its photos will be deleted for good.", { title: "Delete this apartment?", confirmLabel: "Yes, delete", tone: "danger" }))) return;
    setLoading(true);
    setError("");
    const supabase = createClient();
    try {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (uid) {
        const folder = `${uid}/${id}`;
        const { data: files } = await supabase.storage.from("listing-media").list(folder, { limit: 100 });
        const paths = (files ?? []).filter((f) => f.id).map((f) => `${folder}/${f.name}`);
        if (paths.length) await supabase.storage.from("listing-media").remove(paths);
      }
      const { error: rpcError } = await supabase.rpc("delete_vacant", { p_id: id });
      if (rpcError) throw rpcError;
      router.refresh();
    } catch (err) {
      setLoading(false);
      setError(
        typeof err === "object" && err !== null && "message" in err
          ? String((err as { message: unknown }).message)
          : "Could not delete. Please try again."
      );
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={onClick}
        disabled={loading}
        className="inline-flex items-center justify-center rounded-xl border border-red-200 bg-white px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
      >
        {loading ? "Deleting…" : "Delete"}
      </button>
      {error && <p className="text-xs text-red-600">{error}</p>}
      {dialog}
    </div>
  );
}
