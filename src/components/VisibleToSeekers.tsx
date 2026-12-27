"use client";

import { friendlyError } from "@/lib/friendlyError";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** A seeker's switch: show me to other seekers. On by default, so anyone can hide themselves. */
export default function VisibleToSeekers({ initial }: { initial: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function toggle() {
    setLoading(true);
    setError("");
    const { data, error } = await createClient().rpc("set_visible_to_seekers", { p_on: !on });
    setLoading(false);
    if (error) return setError(friendlyError(error.message));
    setOn(Boolean(data));
    router.refresh();
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-bold text-slate-900">Show me to other seekers</p>
          <p className="mt-1 text-sm text-slate-600">
            {on
              ? "Other seekers can see your photo, first name, age, gender, occupation, About text and the area you are looking in, and can ask to connect. They never see your phone number unless you accept. Turn this off and you disappear from their list."
              : "You are hidden from other seekers and nobody can send you a roommate request. You can still browse other seekers and send requests. Turn this on to be shown again."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Show me to other seekers"
          onClick={toggle}
          disabled={loading}
          className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50 ${on ? "bg-green-600" : "bg-slate-300"}`}
        >
          <span
            className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-[1.375rem]" : "left-0.5"}`}
          />
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 p-2.5 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
