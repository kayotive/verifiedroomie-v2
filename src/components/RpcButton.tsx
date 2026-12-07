"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import BuyPointsModal from "@/components/BuyPointsModal";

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
  /** If set, the person must agree to this question first. */
  confirm?: string;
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

  async function run() {
    if (confirm && !window.confirm(confirm)) return;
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
      setError(error.message);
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
        onClick={run}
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
      {spendsPoint && <BuyPointsModal open={showPlans} onClose={() => setShowPlans(false)} />}
    </div>
  );
}