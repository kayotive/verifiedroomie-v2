import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

// Squad (squadco.com) payment helpers. Server-side only: the secret key must never reach the browser.
// SQUAD_API_BASE defaults to the SANDBOX, so a missing setting can never charge real money.

export function squadBase() {
  return (process.env.SQUAD_API_BASE || "https://sandbox-api-d.squadco.com").replace(/\/$/, "");
}

export function squadSecret() {
  return process.env.SQUAD_SECRET_KEY || "";
}

export function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase server keys are not set");
  return createClient(url, key, { auth: { persistSession: false } });
}

// Squad signs the body with HMAC SHA512 (hex, upper case) using the secret key and sends it in
// the x-squad-encrypted-body header. Its docs are not clear whether the raw text or the re-written
// JSON is signed, so we accept either. The payment is still confirmed with Squad before any credit.
export function validSignature(raw: string, header: string, secret: string) {
  if (!header || !secret) return false;
  const candidates = [raw];
  try {
    candidates.push(JSON.stringify(JSON.parse(raw)));
  } catch {
    /* not JSON: only the raw text is tried */
  }
  const got = Buffer.from(header.trim().toUpperCase());
  return candidates.some((text) => {
    const want = Buffer.from(
      crypto.createHmac("sha512", secret).update(text).digest("hex").toUpperCase()
    );
    return want.length === got.length && crypto.timingSafeEqual(want, got);
  });
}

export type SettleResult = "credited" | "already" | "pending" | "failed" | "mismatch" | "unknown";

// Asks Squad whether the payment really succeeded, then adds the points (once).
// Used by both the webhook and the "payment complete" page, so whichever arrives first wins.
export async function settlePayment(ref: string): Promise<SettleResult> {
  const admin = adminClient();

  const { data: pay } = await admin
    .from("payments")
    .select("tx_ref, amount_kobo, status")
    .eq("tx_ref", ref)
    .maybeSingle();
  if (!pay) return "unknown";
  if (pay.status === "paid") return "already";

  const res = await fetch(`${squadBase()}/transaction/verify/${encodeURIComponent(ref)}`, {
    headers: { Authorization: `Bearer ${squadSecret()}` },
    cache: "no-store",
  });
  if (res.status === 400) return "unknown";
  if (!res.ok) throw new Error(`Squad verify failed (${res.status})`);

  const json = (await res.json()) as {
    data?: { transaction_status?: string; transaction_amount?: number | string };
  };
  const status = String(json.data?.transaction_status ?? "").toLowerCase();
  if (status === "pending") return "pending";
  if (status !== "success") return "failed";

  // We set the amount ourselves when the payment was started. Squad's docs do not say whether
  // it reports kobo or naira here, so accept either, but never less than we asked for.
  const paid = Number(json.data?.transaction_amount);
  if (paid !== pay.amount_kobo && paid !== pay.amount_kobo / 100) {
    console.error("Squad amount mismatch", { ref, paid, expected: pay.amount_kobo });
    // Keep a permanent note so it shows in Admin: audit > Checks, not only in the server log
    await admin.from("payment_mismatches").insert({
      tx_ref: ref,
      expected_kobo: pay.amount_kobo,
      squad_amount: paid,
      note: "Squad reported a different amount from the one we asked for. No points were added.",
    });
    return "mismatch";
  }

  const { data, error } = await admin.rpc("credit_payment", { p_ref: ref });
  if (error) throw new Error(error.message);
  return data === "credited" ? "credited" : data === "already" ? "already" : "unknown";
}
