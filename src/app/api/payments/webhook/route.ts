import { NextResponse, type NextRequest } from "next/server";
import { settlePayment, paystackSecret, validSignature } from "@/lib/payments";

// Paystack calls this after a payment. Set it in the Paystack dashboard:
//   Settings > API Keys & Webhooks > Webhook URL = https://verifiedroomie.com/api/payments/webhook
// (Test mode and live mode each have their own box.)
// We (1) check the signature, then (2) ask Paystack directly whether the payment succeeded,
// and only then (3) add the points, once.
export async function POST(request: NextRequest) {
  const secret = paystackSecret();
  if (!secret) return NextResponse.json({ error: "Not set up" }, { status: 500 });

  const raw = await request.text();
  const signature = request.headers.get("x-paystack-signature") ?? "";
  if (!validSignature(raw, signature, secret)) {
    return NextResponse.json({ error: "Bad signature" }, { status: 401 });
  }

  let body: { event?: string; data?: { reference?: string } };
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  const ref = body.data?.reference;
  if (body.event !== "charge.success" || !ref) {
    return NextResponse.json({ skipped: true });
  }

  try {
    await settlePayment(ref);
  } catch (e) {
    console.error("Paystack webhook failed", e);
    // A non-200 answer lets Paystack try again later
    return NextResponse.json({ error: "Try again" }, { status: 502 });
  }

  return NextResponse.json({ received: true });
}
