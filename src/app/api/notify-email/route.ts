import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/safeEqual";
import { createClient } from "@supabase/supabase-js";
import { sendNotificationEmail, type Notification } from "@/lib/notifyEmail";
import { sendPushForNotification } from "@/lib/webPush";

// Called by a Supabase Database Webhook every time a row is added to `notifications`
// (the same rows the bell shows). It sends the person an email with a link.
// If this call is lost, /api/notify-email/retry sends the email a little later.

export async function POST(request: NextRequest) {
  // Only Supabase (which knows the secret) may call this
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

  let body: { type?: string; record?: Notification };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  if (body.type !== "INSERT" || !body.record?.user_id) {
    return NextResponse.json({ skipped: true });
  }
  const n = body.record;
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  // Phone alert first (never throws, never blocks the email)
  await sendPushForNotification(admin, n);

  // Announcements sent in-app only are stamped as handled when they are created
  if ((n as { emailed_at?: string | null }).emailed_at) return NextResponse.json({ skipped: true });

  const result = await sendNotificationEmail(admin, apiKey, n);
  if (result === "failed") {
    // not stamped, so the retry picks it up
    return NextResponse.json({ error: "Email failed" }, { status: 502 });
  }

  // Stamp it so the retry never sends it again
  await admin
    .from("notifications")
    .update({ emailed_at: new Date().toISOString() })
    .eq("id", n.id);

  return NextResponse.json(result === "sent" ? { sent: true } : { skipped: true });
}