"use client";

import { friendlyError } from "@/lib/friendlyError";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { groupPlace, naira } from "@/lib/groups";

type Option = {
  apartment_id: string;
  area: string;
  state: string;
  yearly_rent: number;
  agent_name: string;
};

/** "We found a place": asks if it was an agent's apartment, so that apartment can be marked rented. */
export default function HousedPicker({ groupId }: { groupId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<Option[]>([]);
  const [pick, setPick] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function start() {
    setOpen(true);
    setError("");
    const { data } = await createClient().rpc("group_contacted_apartments", { p_group: groupId });
    setOptions((data ?? []) as Option[]);
  }

  async function finish() {
    setLoading(true);
    setError("");
    const { error } = await createClient().rpc("close_group_housed", {
      p_group: groupId,
      p_apartment: pick || null,
    });
    setLoading(false);
    if (error) {
      setError(friendlyError(error.message));
      return;
    }
    router.refresh();
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={start}
        className="w-full rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-green-700"
      >
        We found a place 🎉
      </button>
    );
  }

  return (
    <div className="rounded-2xl border border-green-200 bg-green-50 p-4 sm:col-span-2">
      <p className="font-semibold text-green-900">Congratulations! Did you take an agent&apos;s apartment?</p>
      {options.length > 0 ? (
        <div className="mt-3 flex flex-col gap-2">
          {options.map((o) => (
            <label key={o.apartment_id} className="flex items-center gap-2 text-sm text-slate-800">
              <input type="radio" name="took" checked={pick === o.apartment_id} onChange={() => setPick(o.apartment_id)} />
              {groupPlace(o.state, o.area)} · {naira(o.yearly_rent)} a year · Agent {o.agent_name}
            </label>
          ))}
          <label className="flex items-center gap-2 text-sm text-slate-800">
            <input type="radio" name="took" checked={pick === ""} onChange={() => setPick("")} />
            No, we found a place somewhere else
          </label>
        </div>
      ) : (
        <p className="mt-2 text-sm text-slate-700">You did not contact an agent, so we will just close the group as housed.</p>
      )}
      <p className="mt-3 text-xs text-slate-600">This tells everyone in the group that you are housed. The group closes and waiting requests get their Connect Points back.</p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={finish}
          disabled={loading}
          className="rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {loading ? "Please wait..." : "Confirm, we are housed"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700">
          Cancel
        </button>
      </div>
      {error && <p role="alert" className="mt-2 rounded-lg bg-red-50 p-2.5 text-sm text-red-700">{error}</p>}
    </div>
  );
}
