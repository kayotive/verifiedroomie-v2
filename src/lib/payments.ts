import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

// Paystack (paystack.com) payment helpers. Server-side only: the secret key must never reach the browser.
// The same web address is used for test and live. The KEY decides which one you are in:
//   sk_test_...  = test mode (no real money moves, only Paystack test cards work)
//   sk_live_...  = live mode (real money)
// If PAYSTACK_SECRET_KEY is missing, payments simply say "not set up yet" and nothing is charged.

const PAYSTACK_BASE = "https://api.paystack.co";

export function paystackBase() {
  return PAYSTACK_BASE;
}

export function paystackSecret() {
  return process.env.PAYSTACK_SECRET_KEY || "";
}

export function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase server keys are not set");
  return createClient(url, key, { auth: { persistSession: false } });
}

// Paystack signs the raw body with HMAC SHA512 (lowercase hex) using your secret key and sends it in
// the x-paystack-signature header. The payment is still confirmed with Paystack before any credit,
// so the signature is only the first gate.
export function validSignature(raw: string, header: string, secret: string) {
  if (!header || !secret) return false;
  const want = Buffer.from(crypto.createHmac("sha512", secret).update(raw).digest("hex"));
  const got = Buffer.from(header.trim().toLowerCase());
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

export type SettleResult = "credited" | "already" | "pending" | "failed" | "mismatch" | "unknown";

// Asks Paystack whether the payment really succeeded, then adds the points (once).
// Used by the webhook, the "payment complete" page and the admin "Check with Paystack" button,
// so whichever arrives first wins and the others do nothing.
export async function settlePayment(ref: string): Promise<SettleResult> {
  const admin = adminClient();

  const { data: pay } = await admin
    .from("payments")
    .select("tx_ref, amount_kobo, status")
    .eq("tx_ref", ref)
    .maybeSingle();
  if (!pay) return "unknown";
  if (pay.status === "paid") return "already";

  const res = await fetch(`${PAYSTACK_BASE}/transaction/verify/${encodeURIComponent(ref)}`, {
    headers: { Authorization: `Bearer ${paystackSecret()}` },
    cache: "no-store",
  });
  if (res.status === 404) return "unknown";
  if (!res.ok) throw new Error(`Paystack verify failed (${res.status})`);

  const json = (await res.json()) as {
    status?: boolean;
    data?: { status?: string; amount?: number | string; currency?: string };
  };
  const status = String(json.data?.status ?? "").toLowerCase();
  // "ongoing", "pending", "processing" and "abandoned" mean the person has not finished paying (yet)
  if (["ongoing", "pending", "processing", "queued", "abandoned"].includes(status)) return "pending";
  if (status !== "success") return "failed";

  // Paystack reports the amount in kobo, the same unit we stored. It must be exactly what we asked for.
  const paid = Number(json.data?.amount);
  const currency = String(json.data?.currency ?? "NGN").toUpperCase();
  if (paid !== pay.amount_kobo || currency !== "NGN") {
    console.error("Paystack amount mismatch", { ref, paid, currency, expected: pay.amount_kobo });
    // Keep a permanent note so it shows in Admin: audit > Checks, not only in the server log
    await admin.from("payment_mismatches").insert({
      tx_ref: ref,
      expected_kobo: pay.amount_kobo,
      squad_amount: paid, // column name is old; it holds the provider's amount in kobo
      note: "Paystack reported a different amount from the one we asked for. No points were added.",
    });
    return "mismatch";
  }

  const { data, error } = await admin.rpc("credit_payment", { p_ref: ref });
  if (error) throw new Error(error.message);
  return data === "credited" ? "credited" : data === "already" ? "already" : "unknown";
}
