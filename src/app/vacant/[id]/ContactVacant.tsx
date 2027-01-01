"use client";

import { friendlyError } from "@/lib/friendlyError";
import { useConfirm } from "@/components/ConfirmDialog";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import BuyPointsModal from "@/components/BuyPointsModal";

export default function ContactVacant({ apartmentId, points }: { apartmentId: string; points: number }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPlans, setShowPlans] = useState(false);
  const { ask, dialog } = useConfirm();

  async function contact() {
    if (points < 1) {
      setShowPlans(true);
      return;
    }
    if (!(await ask("Their WhatsApp number will be shown to you.", { title: "Contact this agent for 1 Connect Point?", confirmLabel: "Yes, contact them" }))) {
      return;
    }
    setLoading(true);
    setError("");
    const { error } = await createClient().rpc("contact_vacant", { p_id: apartmentId });
    setLoading(false);
    if (error) {
      if (error.message.includes("no Connect Points")) {
        setShowPlans(true);
        return;
      }
      setError(friendlyError(error.message));
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        onClick={contact}
        disabled={loading}
        className="rounded-xl bg-brand-600 px-6 py-3 font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-60"
      >
        {loading ? "Please wait..." : "Contact the agent"}
      </button>
      <p className="text-center text-xs text-slate-500">
        {points < 1
          ? "You have no Connect Points left. Tap the button to see the packages."
          : `Uses 1 Connect Point. You have ${points} left.`}
      </p>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {dialog}
      <BuyPointsModal open={showPlans} onClose={() => setShowPlans(false)} />
    </div>
  );
}
