"use client";

import { useEffect, useState } from "react";
import { PLANS, perConnection, type Plan } from "@/lib/plans";

export default function BuyPointsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [paying, setPaying] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  function close() {
    setError("");
    setPaying(null);
    onClose();
  }

  // Opens Paystack's secure payment page. Points are added only after Paystack confirms the payment.
  async function choose(plan: Plan) {
    setError("");
    setPaying(plan.id);
    try {
      const res = await fetch("/api/payments/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planId: plan.id,
          // So the payment page can bring the person back to where they were
          returnTo: window.location.pathname + window.location.search,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.url) {
        setError(json.error || "Something went wrong. Please try again.");
        setPaying(null);
        return;
      }
      window.location.href = json.url;
    } catch {
      setError("Network problem. Please check your connection and try again.");
      setPaying(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Get Connect Points"
      onClick={close}
    >
      <div
        className="relative max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-6 shadow-xl sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={close}
          aria-label="Close"
          className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full text-xl text-slate-500 transition hover:bg-slate-100"
        >
          ✕
        </button>

        <p className="text-sm font-semibold text-brand-700">Connect Points</p>
        <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          You&apos;re out of Connect Points
        </h2>
        <p className="mt-2 text-slate-600">
          Each connection uses 1 point. Pick a package to keep connecting. Browsing is always free,
          and your credits never expire.
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`relative flex flex-col rounded-2xl border p-4 ${
                plan.popular ? "border-brand-600 ring-2 ring-brand-100" : "border-slate-200"
              }`}
            >
              {plan.popular && (
                <span className="absolute -top-3 left-4 rounded-full bg-brand-600 px-3 py-0.5 text-xs font-bold text-white">
                  Most popular
                </span>
              )}
              <p className="font-bold text-slate-900">{plan.name}</p>
              <p className="mt-1 text-3xl font-extrabold text-slate-900">
                ₦{plan.price.toLocaleString("en-NG")}
              </p>
              <p className="text-sm font-semibold text-brand-700">
                {plan.connections} connections
              </p>
              <p className="mt-1 text-xs text-slate-500">
                About ₦{perConnection(plan).toLocaleString("en-NG")} each
              </p>
              <p className="mt-3 flex-1 text-sm text-slate-600">{plan.blurb}</p>
              <ul className="mt-3 space-y-1 text-xs text-slate-600">
                <li>✓ Phone number shared once accepted</li>
                <li>✓ Credits never expire</li>
              </ul>
              <button
                type="button"
                onClick={() => choose(plan)}
                disabled={paying !== null}
                className={`mt-4 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:opacity-60 ${
                  plan.popular
                    ? "bg-brand-600 text-white hover:bg-brand-700"
                    : "border border-slate-200 text-slate-800 hover:bg-slate-50"
                }`}
              >
                {paying === plan.id ? "Opening payment..." : `Choose ${plan.name}`}
              </button>
            </div>
          ))}
        </div>

        {error && (
          <p className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </p>
        )}

        <div className="mt-6 text-center">
          <button
            type="button"
            onClick={close}
            className="text-sm font-semibold text-slate-600 transition hover:text-slate-900"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}