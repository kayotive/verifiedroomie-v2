import { NextResponse, type NextRequest } from "next/server";
import { settlePayment, squadSecret, validSignature } from "@/lib/squad";

// Squad calls this after a payment. Set it in the Squad dashboard:
//   Profile > API & Webhook > Webhook URL = https://verifiedroomie.com/api/payments/webhook
// We (1) check the signature, then (2) ask Squad directly whether the payment succeeded,
// and only then (3) add the points, once.
export async function POST(request: NextRequest) {
  const secret = squadSecret();
  if (!secret) return NextResponse.json({ error: "Not set up" }, { status: 500 });

  const raw = await request.text();
  const signature = request.headers.get("x-squad-encrypted-body") ?? "";
  if (!validSignature(raw, signature, secret)) {
    return NextResponse.json({ error: "Bad signature" }, { status: 401 });
  }

  let body: { Event?: string; TransactionRef?: string; Body?: { transaction_ref?: string } };
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  const ref = body.TransactionRef ?? body.Body?.transaction_ref;
  if (body.Event !== "charge_successful" || !ref) {
    return NextResponse.json({ skipped: true });
  }

  try {
    await settlePayment(ref);
  } catch (e) {
    console.error("Squad webhook failed", e);
    // A non-200 answer lets Squad try again later
    return NextResponse.json({ error: "Try again" }, { status: 502 });
  }

  return NextResponse.json({
    response_code: 200,
    transaction_reference: ref,
    response_description: "Success",
  });
}
