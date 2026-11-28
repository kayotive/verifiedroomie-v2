import { NextResponse } from "next/server";
import { createClient as createAdmin } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { SITE_URL } from "@/lib/site";

const TO = "askverifiedroomie@gmail.com";
const FROM = "VerifiedRoomie <noreply@verifiedroomie.com>";

function esc(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

type Kind = "suspended" | "reinstated" | "appeal_rejected";

// Called by the admin screens. Emails the person about a decision on their account.
export async function POST(request: Request) {
  let userId = "";
  let kind: Kind = "reinstated";
  try {
    const body = await request.json();
    userId = typeof body.userId === "string" ? body.userId : "";
    if (["suspended", "reinstated", "appeal_rejected"].includes(body.type)) kind = body.type;
    else return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!/^[0-9a-f-]{36}$/i.test(userId)) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  // Only a logged-in admin may use this
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please log in." }, { status: 401 });
  const { data: me } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .single();
  if (!me?.is_admin) return NextResponse.json({ error: "Not allowed." }, { status: 403 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const apiKey = process.env.RESEND_API_KEY;
  if (!url || !serviceKey || !apiKey) {
    console.error("reinstated: missing environment variables");
    return NextResponse.json({ error: "Email is not set up." }, { status: 500 });
  }
  const admin = createAdmin(url, serviceKey, { auth: { persistSession: false } });

  // Only email when the account is really in the matching state now
  const { data: profile } = await admin
    .from("profiles")
    .select("full_name, is_suspended")
    .eq("id", userId)
    .maybeSingle();
  const shouldBeSuspended = kind !== "reinstated";
  if (!profile || Boolean(profile.is_suspended) !== shouldBeSuspended) {
    return NextResponse.json({ ok: true, skipped: true });
  }

  const { data: authUser } = await admin.auth.admin.getUserById(userId);
  const email = authUser?.user?.email;
  if (!email) return NextResponse.json({ ok: true, skipped: true });

  const who = esc((profile.full_name || "there").split(" ")[0]);
  const wrap = (title: string, body: string) => `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;font-size:15px;line-height:1.5;color:#0f172a">
<h2 style="margin:0 0 12px">${title}</h2>
<p>Hi ${who},</p>
${body}
</div>`;
  const loginBtn = `<p><a href="${esc(SITE_URL)}/login" style="display:inline-block;background:#1f6bf0;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px">Log in</a></p>`;

  let subject = "";
  let html = "";
  if (kind === "reinstated") {
    subject = "Your VerifiedRoomie account has been reinstated";
    html = wrap(
      "Your account has been reinstated",
      `<p>Good news. After careful review, we have <strong>reinstated your VerifiedRoomie account</strong>. You can log in and use the app again.</p>${loginBtn}<p>Please keep following our community rules so everyone stays safe. If you have any questions, just reply to this email.</p>`
    );
  } else if (kind === "suspended") {
    subject = "Your VerifiedRoomie account has been suspended";
    html = wrap(
      "Your account has been suspended",
      `<p>Your VerifiedRoomie account has been <strong>suspended</strong> following a report that we reviewed.</p><p>Log in to see the reason. You will also find a form there to <strong>appeal</strong> the decision. Our team will read every appeal and email you the outcome.</p>${loginBtn}`
    );
  } else {
    subject = "Update on your VerifiedRoomie appeal";
    html = wrap(
      "Your appeal has been reviewed",
      `<p>Thank you for your patience. Our team has carefully reviewed your appeal, and we are sorry to say that <strong>your account will stay suspended</strong>.</p><p>If you have new information you believe we did not see, you are welcome to reply to this email and we will look at it.</p>`
    );
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM,
        to: [email],
        reply_to: TO,
        subject,
        html,
      }),
    });
    if (!res.ok) {
      console.error("reinstated: Resend error", res.status, await res.text());
      return NextResponse.json({ error: "Could not send the email." }, { status: 502 });
    }
  } catch (e) {
    console.error("reinstated: email failed", e);
    return NextResponse.json({ error: "Could not send the email." }, { status: 502 });
  }

  return NextResponse.json({ ok: true });
}