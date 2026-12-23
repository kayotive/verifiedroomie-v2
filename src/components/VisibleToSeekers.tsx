"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** A seeker's switch: let other seekers find me (and see others). Off by default. */
export default function VisibleToSeekers({ initial, photoOk }: { initial: boolean; photoOk: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function toggle() {
    setLoading(true);
    setError("");
    const { data, error } = await createClient().rpc("set_visible_to_seekers", { p_on: !on });
    setLoading(false);
    if (error) return setError(error.message);
    setOn(Boolean(data));
    router.refresh();
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-bold text-slate-900">Let other seekers find me</p>
          <p className="mt-1 text-sm text-slate-600">
            {on
              ? "Other seekers of your gender can see your photo, first name, age, About text and the area you are looking in, and can ask to connect. They never see your phone number unless you accept. Turn this off any time and you disappear from their list."
              : "Turn this on to see other seekers of your gender who are looking in your city or town, and to let them see you. They see your photo, first name, age, About text and area, never your phone number."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Let other seekers find me"
          onClick={toggle}
          disabled={loading || (!on && !photoOk)}
          className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50 ${on ? "bg-green-600" : "bg-slate-300"}`}
        >
          <span
            className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-[1.375rem]" : "left-0.5"}`}
          />
        </button>
      </div>
      {!photoOk && !on && <p className="mt-2 text-xs text-amber-800">Your profile photo must be approved first.</p>}
      {error && (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 p-2.5 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
