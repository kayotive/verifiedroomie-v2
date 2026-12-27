"use client";

import { friendlyError } from "@/lib/friendlyError";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import LocationSelect from "@/components/LocationSelect";
import TypePicker from "@/components/TypePicker";

export default function SwitchRole({ userType }: { userType: string }) {
  const isSeeker = userType === "seeker";
  const [open, setOpen] = useState(false);
  const [state, setState] = useState("");
  const [area, setArea] = useState("");
  const [types, setTypes] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    setError("");
    if (!isSeeker && !state) {
      setError("Please choose where you are looking.");
      return;
    }
    setLoading(true);
    const { error } = await createClient().rpc("switch_role", {
      p_to: isSeeker ? "owner" : "seeker",
      p_state: isSeeker ? null : state,
      p_area: isSeeker ? null : area || null,
      p_types: isSeeker ? [] : types,
    });
    if (error) {
      setLoading(false);
      setError(friendlyError(error.message));
      return;
    }
    // Full reload so the menu and every page pick up the new role
    window.location.assign(isSeeker ? "/listings/new" : "/feed");
  }

  return (
    <section className="mt-8 rounded-2xl border border-gray-200 bg-white p-4">
      <h2 className="font-semibold text-gray-900">
        {isSeeker ? "Found an apartment to share?" : "Not sharing an apartment any more?"}
      </h2>
      <p className="mt-1 text-sm text-gray-600">
        {isSeeker
          ? "Switch to an owner account. You keep your account, photo and Connect Points. Your seeker profile stops showing to owners, and you will be asked to create your apartment."
          : "Switch to a seeker account and look for a place or a roomie. Delete your apartment first. You keep your account, photo and Connect Points."}
      </p>
      <p className="mt-1 text-xs text-gray-500">
        Requests you sent must be cancelled first (under Requests). Requests sent to you are cleared automatically. You can switch once every 7 days.
      </p>

      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-3 rounded-xl border border-emerald-600 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50"
        >
          {isSeeker ? "🏠 I now have an apartment" : "🔍 I'm now looking for a place"}
        </button>
      ) : (
        <div className="mt-3 flex flex-col gap-4">
          {!isSeeker && (
            <>
              <LocationSelect
                state={state}
                area={area}
                onChange={(s, a) => {
                  setState(s);
                  setArea(a);
                }}
                inputClass="w-full rounded-xl border border-gray-300 px-4 py-3 text-gray-900 focus:border-emerald-600 focus:outline-none"
                labelClass="mb-1 block text-sm font-medium text-gray-700"
              />
              <TypePicker
                value={types}
                onChange={setTypes}
                labelClass="mb-2 block text-sm font-medium text-gray-700"
              />
            </>
          )}
          {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setError("");
              }}
              disabled={loading}
              className="flex-1 rounded-xl border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirm}
              disabled={loading}
              className="flex-1 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {loading ? "Switching..." : "Confirm switch"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}