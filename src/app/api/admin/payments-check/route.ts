import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { settlePayment } from "@/lib/payments";
import { paystackState } from "@/lib/paymentDismiss";

// "Check with Paystack": asks Paystack whether this payment really succeeded, and adds the points (once) if it did.
// This is the same check the webhook runs, so it is always safe to press.
export async function POST(request: Request) {
  let ref = "";
  try {
    const body = await request.json();
    ref = typeof body.ref === "string" ? body.ref.slice(0, 100) : "";
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!ref) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please log in." }, { status: 401 });
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) return NextResponse.json({ error: "Not allowed." }, { status: 403 });

  try {
    const result = await settlePayment(ref);
    // "pending" can mean "still paying" or "opened the page and left": ask Paystack which one it is
    let state: string | undefined;
    if (result === "pending") {
      try {
        state = await paystackState(ref);
      } catch {
        state = undefined;
      }
    }
    return NextResponse.json({ result, state });
  } catch {
    return NextResponse.json({ error: "Could not reach Paystack. Try again in a minute." }, { status: 502 });
  }
}
