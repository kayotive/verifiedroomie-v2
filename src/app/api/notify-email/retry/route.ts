import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/safeEqual";
import { createClient } from "@supabase/supabase-js";
import { sendNotificationEmail, type Notification } from "@/lib/notifyEmail";

// Safety net. A scheduled job in Supabase calls this every 2 minutes.
// It sends any notification email from the last 24 hours that was never sent
// (for example because the webhook call was lost on the way).

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function POST(request: NextRequest) {
  const secret = process.env.EMAIL_WEBHOOK_SECRET;
  if (!secret || !safeEqual(request.headers.get("x-webhook-secret"), secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const apiKey = process.env.RESEND_API_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!apiKey || !url || !serviceKey) {
    return NextResponse.json({ error: "Server is not set up" }, { status: 500 });
  }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  // Give the normal webhook a minute to do its job first
  const newest = new Date(Date.now() - 60 * 1000).toISOString();
  const oldest = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await admin
    .from("notifications")
    .select("id, user_id, kind, message, detail, link")
    .is("emailed_at", null)
    .gt("created_at", oldest)
    .lt("created_at", newest)
    .order("created_at", { ascending: true })
    .limit(20);
  if (error) {
    console.error("notify retry: lookup failed", error.message);
    return NextResponse.json({ error: "Lookup failed" }, { status: 500 });
  }

  let sent = 0;
  let failed = 0;
  for (const n of (data ?? []) as Notification[]) {
    const result = await sendNotificationEmail(admin, apiKey, n);
    if (result === "failed") {
      failed++;
    } else {
      if (result === "sent") sent++;
      await admin
        .from("notifications")
        .update({ emailed_at: new Date().toISOString() })
        .eq("id", n.id);
    }
    await sleep(600); // stay under Resend's speed limit
  }

  return NextResponse.json({ checked: data?.length ?? 0, sent, failed });
}