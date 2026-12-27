"use client";

import { friendlyError } from "@/lib/friendlyError";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import BuyPointsModal from "@/components/BuyPointsModal";
import { apartmentWords } from "@/lib/words";

const tones = {
  primary: "bg-brand-600 text-white shadow-sm hover:bg-brand-700",
  soft: "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
  danger: "border border-red-200 bg-white text-red-700 hover:bg-red-50",
  green: "bg-green-600 text-white shadow-sm hover:bg-green-700",
} as const;

/** One button that calls one database function, shows its error in plain words, then refreshes the page. */
export default function RpcButton({
  fn,
  args,
  children,
  confirm,
  confirmTitle = "Are you sure?",
  confirmLabel = "Yes, continue",
  tone = "primary",
  redirectTo,
  onDone,
  successText,
  spendsPoint = false,
  className = "",
}: {
  fn: string;
  args: Record<string, unknown>;
  children: ReactNode;
  /** If set, the person must agree first, in a box drawn by the app (never the browser's own pop-up). */
  confirm?: string;
  confirmTitle?: string;
  confirmLabel?: string;
  tone?: keyof typeof tones;
  redirectTo?: string;
  /** Runs after the database call worked (for example, to reload a pop-up). */
  onDone?: () => void;
  /** A short green line shown after it worked. */
  successText?: string;
  /** Set this on buttons that cost a Connect Point: if the person has none, the packages pop up instead of an error. */
  spendsPoint?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [showPlans, setShowPlans] = useState(false);

  const [asking, setAsking] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!asking) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setAsking(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [asking]);

  function click() {
    if (confirm) setAsking(true);
    else void run();
  }

  async function run() {
    setAsking(false);
    setLoading(true);
    setError("");
    setDone(false);
    const { error } = await createClient().rpc(fn, args);
    setLoading(false);
    if (error) {
      if (spendsPoint && error.message.includes("no Connect Points")) {
        setShowPlans(true);
        return;
      }
      setError(friendlyError(apartmentWords(error.message)));
      return;
    }
    setDone(true);
    if (redirectTo) router.push(redirectTo);
    router.refresh();
    onDone?.();
  }

  return (
    <div className={className}>
      <button
        type="button"
        onClick={click}
        disabled={loading}
        className={`w-full rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:opacity-60 ${tones[tone]}`}
      >
        {loading ? "Please wait..." : children}
      </button>
      {done && successText && (
        <p className="mt-2 rounded-lg bg-green-50 p-2.5 text-sm font-medium text-green-800">{successText}</p>
      )}
      {error && (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 p-2.5 text-sm text-red-700">
          {error}
        </p>
      )}
      {asking &&
        mounted &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={confirmTitle}
            className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-4 sm:items-center"
            onClick={() => setAsking(false)}
          >
            <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
              <h3 className="text-lg font-extrabold text-slate-900">{confirmTitle}</h3>
              <p className="mt-2 text-sm text-slate-600">{confirm}</p>
              <div className="mt-5 flex gap-3">
                <button
                  type="button"
                  onClick={() => setAsking(false)}
                  className="flex-1 rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Go back
                </button>
                <button
                  type="button"
                  onClick={() => void run()}
                  className={`flex-1 rounded-xl px-4 py-3 font-semibold ${tone === "danger" ? "bg-red-600 text-white hover:bg-red-700" : "bg-brand-600 text-white hover:bg-brand-700"}`}
                >
                  {confirmLabel}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      {spendsPoint && <BuyPointsModal open={showPlans} onClose={() => setShowPlans(false)} />}
    </div>
  );
}