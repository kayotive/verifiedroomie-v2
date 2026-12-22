"use client";

import { useEffect, useState } from "react";
import { disablePush, enablePush, getPushState, type PushState } from "@/lib/pushClient";

/** "Phone alerts" switch. Hidden when the browser cannot do it or the server is not set up yet. */
export default function PushToggle({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    getPushState().then(setState);
  }, []);

  if (!state || state === "unconfigured" || state === "unsupported") return null;

  async function turnOn() {
    setBusy(true);
    setMsg("");
    const problem = await enablePush();
    setMsg(problem);
    setState(await getPushState());
    setBusy(false);
  }
  async function turnOff() {
    setBusy(true);
    await disablePush();
    setState(await getPushState());
    setBusy(false);
  }

  return (
    <section className={`rounded-2xl border border-emerald-200 bg-emerald-50 ${compact ? "p-3" : "p-4"}`}>
      <p className="font-semibold text-emerald-900">🔔 Phone alerts</p>
      {state === "ios_install" ? (
        <p className="mt-1 text-sm text-emerald-900">
          To get alerts on an iPhone, first add VerifiedRoomie to your Home Screen (Share button, then &ldquo;Add to Home
          Screen&rdquo;), open it from there, and come back here.
        </p>
      ) : state === "denied" ? (
        <p className="mt-1 text-sm text-emerald-900">
          Alerts are blocked for this site. Allow notifications in your browser settings, then come back here.
        </p>
      ) : state === "on" ? (
        <>
          <p className="mt-1 text-sm text-emerald-900">
            On. We&apos;ll alert this phone when someone sends or answers a request.
          </p>
          <button
            type="button"
            onClick={turnOff}
            disabled={busy}
            className="mt-2 rounded-xl border border-emerald-600 px-4 py-2 text-sm font-semibold text-emerald-700 disabled:opacity-60"
          >
            Turn off
          </button>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-emerald-900">
            Get a buzz on this phone when someone sends or answers a request, so you never miss one.
          </p>
          <button
            type="button"
            onClick={turnOn}
            disabled={busy}
            className="mt-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {busy ? "Please wait…" : "Turn on phone alerts"}
          </button>
        </>
      )}
      {msg && <p className="mt-2 text-sm text-red-700">{msg}</p>}
    </section>
  );
}
