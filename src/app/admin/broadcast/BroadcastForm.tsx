"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import ConfirmDialog from "@/components/ConfirmDialog";

const AUDIENCES = [
  { key: "everyone", label: "Everyone" },
  { key: "seekers", label: "Seekers" },
  { key: "owners", label: "Owners" },
  { key: "owners_no_listing", label: "Owners without an apartment" },
  { key: "agents", label: "Agents" },
] as const;

export default function BroadcastForm() {
  const router = useRouter();
  const [audience, setAudience] = useState<string>("everyone");
  const [message, setMessage] = useState("");
  const [link, setLink] = useState("");
  const [email, setEmail] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    let live = true;
    setCount(null);
    createClient()
      .rpc("admin_broadcast_preview", { p_audience: audience })
      .then(({ data }) => {
        if (live) setCount(typeof data === "number" ? data : null);
      });
    return () => {
      live = false;
    };
  }, [audience]);

  function ask() {
    setError("");
    setDone("");
    if (message.trim().length < 10) {
      setError("Write at least 10 characters.");
      return;
    }
    setAsking(true);
  }

  async function send() {
    setAsking(false);
    setError("");
    setDone("");
    setLoading(true);
    const { data, error } = await createClient().rpc("admin_send_broadcast", {
      p_message: message.trim(),
      p_audience: audience,
      p_link: link.trim() || null,
      p_email: email,
    });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    setDone(`Sent to ${data} people.`);
    setMessage("");
    setLink("");
    router.refresh();
  }

  const input = "w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none";
  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-5">
      <h2 className="font-extrabold text-slate-900">Write an announcement</h2>

      <p className="mt-3 text-sm font-semibold text-slate-700">Who should get it?</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {AUDIENCES.map((a) => (
          <button
            key={a.key}
            type="button"
            onClick={() => setAudience(a.key)}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${
              audience === a.key ? "bg-brand-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"
            }`}
          >
            {a.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-sm text-slate-600">{count === null ? "Counting..." : `${count} people will get it. Suspended accounts are left out.`}</p>

      <label className="mt-4 block text-sm font-semibold text-slate-700">Message (10 to 1000 characters)</label>
      <textarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        rows={10}
        maxLength={1000}
        placeholder="Example: VerifiedRoomie will be offline tonight from 12am to 1am for an upgrade."
        className={input}
      />
      <p className="text-right text-xs text-slate-500">{message.length}/1000</p>

      <label className="mt-2 block text-sm font-semibold text-slate-700">Page to open when they tap it (optional)</label>
      <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="/feed" className={input} />

      <label className="mt-4 flex items-start gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} className="mt-1" />
        <span>
          Also send it by email. Leave this off for small news. It is blocked above 80 people so the daily email
          allowance is not used up.
        </span>
      </label>

      <button
        onClick={ask}
        disabled={loading}
        className="mt-4 w-full rounded-xl bg-brand-600 px-4 py-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
      >
        {loading ? "Sending..." : "Send announcement"}
      </button>
      {done && <p className="mt-2 rounded-lg bg-green-50 p-2.5 text-sm font-medium text-green-800">{done}</p>}
      {error && <p role="alert" className="mt-2 rounded-lg bg-red-50 p-2.5 text-sm text-red-700">{error}</p>}
      <ConfirmDialog
        open={asking}
        title="Send this announcement?"
        message={`It goes to ${count ?? "all"} ${(AUDIENCES.find((a) => a.key === audience)?.label ?? "").toLowerCase()}${email ? " by notice AND email" : " as an in-app notice"}. It cannot be taken back.`}
        confirmLabel="Yes, send it"
        onConfirm={() => void send()}
        onCancel={() => setAsking(false)}
      />
    </div>
  );
}
