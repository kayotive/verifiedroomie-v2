import { createClient } from "@/lib/supabase/server";
import { paystackBase, paystackSecret, settlePayment } from "@/lib/payments";

// What Paystack really says about a payment, without adding any points.
export type PaystackState = "success" | "abandoned" | "failed" | "pending" | "unknown";

export async function paystackState(ref: string): Promise<PaystackState> {
  const res = await fetch(`${paystackBase()}/transaction/verify/${encodeURIComponent(ref)}`, {
    headers: { Authorization: `Bearer ${paystackSecret()}` },
    cache: "no-store",
  });
  if (res.status === 404) return "unknown";
  if (!res.ok) throw new Error(`Paystack verify failed (${res.status})`);
  const json = (await res.json()) as { data?: { status?: string } };
  const s = String(json.data?.status ?? "").toLowerCase();
  if (s === "success") return "success";
  if (s === "abandoned") return "abandoned";
  if (["ongoing", "pending", "processing", "queued"].includes(s)) return "pending";
  return "failed";
}

export type DismissOutcome = "dismissed" | "credited" | "in_progress" | "mismatch" | "error";

type Supa = Awaited<ReturnType<typeof createClient>>;

// Dismisses one payment ONLY if Paystack says the person did not pay.
// If Paystack says it went through, the points are added instead (never hide a real payment).
export async function dismissIfNotPaid(supabase: Supa, id: string, ref: string): Promise<DismissOutcome> {
  try {
    const settled = await settlePayment(ref);
    if (settled === "credited" || settled === "already") return "credited";
    if (settled === "mismatch") return "mismatch";

    let why = "";
    if (settled === "unknown") why = "Paystack does not know this reference";
    else if (settled === "failed") why = "Paystack says it failed";
    else {
      // "pending" covers both "still in progress" and "abandoned": ask again to tell them apart
      const state = await paystackState(ref);
      if (state === "success") {
        const again = await settlePayment(ref);
        return again === "credited" || again === "already" ? "credited" : "in_progress";
      }
      if (state !== "abandoned") return "in_progress";
      why = "Paystack says abandoned (opened the payment page, did not pay)";
    }

    const { error } = await supabase.rpc("admin_dismiss_payment", { p_id: id, p_note: why });
    if (error) return "in_progress";
    return "dismissed";
  } catch {
    return "error";
  }
}
