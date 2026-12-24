"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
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
  // Drawn on the page body, outside any card or list, so it always sits on top of the screen the person is looking at
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // While the window is open, the page behind it does not scroll
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // If the person comes back with the Back button, do not leave the "Opening Paystack" cover on
  useEffect(() => {
    function onShow(e: PageTransitionEvent) {
      if (e.persisted) setPaying(null);
    }
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  if (!open || !mounted) return null;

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

  return createPortal(
    <div
      className="fixed inset-0 z-[100] overflow-y-auto bg-black/60"
      role="dialog"
      aria-modal="true"
      aria-label="Get Connect Points"
      onClick={close}
    >
      <div className="flex min-h-full items-start justify-center p-3 sm:items-center sm:p-4">
      <div
        className="relative w-full max-w-3xl rounded-3xl bg-white p-5 shadow-xl sm:p-8"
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
        <p className="mt-2 text-sm text-slate-600 sm:text-base">
          Each connection uses 1 point. Browsing is always free and your credits never expire.
        </p>

        <div
          role="note"
          className="mt-4 rounded-2xl border-2 border-amber-400 bg-amber-50 p-3 text-amber-950 sm:p-4"
        >
          <p className="flex items-start gap-2 text-sm font-extrabold sm:text-base">
            <span aria-hidden="true">⚠️</span>
            <span>Stay on the payment screen until you see a success or failure message.</span>
          </p>
          <p className="mt-1.5 text-xs font-medium text-amber-900 sm:text-sm">
            Paid but got no points?{" "}
            <a href="/contact" target="_blank" rel="noopener" className="font-bold underline">
              Write to us
            </a>{" "}
            and we&apos;ll fix it.
          </p>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 sm:gap-4">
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
              <p className="mt-2 flex-1 text-sm text-slate-600 sm:mt-3">{plan.blurb}</p>
              <ul className="mt-3 hidden space-y-1 text-xs text-slate-600 sm:block">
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
            className="text-sm font-semibold text-brand-700 underline decoration-brand-300 underline-offset-4 transition hover:text-brand-800 hover:decoration-brand-600"
          >
            Close
          </button>
        </div>
      </div>
      {paying !== null && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-white/95 p-6 text-center"
          onClick={(e) => e.stopPropagation()}
        >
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
    </div>,
    document.body
  );
}