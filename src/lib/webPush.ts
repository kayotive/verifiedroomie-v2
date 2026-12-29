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
};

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
export async function sendPushForNotification(admin: SupabaseClient, n: Notification): Promise<void> {
  try {
    const kind = (n.kind ?? "").toLowerCase();
    const isPersonal = kind === "personal_message";
    if (!isPersonal && !PUSH_TITLES[kind]) return;
    if (!configure()) return;

    const { data: subs } = await admin
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("user_id", n.user_id)
      .limit(5);
    if (!subs || subs.length === 0) return;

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
          }
        }
      })
    );
  } catch (e) {
    console.error("push failed", e instanceof Error ? e.message : e);
  }
}
