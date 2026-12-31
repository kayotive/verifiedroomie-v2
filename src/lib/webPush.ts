import * as webpushModule from "web-push";

// web-push is an older CommonJS package; depending on the bundler the tool sits on `.default` or on the module itself.
const webpush = ((webpushModule as unknown as { default?: typeof webpushModule }).default ?? webpushModule) as typeof webpushModule;
import type { SupabaseClient } from "@supabase/supabase-js";

// Only things a person should act on quickly become a phone alert. Everything still shows in the bell,
// and the important ones are also emailed (see notifyEmail.ts).
const PUSH_TITLES: Record<string, string> = {
  request_received: "New connection request",
  request_accepted: "Your request was accepted 🎉",
  group_request_received: "Someone wants to join your group",
  group_request_accepted: "You are in the group 🎉",
  group_invite_received: "You have a group invitation",
  roommate_request_received: "A seeker wants to connect",
  roommate_request_accepted: "Your roommate request was accepted 🎉",
  vacant_contact: "Someone asked about your apartment",
  id_verified: "Your ID is verified ✅",
  id_rejected: "Your ID was not approved",
  photo_flagged: "Please change your profile photo",
  points_credited: "Connect Points added",
  listing_proof_requested: "We need proof for your apartment",
  admin_new_member: "New member to review",
  admin_new_apartment: "New apartment to review",
  admin_new_vacant: "Vacant apartment to approve",
  admin_id_review: "ID waiting to be checked",
  admin_payment_review: "Payment needs a look",
  admin_payment_paid: "Payment received",
};

/** The kinds that become a phone alert (the retry job uses this list to find alerts that were lost). */
export const PUSH_KINDS = [...Object.keys(PUSH_TITLES), "personal_message"];

type Notification = { id?: string; user_id: string; kind: string | null; message: string | null; link: string | null };

let configured = false;
function configure(): boolean {
  if (configured) return true;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  webpush.setVapidDetails("https://verifiedroomie.com", pub, priv);
  configured = true;
  return true;
}

function safeLink(link: string | null) {
  return link && link.startsWith("/") && !link.startsWith("//") ? link : "/notifications";
}

/** Sends a phone alert for one new notification. Never throws: a failed alert must not break anything else. */
export async function sendPushForNotification(admin: SupabaseClient, n: Notification): Promise<boolean> {
  // Becomes true if the phone's alert service had a temporary problem, so the alert should be tried again later
  let transient = false;
  try {
    const kind = (n.kind ?? "").toLowerCase();
    const isPersonal = kind === "personal_message";
    if (!isPersonal && !PUSH_TITLES[kind]) return true;
    if (!configure()) return true;

    const { data: subs } = await admin
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("user_id", n.user_id)
      .limit(5);
    if (!subs || subs.length === 0) return true;

    let title = PUSH_TITLES[kind] ?? "VerifiedRoomie";
    let body = (n.message ?? "").trim();
    if (isPersonal) {
      const nl = body.indexOf("\n");
      if (nl > 0) {
        title = body.slice(0, nl).trim();
        body = body.slice(nl + 1).trim();
      }
    }
    const payload = JSON.stringify({
      title,
      body: body.length > 160 ? `${body.slice(0, 157)}...` : body,
      url: safeLink(n.link),
      tag: kind,
    });

    await Promise.allSettled(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            payload,
            { TTL: 60 * 60 * 24 }
          );
        } catch (err) {
          const code = (err as { statusCode?: number }).statusCode;
          // The phone says this address no longer exists: forget it
          if (code === 404 || code === 410) {
            await admin.from("push_subscriptions").delete().eq("id", s.id);
          } else {
            transient = true;
          }
        }
      })
    );
  } catch (e) {
    console.error("push failed", e instanceof Error ? e.message : e);
    transient = true;
  }
  return !transient;
}

/**
 * Sends the phone alert and marks the notification as handled (pushed_at), so the retry job leaves it alone.
 * If the phone's alert service had a temporary problem, it is not marked and the retry job tries again.
 */
export async function pushAndStamp(admin: SupabaseClient, n: Notification): Promise<void> {
  const kind = (n.kind ?? "").toLowerCase();
  if (!PUSH_KINDS.includes(kind)) return;
  const ok = await sendPushForNotification(admin, n);
  if (ok && n.id) {
    await admin.from("notifications").update({ pushed_at: new Date().toISOString() }).eq("id", n.id);
  }
}


/**
 * Sends a test alert to every phone saved for this person and reports, per phone, what Google answered.
 * 201 means the alert service accepted it (it should appear on the phone within moments).
 * 404 or 410 means that phone address is dead, so it is forgotten and the person must turn alerts on again.
 */
export async function sendTestPush(
  admin: SupabaseClient,
  userId: string
): Promise<{ devices: number; results: { status: number | string; removed: boolean }[]; configured: boolean }> {
  if (!configure()) return { devices: 0, results: [], configured: false };
  const { data: subs } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", userId)
    .limit(5);
  const list = subs ?? [];
  const payload = JSON.stringify({
    title: "Test alert",
    body: "If you can read this, phone alerts work on this phone.",
    url: "/notifications",
    tag: "test_alert",
  });
  const results = await Promise.all(
    list.map(async (sub) => {
      try {
        const res = await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
          { TTL: 60 * 5 }
        );
        return { status: res.statusCode as number | string, removed: false };
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) {
          await admin.from("push_subscriptions").delete().eq("id", sub.id);
          return { status: code, removed: true };
        }
        return { status: code ?? "error", removed: false };
      }
    })
  );
  return { devices: list.length, results, configured: true };
}
