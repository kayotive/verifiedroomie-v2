import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { SITE_URL } from "@/lib/site";

const SUPPORT = "askverifiedroomie@gmail.com";
const FROM = "VerifiedRoomie <noreply@verifiedroomie.com>";

function esc(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Deletes the logged-in person's own account, then emails them a confirmation.
// The email only ever goes to the address of the person who is logged in.
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please log in." }, { status: 401 });

  // Remember who they are BEFORE the account is erased
  const email = user.email ?? "";
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", user.id)
    .maybeSingle();
  const fullName = (profile?.full_name ?? "").trim().replace(/\s+/g, " ");

  // The database function refuses admin accounts and erases everything else
  const { error } = await supabase.rpc("delete_my_account");
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  // The account is gone. Send the confirmation. A problem here must not undo the deletion.
  const apiKey = process.env.RESEND_API_KEY;
  if (email && apiKey) {
    try {
      const when = new Date().toLocaleDateString("en-GB", {
        timeZone: "Africa/Lagos",
        day: "numeric",
        month: "long",
        year: "numeric",
      });
      const firstName = fullName.split(" ")[0];
      const greeting = firstName ? `Hi ${esc(firstName)},` : "Hi,";
      const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;font-size:15px;line-height:1.6;color:#0f172a">
<h2 style="margin:0 0 12px">Your account has been deleted</h2>
<p>${greeting}</p>
<p>This is to inform you that you have deleted your VerifiedRoomie account. Every piece of information and record concerning your profile and listings has been deleted from our system, effective immediately (${esc(when)}).</p>
<p><strong>What has been removed</strong></p>
<ul style="padding-left:20px;margin:0 0 12px">
<li>Your profile and contact details</li>
<li>Your listing, photos and videos, if you had any</li>
<li>Any ID document you uploaded</li>
<li>Your connection requests, saved listings and notifications</li>
<li>Any unused Connect Points</li>
</ul>
<p>A few copies, such as email delivery logs kept by our email provider and system backups, are cleared automatically after a short time.</p>
<p><strong>If you did not ask for this</strong>, please contact us straight away at <a href="mailto:${SUPPORT}" style="color:#1f6bf0">${SUPPORT}</a> so we can look into it.</p>
<p>Should you wish to use our platform again, you are welcome to register again.</p>
<p><a href="${esc(SITE_URL)}/register" style="display:inline-block;background:#1f6bf0;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px">Create a new account</a></p>
<p style="margin-top:20px">Thanks,<br>The VerifiedRoomie Team</p>
</div>`;

      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `account-deleted-${user.id}`,
        },
        body: JSON.stringify({
          from: FROM,
          to: [email],
          reply_to: SUPPORT,
          subject: "Your VerifiedRoomie account has been deleted",
          html,
        }),
      });
      if (!res.ok) console.error("account delete: Resend error", res.status, await res.text());
    } catch (e) {
      console.error("account delete: email failed", e);
    }
  }

  return NextResponse.json({ ok: true });
}