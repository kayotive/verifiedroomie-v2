"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Device = { id: string; friendly_name?: string | null };

export default function MfaForm({ next }: { next: string }) {
  const supabase = createClient();
  const [devices, setDevices] = useState<Device[]>([]);
  const [factorId, setFactorId] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    supabase.auth.mfa.listFactors().then(({ data }) => {
      const list = (data?.totp ?? []) as Device[];
      setDevices(list);
      if (list[0]) setFactorId(list[0].id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!factorId) {
      setError("We could not find your authenticator. Refresh the page and try again.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s/g, "") });
    if (error) {
      setBusy(false);
      setCode("");
      setError(
        /rate|too many/i.test(error.message)
          ? "Too many tries. Wait a few minutes, then try again."
          : "That code did not work. Codes change every 30 seconds, so type the one showing now. If it keeps failing, make sure your phone's date and time are set to automatic."
      );
      return;
    }
    // Full page load so every page picks up the checked login
    window.location.assign(next);
  }

  async function signOut() {
    await supabase.auth.signOut();
    window.location.assign("/login");
  }

  return (
    <main className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md flex-col justify-center px-6 py-10">
      <h1 className="text-3xl font-bold text-gray-900">Two-step login</h1>
      <p className="mb-6 mt-1 text-gray-600">
        Open your authenticator app and type the 6-digit code for VerifiedRoomie.
      </p>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {devices.length > 1 && (
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Which authenticator</label>
            <select
              value={factorId}
              onChange={(e) => setFactorId(e.target.value)}
              className="w-full rounded-xl border border-gray-300 px-4 py-3 text-gray-900"
            >
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.friendly_name || "Authenticator"}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">6-digit code</label>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            required
            pattern="[0-9 ]{6,7}"
            maxLength={7}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="w-full rounded-xl border border-gray-300 px-4 py-3 text-center text-2xl tracking-[0.4em] text-gray-900 focus:border-emerald-600 focus:outline-none"
          />
        </div>
        {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <button
          type="submit"
          disabled={busy || code.replace(/\s/g, "").length < 6}
          className="rounded-xl bg-emerald-600 px-6 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {busy ? "Checking..." : "Confirm"}
        </button>
        <button type="button" onClick={signOut} className="text-sm font-semibold text-gray-600 underline">
          Log out and use another account
        </button>
        <p className="text-center text-xs text-gray-500">
          Lost your phone? Ask the owner to reset your two-step login, then log in and set it up again.
        </p>
      </form>
    </main>
  );
}
