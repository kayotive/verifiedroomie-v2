"use client";

import { useState } from "react";
import { useConfirm } from "@/components/ConfirmDialog";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const inputClass =
  "w-full rounded-xl border border-gray-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none";

// Emails the person about a decision. A failed email never blocks the action itself.
async function sendAccountEmail(userId: string, type: "suspended" | "reinstated" | "appeal_rejected") {
  try {
    await fetch("/api/admin/account-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, type }),
    });
  } catch {
    // ignore
  }
}

export function ReportActions({
  reportIds,
  reportedUserId,
  alreadySuspended,
}: {
  reportIds: string[];
  reportedUserId: string;
  alreadySuspended: boolean;
}) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Closes every open report on this person in one go
  async function closeAll(status: "dismissed" | "resolved") {
    const supabase = createClient();
    for (const id of reportIds) {
      const { error } = await supabase.rpc("resolve_report", {
        p_id: id,
        p_status: status,
        p_note: note.trim() || null,
      });
      if (error) return error.message;
    }
    return null;
  }

  async function act(kind: "dismissed" | "resolved" | "suspend") {
    setError("");

    if (kind === "suspend" && reason.trim().length < 5) {
      setError("Write the reason the person will see (at least 5 characters) before suspending.");
      return;
    }

    setLoading(true);
    const supabase = createClient();

    if (kind === "suspend") {
      const { error } = await supabase.rpc("set_user_suspended", {
        p_user: reportedUserId,
        p_value: true,
      });
      if (error) {
        setLoading(false);
        setError(error.message);
        return;
      }
      // Save the reason the suspended person will see
      const { error: reasonError } = await supabase.rpc("set_suspension_reason", {
        p_user: reportedUserId,
        p_reason: reason.trim(),
      });
      if (reasonError) {
        setLoading(false);
        setError(`Suspended, but the reason was not saved: ${reasonError.message}`);
        return;
      }
      await sendAccountEmail(reportedUserId, "suspended");
    }

    const closeError = await closeAll(kind === "dismissed" ? "dismissed" : "resolved");
    setLoading(false);
    if (closeError) {
      setError(closeError);
      return;
    }
    router.refresh();
  }

  return (
    <div className="mt-3 flex flex-col gap-2">
      {alreadySuspended ? (
        <p className="rounded-xl bg-amber-50 p-2 text-xs text-amber-900">
          This person is already suspended. You can close these reports below.
        </p>
      ) : (
        <div>
          <label className="mb-1 block text-xs font-semibold text-red-700">
            Reason shown to the person if you suspend them
          </label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Plain words so they know what to answer. Do not name the reporter."
            className={inputClass}
          />
        </div>
      )}
      <div>
        <label className="mb-1 block text-xs font-semibold text-gray-600">
          Internal note (private, never shown)
        </label>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Optional"
          className={inputClass}
        />
      </div>
      <div className="flex gap-2">
        <button onClick={() => act("dismissed")} disabled={loading} className="flex-1 rounded-xl border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60">
          Dismiss{reportIds.length > 1 ? " all" : ""}
        </button>
        <button onClick={() => act("resolved")} disabled={loading} className="flex-1 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
          Resolve{reportIds.length > 1 ? " all" : ""}
        </button>
        {!alreadySuspended && (
          <button onClick={() => act("suspend")} disabled={loading} className="flex-1 rounded-xl bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">
            Suspend user
          </button>
        )}
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

export function ReinstateButton({ userId }: { userId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const { ask, dialog } = useConfirm();
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function reinstate() {
    setLoading(true);
    setError("");
    const { error } = await createClient().rpc("set_user_suspended", {
      p_user: userId,
      p_value: false,
    });
    if (error) {
      setLoading(false);
      setError(error.message);
      return;
    }
    await sendAccountEmail(userId, "reinstated");
    setLoading(false);
    router.refresh();
  }

  // Appeal rejected: the account stays suspended, the person is told by email
  async function keepSuspended() {
    if (!(await ask("Reject the appeal and email the person that the account stays suspended?", { title: "Reject this appeal?", confirmLabel: "Yes, reject appeal", tone: "danger" }))) return;
    setLoading(true);
    setError("");
    await sendAccountEmail(userId, "appeal_rejected");
    await createClient().rpc("admin_close_appeals", { p_user: userId, p_note: "Appeal rejected, the person was emailed." });
    setLoading(false);
    setSent(true);
  }

  return (
    <div className="text-right">
      <div className="flex justify-end gap-2">
        <button
          onClick={keepSuspended}
          disabled={loading || sent}
          className="rounded-xl border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
        >
          {sent ? "Rejection emailed" : "Reject appeal"}
        </button>
        <button
          onClick={reinstate}
          disabled={loading}
          className="rounded-xl border border-emerald-600 px-3 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60"
        >
          {loading ? "..." : "Reinstate"}
        </button>
      </div>
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
      {dialog}
    </div>
  );
}