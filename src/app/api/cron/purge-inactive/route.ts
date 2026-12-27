import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { safeEqual } from "@/lib/safeEqual";
import { SITE_URL } from "@/lib/site";

// Deletes (1) accounts warned 30 days ago that never came back (20261224170000_inactive_accounts.sql) and
// (2) owners who never posted an apartment, 4+ days after their final notice (20261225100000_owner_apartment_sequence.sql) and
// (3) accounts suspended for 90+ days that never appealed, 15+ days after the warning (20261227120000_suspended_accounts_cleanup.sql).
// A scheduled job in Supabase calls this once a day. It removes the person's files first, then runs the same
// database routine as "Delete account" on the profile page. At most 10 accounts per run.
//   * POST ?dry=1 only lists who WOULD be deleted. Nothing is touched.
//   * Set INACTIVE_DELETE_DISABLED=true in Vercel to switch the deleting off completely.

const FROM = "VerifiedRoomie <noreply@verifiedroomie.com>";
const SUPPORT = "askverifiedroomie@gmail.com";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export async function POST(request: NextRequest) {
  const secret = process.env.EMAIL_WEBHOOK_SECRET;
  if (!secret || !safeEqual(request.headers.get("x-webhook-secret"), secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return NextResponse.json({ error: "Server is not set up" }, { status: 500 });
  if (process.env.INACTIVE_DELETE_DISABLED === "true") return NextResponse.json({ disabled: true });

  const dry = request.nextUrl.searchParams.get("dry") === "1";
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  const jobs = [
    { reason: "inactive" as const, list: "inactive_account_candidates", del: "system_delete_inactive_account" },
    { reason: "owner" as const, list: "owner_apartment_candidates", del: "system_delete_owner_no_apartment" },
    { reason: "suspended" as const, list: "suspended_account_candidates", del: "system_delete_suspended_account" },
  ];

  const found: { reason: "inactive" | "owner" | "suspended"; del: string; ids: string[] }[] = [];
  for (const job of jobs) {
    const { data: ids, error: listError } = await admin.rpc(job.list, { p_stage: "delete", p_limit: 10 });
    if (listError) {
      console.error("purge-inactive: lookup failed", job.list, listError.message);
      continue;
    }
    found.push({ reason: job.reason, del: job.del, ids: (ids ?? []) as string[] });
  }
  if (dry) {
    return NextResponse.json({
      dry: true,
      would_delete_inactive: found.find((f) => f.reason === "inactive")?.ids.length ?? 0,
      would_delete_owner_no_apartment: found.find((f) => f.reason === "owner")?.ids.length ?? 0,
      would_delete_suspended: found.find((f) => f.reason === "suspended")?.ids.length ?? 0,
    });
  }

  let deleted = 0;
  let deletedOwner = 0;
  let deletedSuspended = 0;
  let failed = 0;
  for (const group of found) for (const id of group.ids) {
    try {
      const { data: userRow } = await admin.auth.admin.getUserById(id);
      const email = userRow?.user?.email ?? "";
      const { data: profile } = await admin.from("profiles").select("full_name").eq("id", id).maybeSingle();
      const firstName = (profile?.full_name ?? "").trim().split(/\s+/)[0] ?? "";

      // 1. Files (same places the profile page cleans)
      const { data: myListings } = await admin.from("listings").select("id").eq("owner_id", id);
      const listingIds = (myListings ?? []).map((l) => l.id);
      let mediaPaths: string[] = [];
      if (listingIds.length > 0) {
        const { data: media } = await admin.from("listing_media").select("path").in("listing_id", listingIds);
        mediaPaths = (media ?? []).map((m) => m.path);
      }
      const { data: docs } = await admin.from("id_verifications").select("document_path").eq("user_id", id);
      const docPaths = (docs ?? []).map((d) => d.document_path);
      const { data: top } = await admin.storage.from("listing-media").list(id, { limit: 100 });
      for (const entry of top ?? []) {
        if (entry.id) {
          mediaPaths.push(`${id}/${entry.name}`);
        } else {
          const { data: inner } = await admin.storage.from("listing-media").list(`${id}/${entry.name}`, { limit: 100 });
          for (const f of inner ?? []) if (f.id) mediaPaths.push(`${id}/${entry.name}/${f.name}`);
        }
      }
      mediaPaths = Array.from(new Set(mediaPaths));
      if (mediaPaths.length > 0) {
        const { error } = await admin.storage.from("listing-media").remove(mediaPaths);
        if (error) throw new Error(`apartment files: ${error.message}`);
      }
      if (docPaths.length > 0) {
        const { error } = await admin.storage.from("id-documents").remove(docPaths);
        if (error) throw new Error(`id files: ${error.message}`);
      }
      await admin.storage.from("avatars").remove([`${id}/avatar`]);

      // 2. The account (re-checks that the person is still due, then runs the normal delete routine)
      const { data: ok, error: delError } = await admin.rpc(group.del, { p_user: id });
      if (delError) throw new Error(delError.message);
      if (!ok) continue; // came back in the meantime
      if (group.reason === "owner") deletedOwner++;
      else if (group.reason === "suspended") deletedSuspended++;
      else deleted++;

      // 3. Tell them (a problem here never undoes the deletion)
      const apiKey = process.env.RESEND_API_KEY;
      if (email && apiKey) {
        const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;font-size:15px;line-height:1.6;color:#0f172a">
<h2 style="margin:0 0 12px">Your account was deleted</h2>
<p>${firstName ? `Hi ${esc(firstName)},` : "Hi,"}</p>
${group.reason === "suspended" ? "<p>Your account had been suspended for more than 90 days, we warned you 15 days ago, and we did not receive an appeal, so we have deleted your account and the information in it, as described in our Privacy Policy.</p><p>If you would like to use VerifiedRoomie again, you can register a new account and follow our Community Guidelines.</p>" : group.reason === "owner" ? "<p>You registered as an owner but did not post an apartment, and we warned you 4 days ago, so we have deleted your account and the information in it, as described in our Privacy Policy.</p><p>If you do have an apartment to share, you are welcome to register again and post it.</p>" : "<p>You had not logged in to VerifiedRoomie for over a year and we warned you 30 days ago, so we have deleted your account and the information in it, as described in our Privacy Policy.</p>"}
${group.reason === "owner" || group.reason === "suspended" ? "" : "<p>You are always welcome to register again.</p>"}
<p><a href="${esc(SITE_URL)}/register" style="display:inline-block;background:#1f6bf0;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px">Create a new account</a></p>
<p style="font-size:13px;color:#64748b">Questions? Write to ${SUPPORT}</p></div>`;
        try {
          await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `account-deleted-${id}` },
            body: JSON.stringify({ from: FROM, to: [email], reply_to: SUPPORT, subject: "Your VerifiedRoomie account was deleted", html }),
          });
        } catch (e) {
          console.error("purge-inactive: email failed", e);
        }
      }
    } catch (e) {
      failed++;
      console.error("purge-inactive: could not delete", id, e instanceof Error ? e.message : e);
    }
    await sleep(600);
  }

  if (deleted + deletedOwner + deletedSuspended > 0) {
    await admin
      .from("purge_log")
      .insert({ unconfirmed_deleted: 0, unfinished_deleted: 0, inactive_deleted: deleted, owner_deleted: deletedOwner, suspended_deleted: deletedSuspended });
  }
  return NextResponse.json({ deleted_inactive: deleted, deleted_owner_no_apartment: deletedOwner, deleted_suspended: deletedSuspended, failed });
}
