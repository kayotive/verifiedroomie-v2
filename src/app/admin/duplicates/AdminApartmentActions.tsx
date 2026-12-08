"use client";

import { useState } from "react";
import RpcButton from "@/components/RpcButton";

const input =
  "w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100";

/** What an admin can do with one agent's apartment that looks like another agent's. */
export default function AdminApartmentActions({
  id,
  otherId,
  status,
  proofAskedRecently,
}: {
  id: string;
  otherId: string;
  status: string;
  proofAskedRecently?: boolean;
}) {
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const canReject = status === "pending" || status === "published";

  return (
    <div className="mt-3 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex flex-col gap-2">
        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">1. Ask for proof of permission</p>
        <p className="text-xs text-slate-500">
          The agent is asked for a note from the landlord. The other agent is never named.
        </p>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Optional extra line for the agent"
          maxLength={200}
          className={input}
        />
        <RpcButton
          fn="admin_request_vacant_proof"
          args={{ p_id: id, p_note: note.trim() || null }}
          tone="soft"
          successText={proofAskedRecently ? "Asked again." : "The agent has been asked."}
        >
          {proofAskedRecently ? "Ask for proof again" : "Ask for proof"}
        </RpcButton>
      </div>

      <div className="flex flex-col gap-2 border-t border-slate-100 pt-3">
        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">2. If it is not genuine</p>
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason (the agent will see it)"
          maxLength={300}
          className={input}
        />
        <div className="grid gap-2 sm:grid-cols-2">
          {canReject && (
            <RpcButton
              fn="admin_review_vacant"
              args={{ p_id: id, p_approve: false, p_note: reason.trim() || null }}
              tone="danger"
              confirm="Take this apartment down? The agent will be told, and can fix it and send it again."
            >
              Reject apartment
            </RpcButton>
          )}
          <RpcButton
            fn="admin_mark_vacant_rented"
            args={{ p_id: id, p_note: reason.trim() || null }}
            tone="soft"
            confirm="Mark this apartment as rented? The agent will be told, and groups will stop seeing it."
          >
            Mark as rented
          </RpcButton>
        </div>
      </div>

      <div className="border-t border-slate-100 pt-3">
        <RpcButton
          fn="admin_dismiss_vacant_pair"
          args={{ p_a: id, p_b: otherId }}
          tone="green"
          confirm="Both are fine? This pair will stop showing here."
        >
          Both are fine
        </RpcButton>
      </div>
    </div>
  );
}
