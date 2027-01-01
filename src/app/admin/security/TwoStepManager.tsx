"use client";

import { useConfirm } from "@/components/ConfirmDialog";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Device = { id: string; name: string; added: string };
type Setup = { id: string; qr: string; secret: string };

export default function TwoStepManager({ devices, required }: { devices: Device[]; required: boolean }) {
  const supabase = createClient();
  const router = useRouter();
  const [name, setName] = useState("");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const { ask, dialog } = useConfirm();

  async function start() {
    setError("");
    setNotice("");
    setBusy(true);
    // Clear half-finished set-ups from earlier tries
    const { data: all } = await supabase.auth.mfa.listFactors();
    for (const f of all?.all ?? []) {
      if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
    const label = `${name.trim() || "Authenticator"} (${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })})`;
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: label });
    setBusy(false);
    if (error || !data) {
      setError(
        /already exists/i.test(error?.message ?? "")
          ? "You already added a device with that name today. Type a different name."
          : "We could not start the set-up. Please try again."
      );
      return;
    }
    setSetup({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (!setup) return;
    setError("");
    setBusy(true);
    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId: setup.id,
      code: code.replace(/\s/g, ""),
    });
    setBusy(false);
    if (error) {
      setCode("");
      setError("That code did not work. Type the code showing in the app right now (it changes every 30 seconds).");
      return;
    }
    setSetup(null);
    setCode("");
    setName("");
    setNotice("Done. Two-step login is now on for your account.");
    router.refresh();
  }

  async function cancelSetup() {
    if (setup) await supabase.auth.mfa.unenroll({ factorId: setup.id });
    setSetup(null);
    setCode("");
    setError("");
  }

  async function remove(d: Device) {
    const last = devices.length === 1;
    const ok = await ask(
      last
        ? `It is your only device. ${
            required ? "You will be asked to set up again straight away." : "Your account will go back to password only."
          }`
        : "You can add it again later.",
      { title: `Remove "${d.name}"?`, confirmLabel: "Yes, remove", tone: "danger" }
    );
    if (!ok) return;
    setError("");
    setNotice("");
    setBusy(true);
    const { error } = await supabase.auth.mfa.unenroll({ factorId: d.id });
    setBusy(false);
    if (error) {
      setError("We could not remove it. Log out, log in with your code, and try again.");
      return;
    }
    setNotice("Device removed.");
    window.location.reload();
  }

  return (
    <div className="mt-6 flex flex-col gap-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="font-bold text-slate-900">
          {devices.length > 0 ? "✅ Two-step login is on" : "Two-step login is not set up yet"}
        </h2>
        {required && devices.length === 0 && (
          <p className="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            Two-step login is now required for every admin. Set it up below to carry on.
          </p>
        )}
        {devices.length > 0 && (
          <ul className="mt-3 flex flex-col gap-2">
            {devices.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3 text-sm">
                <span>
                  <span className="font-semibold text-slate-900">{d.name}</span>
                </span>
                <button
                  onClick={() => remove(d)}
                  disabled={busy}
                  className="text-sm font-semibold text-red-600 underline disabled:opacity-60"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        {devices.length === 1 && (
          <p className="mt-3 text-sm text-slate-600">
            Tip: add a second device too (a spare phone, or the same app on a tablet). If one is lost, the other still
            gets you in.
          </p>
        )}
      </section>

      {!setup && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-bold text-slate-900">{devices.length > 0 ? "Add another device" : "Set it up"}</h2>
          <ol className="mt-2 list-decimal pl-5 text-sm text-slate-600">
            <li>Install an authenticator app on your phone (Google Authenticator, Microsoft Authenticator or Authy).</li>
            <li>Tap the button below to get a QR code.</li>
            <li>In the app, add an account and scan the code.</li>
            <li>Type the 6-digit code the app shows.</li>
          </ol>
          <label className="mb-1 mt-4 block text-sm font-medium text-slate-700">Name for this device (optional)</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={30}
            placeholder="My phone"
            className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900"
          />
          <button
            onClick={start}
            disabled={busy}
            className="mt-3 rounded-xl bg-emerald-600 px-6 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {busy ? "Please wait..." : "Show QR code"}
          </button>
        </section>
      )}

      {setup && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5">
          <h2 className="font-bold text-slate-900">Scan this with your authenticator app</h2>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qr} alt="QR code to scan" className="mx-auto mt-3 h-56 w-56 rounded-lg bg-white p-2" />
          <p className="mt-3 text-center text-xs text-slate-600">
            Cannot scan? Type this key into the app instead:
            <br />
            <span className="select-all break-all font-mono text-sm text-slate-900">{setup.secret}</span>
          </p>
          <form onSubmit={confirm} className="mt-4 flex flex-col gap-3">
            <label className="text-sm font-medium text-slate-700">Then type the 6-digit code it shows</label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              maxLength={7}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-center text-2xl tracking-[0.4em] text-slate-900"
            />
            <button
              type="submit"
              disabled={busy || code.replace(/\s/g, "").length < 6}
              className="rounded-xl bg-emerald-600 px-6 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {busy ? "Checking..." : "Turn on two-step login"}
            </button>
            <button type="button" onClick={cancelSetup} className="text-sm font-semibold text-slate-600 underline">
              Cancel
            </button>
          </form>
        </section>
      )}

      {dialog}
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    </div>
  );
}
