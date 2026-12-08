"use client";

import { useState } from "react";
import RpcButton from "@/components/RpcButton";

export default function ReviewVacant({ id, status }: { id: string; status: string }) {
  const [note, setNote] = useState("");
  return (
    <div className="mt-4 flex flex-col gap-3">
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={status === "pending" ? "Reason, if you reject (the agent will see it)" : "Reason (the agent will see it)"}
        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
      />
      <div className="grid gap-2 sm:grid-cols-2">
        {status === "pending" && (
          <RpcButton fn="admin_review_vacant" args={{ p_id: id, p_approve: true, p_note: null }} tone="green">
            Approve
          </RpcButton>
        )}
        {(status === "published" || status === "paused") && (
          <RpcButton
            fn="admin_mark_vacant_rented"
            args={{ p_id: id, p_note: note.trim() || null }}
            tone="soft"
            confirm="Mark this apartment as rented? The agent will be told, and groups will stop seeing it."
          >
            Mark as rented
          </RpcButton>
        )}
        {status !== "paused" && (
        <RpcButton
          fn="admin_review_vacant"
          args={{ p_id: id, p_approve: false, p_note: note.trim() || null }}
          tone="danger"
          confirm="Reject this apartment? The agent will be told."
        >
          Reject
        </RpcButton>
        )}
      </div>
    </div>
  );
}
