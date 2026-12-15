import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/payments";
import { dismissIfNotPaid } from "@/lib/paymentDismiss";

export const maxDuration = 60;

const BATCH = 30; // payments checked per press of "Dismiss all", to stay inside the time limit

// "Dismiss": hides payments that were started but never paid. Paystack is asked first for every one.
// A payment Paystack says went through is credited instead of hidden.
export async function POST(request: Request) {
  let id = "";
  let all = false;
  try {
    const body = await request.json();
    id = typeof body.id === "string" ? body.id.slice(0, 64) : "";
    all = body.all === true;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!id && !all) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please log in." }, { status: 401 });
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) return NextResponse.json({ error: "Not allowed." }, { status: 403 });

  const admin = adminClient();
  const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();

  if (id) {
    const { data: pay } = await admin.from("payments").select("id, tx_ref, status").eq("id", id).maybeSingle();
    if (!pay) return NextResponse.json({ error: "Payment not found." }, { status: 404 });
    if (pay.status === "paid") return NextResponse.json({ result: "credited" });
    const result = await dismissIfNotPaid(supabase, pay.id, pay.tx_ref);
    return NextResponse.json({ result });
  }

  const { data: rows } = await admin
    .from("payments")
    .select("id, tx_ref")
    .eq("status", "pending")
    .is("dismissed_at", null)
    .lt("created_at", cutoff)
    .order("created_at", { ascending: true })
    .limit(BATCH);

  const tally = { dismissed: 0, credited: 0, in_progress: 0, skipped: 0 };
  for (const p of rows ?? []) {
    const r = await dismissIfNotPaid(supabase, p.id, p.tx_ref);
    if (r === "dismissed") tally.dismissed += 1;
    else if (r === "credited") tally.credited += 1;
    else if (r === "in_progress") tally.in_progress += 1;
    else tally.skipped += 1;
  }

  const { count } = await admin
    .from("payments")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending")
    .is("dismissed_at", null)
    .lt("created_at", cutoff);

  return NextResponse.json({ ...tally, remaining: count ?? 0 });
}
