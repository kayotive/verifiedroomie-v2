"use client";

import { friendlyError } from "@/lib/friendlyError";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** A seeker's switch: let group leaders invite me. Off by default. */
export default function OpenToInvites({ initial, photoOk }: { initial: boolean; photoOk: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function toggle() {
    setLoading(true);
    setError("");
    const { data, error } = await createClient().rpc("set_open_to_invites", { p_on: !on });
    setLoading(false);
    if (error) return setError(friendlyError(error.message));
    setOn(Boolean(data));
    router.refresh();
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-bold text-slate-900">Let groups invite me</p>
          <p className="mt-1 text-sm text-slate-600">
            {on
              ? "Leaders of groups in your city or town, of your gender, can see your photo, first name, age and About text and invite you. You decide whether to join. It switches off by itself when you join a group."
              : "Turn this on and leaders of groups in your city or town, of your gender, can invite you. They see your photo, first name, age and About text, never your phone number."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Let groups invite me"
          onClick={toggle}
          disabled={loading || (!on && !photoOk)}
          className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50 ${on ? "bg-green-600" : "bg-slate-300"}`}
        >
          <span
            className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-[1.375rem]" : "left-0.5"}`}
          />
        </button>
      </div>
      {!photoOk && !on && (
        <p className="mt-2 text-xs text-amber-800">Your profile photo must be approved first.</p>
      )}
      {error && (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 p-2.5 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
