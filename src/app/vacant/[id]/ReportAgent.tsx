"use client";

import { friendlyError } from "@/lib/friendlyError";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

const REASONS: [string, string][] = [
  ["fake_listing", "The apartment is not real, or not available"],
  ["scam", "Asked for money before a viewing, or a scam"],
  ["fraud", "Fraud"],
  ["harassment", "Harassment or rude behaviour"],
  ["other", "Something else"],
];

/** A group leader reports an agent. It goes to the admin reports list, against the agent. */
export default function ReportAgent({ apartmentId }: { apartmentId: string }) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState("");
  const [details, setDetails] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function submit() {
    if (!type) return setError("Please choose a reason.");
    setLoading(true);
    setError("");
    const { error } = await createClient().rpc("report_agent", {
      p_apartment: apartmentId,
      p_reason: type,
      p_details: details.trim() || null,
    });
    setLoading(false);
    if (error) return setError(friendlyError(error.message));
    setSent(true);
    setOpen(false);
  }

  return (
    <div className="mt-8 border-t border-slate-200 pt-4">
      {sent && (
        <p className="mb-3 rounded-xl bg-green-50 p-3 text-center text-sm text-green-800">
          Thank you. Our team will review your report.
        </p>
      )}
      {!sent && (
        <div className="flex justify-center text-sm font-semibold text-slate-500">
          <button type="button" onClick={() => setOpen(!open)} className="hover:text-slate-700">
            🚩 Report this agent
          </button>
        </div>
      )}
      {open && (
        <div className="mt-3 flex flex-col gap-2 rounded-2xl border border-slate-200 p-3">
          <select
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
          >
            <option value="">What is the problem?</option>
            {REASONS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <textarea
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            maxLength={1000}
            rows={3}
            placeholder="Tell us what happened (optional)"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
          />
          {error && <p className="text-sm text-red-700">{error}</p>}
          <button
            type="button"
            onClick={submit}
            disabled={loading}
            className="rounded-xl bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900 disabled:opacity-60"
          >
            {loading ? "Sending..." : "Send report"}
          </button>
        </div>
      )}
    </div>
  );
}
