"use client";

import { useEffect, useState } from "react";
import { PLANS, perConnection, type Plan } from "@/lib/plans";

// The package picker for the "My Connect Points" page. Same checkout as the pop-up that appears
// when someone runs out of points, so a payment started here is confirmed the same way.
export default function BuyPackages() {
  const [paying, setPaying] = useState<string | null>(null);
  const [error, setError] = useState("");

  // If the person comes back with the Back button, do not leave the "Opening Paystack" cover on
  useEffect(() => {
    function onShow(e: PageTransitionEvent) {
      if (e.persisted) setPaying(null);
    }
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  async function choose(plan: Plan) {
    setError("");
    setPaying(plan.id);
    try {
      const res = await fetch("/api/payments/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId: plan.id, returnTo: "/points" }),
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
    <div>
      <div role="note" className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-amber-950 sm:p-5">
        <p className="flex items-start gap-2 text-base font-extrabold sm:text-lg">
          <span aria-hidden="true">⚠️</span>
          <span>
            Please don&apos;t leave the payment screen. Wait for the whole process to finish and see a success or
            failure screen before you close your browser.
          </span>
        </p>
        <p className="mt-2 text-sm font-medium text-amber-900">
          If you paid but didn&apos;t get your points, and your bank debited you successfully without a refund,{" "}
          <a href="/contact" target="_blank" rel="noopener" className="font-bold underline">
            write to us
          </a>{" "}
          and we&apos;ll fix it.
        </p>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {PLANS.map((plan) => (
          <div
            key={plan.id}
            className={`relative flex flex-col rounded-2xl border bg-white p-5 ${
              plan.popular ? "border-brand-600 ring-2 ring-brand-100" : "border-slate-200"
            }`}
          >
            {plan.popular && (
              <span className="absolute -top-3 left-4 rounded-full bg-brand-600 px-3 py-0.5 text-xs font-bold text-white">
                Most popular
              </span>
            )}
            <p className="font-bold text-slate-900">{plan.name}</p>
            <p className="mt-1 text-3xl font-extrabold text-slate-900">₦{plan.price.toLocaleString("en-NG")}</p>
            <p className="text-sm font-semibold text-brand-700">{plan.connections} Connect Points</p>
            <p className="mt-1 text-xs text-slate-500">About ₦{perConnection(plan).toLocaleString("en-NG")} each</p>
            <p className="mt-3 flex-1 text-sm text-slate-600">{plan.blurb}</p>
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
              {paying === plan.id ? "Opening payment..." : `Buy ${plan.name}`}
            </button>
          </div>
        ))}
      </div>

      {error && (
        <p className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>
      )}

      {paying !== null && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-white/95 p-6 text-center">
          <div className="max-w-sm">
            <p className="text-5xl" aria-hidden="true">
              ⏳
            </p>
            <h3 className="mt-4 text-2xl font-extrabold text-slate-900">Opening Paystack...</h3>
            <p className="mt-3 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-base font-extrabold text-amber-950">
              Please don&apos;t close this page. Stay until you see a success or failure screen.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
