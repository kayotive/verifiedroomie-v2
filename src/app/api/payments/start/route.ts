import crypto from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { PLANS } from "@/lib/plans";
import { SITE_URL } from "@/lib/site";
import { adminClient, paystackBase, paystackSecret } from "@/lib/payments";
import { RETURN_COOKIE, safeReturnPath } from "@/lib/returnTo";

// Starts a Paystack checkout for the logged-in person. The price comes from our own PLANS list,
// never from the browser, so nobody can pay less by editing the request.
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return NextResponse.json({ error: "Please log in first." }, { status: 401 });

  let planId = "";
  let returnTo: string | null = null;
  try {
    const body = await request.json();
    planId = String(body.planId ?? "");
    returnTo = safeReturnPath(body.returnTo);
  } catch {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }
  const plan = PLANS.find((p) => p.id === planId);
  if (!plan) return NextResponse.json({ error: "Unknown package." }, { status: 400 });

  if (!paystackSecret()) {
    return NextResponse.json({ error: "Payments are not set up yet." }, { status: 503 });
  }

  const admin = adminClient();

  // Stop someone from creating endless unpaid attempts
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count } = await admin
    .from("payments")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("status", "pending")
    .gte("created_at", since);
  if ((count ?? 0) >= 10) {
    return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
  }

  // So you can see who paid on the Paystack transaction page (the email is still the customer's identity)
  const { data: prof } = await supabase
    .from("profiles")
    .select("full_name, user_type")
    .eq("id", user.id)
    .maybeSingle();
  const buyerName = String(prof?.full_name ?? "").slice(0, 100) || "(no name)";
  const buyerType = String(prof?.user_type ?? "").slice(0, 20) || "unknown";

  const ref = `VR-${crypto.randomUUID()}`;
  const amountKobo = plan.price * 100;

  const { error: insertError } = await admin.from("payments").insert({
    tx_ref: ref,
    user_id: user.id,
    plan_id: plan.id,
    points: plan.connections,
    amount_kobo: amountKobo,
  });
  if (insertError) {
    return NextResponse.json({ error: "Could not start the payment." }, { status: 500 });
  }

  const res = await fetch(`${paystackBase()}/transaction/initialize`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${paystackSecret()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: amountKobo,
      email: user.email,
      currency: "NGN",
      reference: ref,
      callback_url: `${SITE_URL}/payment/complete?ref=${encodeURIComponent(ref)}`,
      metadata: {
        user_id: user.id,
        plan_id: plan.id,
        custom_fields: [
          { display_name: "Name", variable_name: "buyer_name", value: buyerName },
          { display_name: "Account type", variable_name: "account_type", value: buyerType },
          { display_name: "Package", variable_name: "package", value: `${plan.name} (${plan.connections} points)` },
        ],
      },
    }),
  });

  const json = (await res.json().catch(() => null)) as { data?: { authorization_url?: string } } | null;
  const url = json?.data?.authorization_url;
  if (!res.ok || !url) {
    console.error("Paystack initialize failed", res.status, json);
    return NextResponse.json({ error: "The payment page could not be opened. Please try again." }, { status: 502 });
  }

  const response = NextResponse.json({ url });
  // Remember where the person was, so the payment page can bring them back. Cleared if there is none.
  response.cookies.set(RETURN_COOKIE, returnTo ?? "", {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: returnTo ? 60 * 60 : 0,
  });
  return response;
}
