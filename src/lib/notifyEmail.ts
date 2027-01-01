import type { SupabaseClient } from "@supabase/supabase-js";
import { MEET_SAFETY_TITLE, meetSafetyLines } from "@/lib/meetSafety";
import { SITE_URL } from "@/lib/site";
import { apartmentWords } from "@/lib/words";

// Shared by the webhook route and the retry route: builds and sends one notification email.

const FROM = "VerifiedRoomie <noreply@verifiedroomie.com>";
const REPLY_TO = "askverifiedroomie@gmail.com";

export type Notification = {
  id: string;
  user_id: string;
  kind: string | null;
  message: string | null;
  link: string | null;
  // Extra text, for example the reason someone gave when declining a request
  detail?: string | null;
};

function esc(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function siteBase() {
  return SITE_URL.replace(/\/+$/, "");
}

function absoluteLink(link: string | null, fallback: string) {
  let target = link && link.trim() ? link.trim() : fallback;
  // Only links that stay on our own site are used in emails; anything else falls back to the safe page.
  if (/^https?:\/\//i.test(target)) {
    if (target.startsWith(`${siteBase()}/`) || target === siteBase()) return target;
    target = fallback;
  }
  if (target.startsWith("//")) target = fallback;
  return `${siteBase()}${target.startsWith("/") ? "" : "/"}${target}`;
}

// Only these kinds of notification are also sent by email. Everything else stays in the app (the bell).
// This keeps us inside the daily email limit and keeps the inbox for things that need a person to act,
// receipts, safety and account matters. To email another kind, add its name here.
const EMAIL_KINDS = new Set([
  "request_received",
  "request_accepted",
  "request_declined",
  "request_cancelled",
  "refund",
  "group_request_declined",
  "group_invite_accepted",
  "group_invite_declined",
  "group_removed",
  "group_closed",
  "group_hidden",
  "group_member_left",
  "group_leader_changed",
  "group_housed",
  "vacant_refund",
  "vacant_rented",
  "vacant_rented_by_group",
  "welcome_gift",
  "welcome",
  "inactive_warning",
  "owner_final_notice",
  "suspended_deletion_warning",
  "group_request_received",
  "group_request_accepted",
  "group_request_reminder",
  "group_invite_received",
  "roommate_request_received",
  "roommate_request_accepted",
  "roommate_request_declined",
  "group_invite_reminder",
  "group_full",
  "group_apartments_open",
  "group_full_reminder",
  "listing_stale",
  "listing_outcome_nudge",
  "group_paused",
  "vacant_contact",
  "vacant_reply_nudge",
  "vacant_approved",
  "vacant_rejected",
  "vacant_stale",
  "vacant_pending",
  "vacant_proof_requested",
  "listing_proof_requested",
  "proof_overdue",
  "listing_removed",
  "points_credited",
  "id_verified",
  "id_rejected",
  "photo_flagged",
  "personal_message",
  "announcement",
  "audit_digest",
  "audit_weekly",
  "system_health",
]);

// Every reminder is emailed as well as shown in the app, because a reminder only works if the person sees it.
function shouldEmail(kind: string) {
  return EMAIL_KINDS.has(kind) || kind.includes("reminder");
}

type Content = {
  // Optional red-bordered safety box shown above the button (used when two people connect)
  warning?: { title: string; lines: string[] };
  subject: string;
  headline: string;
  extra: string;
  buttonText: string;
  url: string;
  // Optional quoted box shown under the headline (for example the reason for a decline)
  quote?: string;
  // Optional short "do this" blocks, used by the welcome email
  steps?: { title: string; items: string[] }[];
};

type Who = { firstName: string; userType: string };

function welcomeContent(n: Notification, who: Who, gift: boolean): Content {
  const hi = who.firstName ? `Hello ${who.firstName},` : "Hello,";
  const intro = gift
    ? "Welcome to VerifiedRoomie! We added 1 free Connect Point to your account for creating your profile. A Connect Point is what you use to send a connection request: owner to seeker, seeker to owner, or seeker to seeker to find a roommate and look for a place together."
    : "Welcome to VerifiedRoomie! Your profile is ready. A Connect Point is what you use to send a connection request: owner to seeker, seeker to owner, or seeker to seeker to find a roommate and look for a place together.";
  const isOwner = who.userType === "owner";
  const seeker = {
    title: "If you are a seeker",
    items: [
      "Open Owners' apartments to see people who have an apartment, and connect with the ones you like.",
      gift
        ? "Open Find roommates to meet other seekers in your state. Use your point on someone who fits what you want, talk, and find a place together to split the rent."
        : "Open Find roommates to meet other seekers in your state. Connect with someone who fits what you want, talk, and find a place together to split the rent.",
      "In Abuja and Lagos you can also start or join a Looking together group and search as a team.",
    ],
  };
  const owner = {
    title: "If you are an owner",
    items: [
      "Post your apartment so seekers can find you.",
      gift
        ? "Then open People seeking and use your point to connect with a seeker who is looking for a roommate."
        : "Then open People seeking and connect with a seeker who is looking for a roommate.",
    ],
  };
  const steps = isOwner ? [owner, seeker] : [seeker, owner];
  return {
    subject: gift ? "Welcome to VerifiedRoomie, your free Connect Point is here" : "Welcome to VerifiedRoomie",
    headline: `${hi}\n\n${intro}`,
    extra:
      "Please do not stop here. Plan your move, your house hunt or your shared living now. You can buy Connect Points inside the app by card or bank transfer whenever you are ready to connect.",
    steps,
    buttonText: isOwner ? "Post my apartment" : "Browse owners' apartments",
    url: absoluteLink(isOwner ? "/listings/new" : "/feed", "/feed"),
  };
}

// Decide the subject, the extra sentence and the button for each kind of notification
function build(n: Notification, who: Who = { firstName: "", userType: "" }, seekerCount = 0): Content {
  const kind = (n.kind ?? "").toLowerCase();
  const message = apartmentWords(n.message?.trim() || "You have a new notification on VerifiedRoomie.");

  if (kind === "request_received") {
    return {
      subject: "You have a new connection request",
      headline: message,
      extra: "Kindly log in and visit your Requests page to answer. You can accept, or decline and, if you want, tell them why. If you accept, pause your profile (seekers) or hide your apartment from the feed (owners) so more people do not send requests while you talk to them. Stay visible only if you want more options.",
      buttonText: "View the request",
      url: absoluteLink(n.link, "/requests"),
    };
  }
  if (kind === "request_accepted") {
    return {
      subject: "Accepted! Please read this safety note before you meet",
      headline: message,
      extra: "Congratulations, you can now contact them. Found your place? You can delete your account any time from your profile.",
      warning: {
        title: MEET_SAFETY_TITLE,
        lines: meetSafetyLines(who.userType === "seeker" ? "seeker_to_owner" : who.userType ? "owner_to_seeker" : "general"),
      },
      buttonText: "Open my connections",
      url: absoluteLink(n.link, "/requests"),
    };
  }
  if (kind === "request_declined") {
    return {
      subject: "Update on your connection request",
      headline: message,
      quote: n.detail?.trim() || undefined,
      extra: "Don't be discouraged. A decline is usually about timing or fit, not about you. There are more people and apartments waiting for you.",
      buttonText: who.userType === "owner" ? "Browse people seeking" : "Browse apartments",
      url: absoluteLink(who.userType === "owner" ? "/people" : "/feed", "/feed"),
    };
  }
  if (kind === "refund") {
    return {
      subject: "Your Connect Point was returned",
      headline: message,
      extra: "",
      buttonText: "Browse apartments",
      url: absoluteLink(n.link, "/feed"),
    };
  }
  if (kind === "group_request_received") {
    return {
      subject: "Someone wants to join your group",
      headline: message,
      extra: "Log in to see who it is and to accept or decline.",
      buttonText: "View my group",
      url: absoluteLink(n.link, "/groups"),
    };
  }
  if (kind === "group_request_accepted") {
    return {
      subject: "You have been accepted into a group",
      headline: message,
      extra: "Open the group page to find how to reach the leader and the WhatsApp chat, and meet the people you will be looking with.",
      buttonText: "Open the group",
      url: absoluteLink(n.link, "/groups"),
    };
  }
  if (kind === "group_chat_reminder") {
    return {
      subject: "Add your group's WhatsApp chat",
      headline: message,
      extra: "In WhatsApp: New group, then Invite to group via link, then Copy link. Paste it in your group details.",
      buttonText: "Open my group",
      url: absoluteLink(n.link, "/groups"),
    };
  }
  if (kind === "group_request_declined") {
    return {
      subject: "Update on your group request",
      headline: message,
      extra: "Don't be discouraged. There are more groups waiting for you.",
      buttonText: "See other groups",
      url: absoluteLink(n.link, "/groups"),
    };
  }
  if (kind === "listing_stale") {
    return {
      subject: "Is your apartment still available?",
      headline: message,
      extra: "Apartments that are not confirmed for 30 days are hidden from the feed. It takes one tap.",
      buttonText: "Confirm my apartment",
      url: absoluteLink(n.link, "/dashboard"),
    };
  }
  if (kind === "listing_outcome_nudge") {
    return {
      subject: "Did you find your roommate?",
      headline: message,
      extra: "If you found someone, tell us and we will hide your apartment. If you are still looking, just ignore this.",
      buttonText: "Tell us",
      url: absoluteLink(n.link, "/dashboard"),
    };
  }
  if (kind === "finish_signup_reminder") {
    return {
      subject: "You are one step away from joining VerifiedRoomie",
      headline: message,
      extra: "Log in with your email and password and we will take you straight to the last step. It takes about a minute.",
      buttonText: "Log in and finish",
      url: absoluteLink(n.link, "/login"),
    };
  }
  if (kind === "personal_message") {
    // First line = subject, the rest = the message (written by our team for one person)
    const nl = message.indexOf("\n");
    const subject = nl > 0 ? message.slice(0, nl).trim() : "A message from VerifiedRoomie";
    const body = nl > 0 ? message.slice(nl + 1).trim() : message;
    return {
      subject,
      headline: body,
      extra: "",
      buttonText: n.link === "/profile" ? "Go to my profile" : "Open VerifiedRoomie",
      url: absoluteLink(n.link, "/dashboard"),
    };
  }
  if (kind === "post_apartment_reminder") {
    return {
      subject: "You have not posted a vacant apartment yet",
      headline: message,
      extra: "It takes a few minutes. Add photos, the rent and the area. Our team checks it and it goes live.",
      buttonText: "Post an apartment",
      url: absoluteLink(n.link, "/agent/new"),
    };
  }
  if (kind === "owner_apartment_reminder") {
    return {
      subject: seekerCount >= 10 ? `${seekerCount} seekers are searching now, post your apartment` : "Seekers are searching now, post your apartment",
      headline: message,
      extra: "All you need: a few photos, your share of the rent and your location on the map.",
      buttonText: "Post my apartment",
      url: absoluteLink(n.link, "/listings/new"),
    };
  }
  if (kind === "owner_final_notice") {
    return {
      subject: "Final notice: your VerifiedRoomie account will be deleted in 4 days",
      headline: message,
      steps: [
        {
          title: "Choose one of these",
          items: [
            "Still have an apartment? Post it with the button below. It takes a few minutes.",
            "No longer an owner? Open your profile and switch to a seeker account.",
            "Not interested in VerifiedRoomie any more? Open your profile and delete your account yourself.",
          ],
        },
      ],
      extra:
        "If you do none of these, your account is deleted automatically after the 4 days. Any points on the account are lost with it, but an account that bought points is never deleted this way.",
      buttonText: "Post my apartment",
      url: absoluteLink(n.link, "/listings/new"),
    };
  }
  if (kind === "suspended_deletion_warning") {
    return {
      subject: "Your VerifiedRoomie account will be deleted in 15 days",
      headline: message,
      extra:
        "If you think the suspension was a mistake, or you have fixed the problem, log in and send an appeal from the page you see. If we do not hear from you, your account and the information in it will be deleted, as described in our Privacy Policy.",
      buttonText: "Appeal my suspension",
      url: absoluteLink(n.link, "/suspended"),
    };
  }
  if (kind === "points_used_reminder") {
    const hi = who.firstName ? `Hello ${who.firstName},` : "Hello,";
    return {
      subject: who.firstName ? `${who.firstName}, your Connect Points are used` : "Your Connect Points are used",
      headline: `${hi}\n\n${message}`,
      extra:
        "Starter is ₦1,500 for 3 points and Standard is ₦3,000 for 7, paid by card or bank transfer. To buy, tap your profile picture, choose Connect Points and tap Buy. Your points never expire. Accepting a request is always free, so you can still answer anyone who contacts you. We will not send you this reminder again.",
      buttonText: "Open VerifiedRoomie",
      url: absoluteLink(n.link, "/feed"),
    };
  }
  if (kind.startsWith("seeker_connect_reminder_")) {
    const step = Number(kind.slice("seeker_connect_reminder_".length)) || 1;
    const hi = who.firstName ? `Hello ${who.firstName},` : "Hello,";
    const name = who.firstName;
    const subjects: Record<number, string> = {
      1: name ? `${name}, rent is lighter when two carry it` : "Rent is lighter when two carry it",
      2: "Who would you want to share with?",
      3: "Too expensive alone? Not when you share",
      4: "Be the one to say hello first",
      5: name ? `Last note from us, ${name}` : "Last note from us",
    };
    return {
      subject: subjects[step] ?? subjects[1],
      headline: `${hi}\n\n${message}`,
      extra:
        "A request costs 1 Connect Point. Starter is ₦1,500 for 3 points (about ₦500 a request) and Standard is ₦3,000 for 7, paid by card or bank transfer inside the app. If they accept, you both see each other's phone number. If they do not answer within 3 days, your point comes back. Find roommates is only for people who are also looking, never for apartment owners.",
      buttonText: "Find a roommate",
      url: absoluteLink(n.link, "/roommates"),
    };
  }
  if (kind === "owner_seeker_digest_reminder") {
    const m = /^(\d+) new seeker/.exec(message);
    const count = m ? Number(m[1]) : 0;
    const hi = who.firstName ? `Hello ${who.firstName},` : "Hello,";
    return {
      subject: count === 1 ? "1 new seeker is looking in your state" : count > 1 ? `${count} new seekers are looking in your state` : "New seekers are looking in your state",
      headline: `${hi}\n\n${message}`,
      extra:
        "Every seeker has a profile photo our team has checked. Sending a request costs you a Connect Point, and the point comes back if they do not answer within 3 days. Accepting a request sent to you is always free. We send this note at most once a week.",
      buttonText: "See new seekers",
      url: absoluteLink(n.link, "/people"),
    };
  }
  if (kind === "connection_followup_reminder") {
    const hi = who.firstName ? `Hello ${who.firstName},` : "Hello,";
    return {
      subject: "Did you get to meet?",
      headline: `${hi}\n\n${message}`,
      extra:
        "If you have not met yet, please keep it safe: meet in a public place first, take a friend along, and never send money before you have seen the place and the person. If it did not work out, you can send another request any time. If you found your place, you can delete your account from your profile.",
      warning: { title: MEET_SAFETY_TITLE, lines: meetSafetyLines("general") },
      buttonText: "Open my requests",
      url: absoluteLink(n.link, "/requests"),
    };
  }
  if (kind === "post_listing_reminder") {
    return {
      subject: "Your VerifiedRoomie apartment is not posted yet",
      headline: message,
      extra:
        (seekerCount >= 10
          ? `${seekerCount} seekers have been active on VerifiedRoomie in the last month, and they can only find you once your apartment is live. `
          : "") + "It takes a few minutes: add photos, set your share of the rent and pin your location.",
      buttonText: "Post my apartment",
      url: absoluteLink(n.link, "/listings/new"),
    };
  }
  if (kind === "confirm_email_reminder") {
    return {
      subject: "Please confirm your email to join VerifiedRoomie",
      headline: message,
      extra: "On the login page, enter your email and password. If the old link has expired, tap Resend verification email to get a new one.",
      buttonText: "Go to log in",
      url: absoluteLink(n.link, "/login"),
    };
  }
  if (kind === "request_reminder") {
    return {
      subject: "A connection request is waiting for your answer",
      headline: message,
      extra: "Requests that are not answered end after 3 days.",
      buttonText: "Answer the request",
      url: absoluteLink(n.link, "/requests"),
    };
  }
  if (kind === "group_request_reminder") {
    return {
      subject: "A group request is waiting for your answer",
      headline: message,
      extra: "Requests that are not answered end after 3 days.",
      buttonText: "Answer the request",
      url: absoluteLink(n.link, "/groups"),
    };
  }
  if (kind === "group_invite_received") {
    return {
      subject: "A group invited you to join them",
      headline: message,
      extra: "Open it to see who is in the group. Accepting is free. If you do not answer, the invitation ends after 3 days.",
      buttonText: "See the invitation",
      url: absoluteLink(n.link, "/groups"),
    };
  }
  if (kind === "roommate_request_received") {
    return {
      subject: "A seeker wants to connect with you",
      headline: message,
      extra: "Open it to see their profile. Accepting is free. You can accept, or decline and, if you want, tell them why. If you accept, you both see each other's phone number. Then pause your profile or switch off \"Show me to other seekers\" so more people do not send requests while you talk to them. Stay visible only if you want more options. If you do not answer, the request ends after 3 days.",
      buttonText: "See the request",
      url: absoluteLink(n.link, "/requests"),
    };
  }
  if (kind === "roommate_request_reminder") {
    return {
      subject: "A seeker is waiting for your answer",
      headline: message,
      extra: "Roommate requests that are not answered end after 3 days.",
      buttonText: "Answer the request",
      url: absoluteLink(n.link, "/requests"),
    };
  }
  if (kind === "roommate_request_accepted" || kind === "roommate_request_declined") {
    return {
      subject: kind === "roommate_request_accepted" ? "Accepted! Please read this safety note before you meet" : "Your roommate request was declined",
      warning: kind === "roommate_request_accepted" ? { title: MEET_SAFETY_TITLE, lines: meetSafetyLines("seeker_to_seeker") } : undefined,
      headline: message,
      quote: kind === "roommate_request_declined" ? n.detail?.trim() || undefined : undefined,
      extra: kind === "roommate_request_accepted" ? "Open it to see their phone number." : "Don't be discouraged. There are other seekers you can connect with.",
      buttonText: kind === "roommate_request_accepted" ? "See their contact" : "Find other seekers",
      url: absoluteLink(n.link, "/roommates"),
    };
  }
  if (kind === "group_invite_reminder") {
    return {
      subject: "A group is waiting for your answer",
      headline: message,
      extra: "Invitations that are not answered end after 3 days.",
      buttonText: "Answer the invitation",
      url: absoluteLink(n.link, "/groups"),
    };
  }
  if (kind === "group_invite_accepted" || kind === "group_invite_declined") {
    return {
      subject: kind === "group_invite_accepted" ? "Your invitation was accepted" : "Your invitation was declined",
      headline: message,
      extra: kind === "group_invite_accepted" ? "Open your group to see your new member." : "There are other people who are open to being invited.",
      buttonText: "Open my group",
      url: absoluteLink(n.link, "/groups"),
    };
  }
  if (kind === "group_full") {
    return {
      subject: "Your group is complete",
      headline: message,
      extra: "Congratulations. Use your WhatsApp group to plan the next steps together.",
      buttonText: "Open the group",
      url: absoluteLink(n.link, "/groups"),
    };
  }
  if (kind === "group_apartments_open") {
    return {
      subject: "Your group is complete: vacant apartments are open",
      headline: message,
      extra: "You can now see vacant apartments posted by verified agents and contact them for 1 Connect Point.",
      buttonText: "See vacant apartments",
      url: absoluteLink(n.link, "/vacant"),
    };
  }
  if (kind === "vacant_contact") {
    return {
      subject: "A group asked about your apartment",
      headline: message,
      extra: "",
      buttonText: "Open my apartments",
      url: absoluteLink(n.link, "/agent"),
    };
  }
  if (kind === "vacant_approved" || kind === "vacant_rejected") {
    return {
      subject: kind === "vacant_approved" ? "Your vacant apartment is live" : "Your vacant apartment was not approved",
      headline: message,
      extra: "",
      buttonText: "Open my apartments",
      url: absoluteLink(n.link, "/agent"),
    };
  }
  if (kind === "vacant_rented") {
    return {
      subject: "Your vacant apartment was marked as rented",
      headline: message,
      extra: "If it is still available, one tap puts it back in front of groups.",
      buttonText: "Open my apartments",
      url: absoluteLink(n.link, "/agent"),
    };
  }
  if (kind === "listing_removed") {
    return {
      subject: "Your apartment was removed",
      headline: message,
      extra: "If you believe this is a mistake, reply to this email or write to our support address.",
      buttonText: "Open my dashboard",
      url: absoluteLink(n.link, "/dashboard"),
    };
  }
  if (kind === "listing_proof_requested") {
    return {
      subject: "Please send proof for your apartment",
      headline: message,
      extra: "This keeps apartments on VerifiedRoomie genuine. It only takes a minute.",
      buttonText: "Open my dashboard",
      url: absoluteLink(n.link, "/dashboard"),
    };
  }
  if (kind === "vacant_proof_requested") {
    return {
      subject: "Please send a note from the landlord",
      headline: message,
      extra: "Many landlords use more than one agent. A short note from the landlord is all we need.",
      buttonText: "Open my apartments",
      url: absoluteLink(n.link, "/agent"),
    };
  }
  if (kind === "points_credited") {
    return {
      subject: "Your Connect Points were added",
      headline: message,
      extra: "Sorry for the wait. You can use them straight away.",
      buttonText: "Open my dashboard",
      url: absoluteLink(n.link, "/dashboard"),
    };
  }
  if (kind === "proof_overdue") {
    return {
      subject: "Proof requests are overdue",
      headline: message,
      extra: "",
      buttonText: "Open proof overdue",
      url: absoluteLink(n.link, "/admin/proof"),
    };
  }
  if (kind === "vacant_stale") {
    return {
      subject: "Is your vacant apartment still available?",
      headline: message,
      extra: "Groups only see apartments that are confirmed. It takes one tap.",
      buttonText: "Confirm now",
      url: absoluteLink(n.link, "/agent"),
    };
  }
  if (kind === "vacant_pending") {
    return {
      subject: "A vacant apartment is waiting for your check",
      headline: message,
      extra: "",
      buttonText: "Check it now",
      url: absoluteLink(n.link, "/admin/vacant"),
    };
  }
  if (kind === "group_housed") {
    return {
      subject: "Congratulations, your group found a place",
      headline: message,
      extra: "From everyone at VerifiedRoomie: we wish you all the best in your new home. Once you are settled, you can delete your account any time from your profile.",
      buttonText: "See my past group",
      url: absoluteLink(n.link, "/groups"),
    };
  }
  if (kind === "group_full_reminder") {
    return {
      subject: "Is your group still looking?",
      headline: message,
      extra: "Marking your group as housed or closing it takes one tap.",
      buttonText: "Open my group",
      url: absoluteLink(n.link, "/groups"),
    };
  }
  if (kind === "audit_digest") {
    return {
      subject: "VerifiedRoomie daily audit",
      headline: message,
      extra: "This is the daily summary of the last 24 hours: people, money, points, role changes and any warning flags.",
      buttonText: "Open the audit",
      url: absoluteLink(n.link, "/admin/audit"),
    };
  }
  if (kind === "audit_weekly") {
    return {
      subject: "VerifiedRoomie weekly audit",
      headline: message,
      extra: "This is your weekly summary of the last 7 days: people joining, active people, money in and warning flags.",
      buttonText: "Open the audit",
      url: absoluteLink(n.link, "/admin/audit"),
    };
  }
  if (kind === "system_health") {
    return {
      subject: "VerifiedRoomie health check",
      headline: message,
      extra: "This is the daily check of the automatic jobs. It only emails when something needs a look, plus a short all-fine note on Mondays.",
      buttonText: "Open system health",
      url: absoluteLink(n.link, "/admin/health"),
    };
  }
  if (kind === "announcement") {
    return {
      subject: "News from VerifiedRoomie",
      headline: message,
      extra: "",
      buttonText: "Open VerifiedRoomie",
      url: absoluteLink(n.link, "/dashboard"),
    };
  }
  if (kind === "group_leader_changed") {
    return {
      subject: "You are now the group leader",
      headline: message,
      extra: "You can now accept people, contact agents and mark the group as housed.",
      buttonText: "Open the group",
      url: absoluteLink(n.link, "/groups"),
    };
  }
  if (kind === "vacant_rented_by_group") {
    return {
      subject: "A group took your apartment",
      headline: message,
      extra: "It is now marked as rented. Thank you for working with VerifiedRoomie groups.",
      buttonText: "Open my apartments",
      url: absoluteLink(n.link, "/agent"),
    };
  }
  if (kind === "vacant_refund") {
    return {
      subject: "A group took its point back",
      headline: message,
      extra: "Replying to groups quickly keeps your apartments trusted.",
      buttonText: "Open my apartments",
      url: absoluteLink(n.link, "/agent"),
    };
  }
  if (kind === "vacant_reply_nudge") {
    return {
      subject: "A group is waiting to hear from you",
      headline: message,
      extra: "After you reply on WhatsApp, tap I replied so the group knows.",
      buttonText: "Open my apartments",
      url: absoluteLink(n.link, "/agent"),
    };
  }
  if (kind === "request_cancelled") {
    return {
      subject: "Your waiting request was cancelled",
      headline: message,
      extra: "You can send new requests any time.",
      buttonText: "Open my requests",
      url: absoluteLink(n.link, "/requests"),
    };
  }
  if (kind === "group_housed") {
    return {
      subject: "Your group found a place",
      headline: message,
      extra: "",
      buttonText: "Open my group",
      url: absoluteLink(n.link, "/groups"),
    };
  }
  if (kind === "inactive_warning") {
    return {
      subject: "Your VerifiedRoomie account will be deleted in 30 days",
      headline: message,
      extra:
        "Logging in once is enough to keep it. If you already found your place, you do not need to do anything, and your information will be removed.",
      buttonText: "Log in to keep my account",
      url: absoluteLink("/login", "/login"),
    };
  }
  if (kind === "welcome_gift") return welcomeContent(n, who, true);
  if (kind === "welcome") return welcomeContent(n, who, false);
  if (kind === "group_member_left") {
    return {
      subject: "Someone left your group",
      headline: message,
      extra: "Your group has a free place again and is open for new people.",
      buttonText: "Open the group",
      url: absoluteLink(n.link, "/groups"),
    };
  }
  if (kind === "group_removed" || kind === "group_closed") {
    return {
      subject: kind === "group_removed" ? "You were removed from a group" : "A group was closed",
      headline: message,
      extra: "You can look for another group any time.",
      buttonText: "See groups",
      url: absoluteLink(n.link, "/groups"),
    };
  }
  if (kind === "group_paused" || kind === "group_hidden") {
    return {
      subject: kind === "group_paused" ? "Your group was paused" : "Your group was hidden",
      headline: message,
      extra: kind === "group_paused" ? "Open it again whenever you are ready." : "",
      buttonText: "Open my group",
      url: absoluteLink(n.link, "/groups"),
    };
  }
  if (kind === "id_verified") {
    return {
      subject: "Your ID has been verified",
      headline: message,
      extra: "",
      buttonText: "Open VerifiedRoomie",
      url: absoluteLink(n.link, "/dashboard"),
    };
  }
  if (kind === "id_rejected") {
    return {
      subject: "Your ID was not approved",
      headline: message,
      extra: "Please upload a clear photo of your ID again.",
      buttonText: "Upload my ID again",
      url: absoluteLink(n.link, "/verify"),
    };
  }
  if (kind === "photo_flagged") {
    return {
      subject: "Please change your profile photo",
      headline: message,
      extra: "",
      buttonText: "Change my photo",
      url: absoluteLink(n.link, "/profile"),
    };
  }
  return {
    subject: "New notification on VerifiedRoomie",
    headline: message,
    extra: "",
    buttonText: "Open VerifiedRoomie",
    url: absoluteLink(n.link, "/notifications"),
  };
}

function html(b: Content) {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
    <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;padding:28px;">
      <p style="margin:0 0 16px;font-size:20px;font-weight:700;color:#1f6bf0;">VerifiedRoomie</p>
      <p style="margin:0 0 12px;font-size:16px;line-height:1.5;white-space:pre-line;">${esc(b.headline)}</p>
      ${b.quote ? `<div style="margin:0 0 16px;padding:12px 14px;background:#f8fafc;border-left:4px solid #1f6bf0;border-radius:8px;"><p style="margin:0 0 4px;font-size:12px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:#64748b;">Their reason</p><p style="margin:0;font-size:15px;line-height:1.5;color:#0f172a;white-space:pre-line;">${esc(b.quote)}</p></div>` : ""}
      ${(b.steps ?? [])
        .map(
          (st) =>
            `<p style="margin:0 0 4px;font-size:15px;font-weight:700;">${esc(st.title)}</p><ul style="margin:0 0 16px;padding-left:20px;font-size:15px;line-height:1.5;color:#334155;">${st.items.map((i) => `<li style="margin-bottom:4px;">${esc(i)}</li>`).join("")}</ul>`
        )
        .join("")}
      ${b.extra ? `<p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#334155;">${esc(b.extra)}</p>` : ""}
      ${b.warning ? `<div style="margin:0 0 24px;padding:16px;background:#fff7ed;border:2px solid #dc2626;border-radius:12px;"><p style="margin:0 0 10px;font-size:15px;font-weight:800;color:#b91c1c;">&#9888;&#65039; ${esc(b.warning.title)}</p>${b.warning.lines.map((l, i) => `<p style="margin:0 0 8px;font-size:14px;line-height:1.5;color:#7f1d1d;${i === 0 ? "font-weight:700;" : ""}">${esc(l)}</p>`).join("")}</div>` : ""}
      <p style="margin:0 0 24px;">
        <a href="${esc(b.url)}" style="display:inline-block;background:#1f6bf0;color:#ffffff;padding:12px 24px;border-radius:12px;text-decoration:none;font-weight:600;">${esc(b.buttonText)}</a>
      </p>
      <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;">
        You are getting this because of activity on your VerifiedRoomie account. Need help? Write to ${REPLY_TO}
      </p>
    </div>
  </body>
</html>`;
}

export type Sent = "sent" | "skipped" | "failed";

export async function sendNotificationEmail(
  admin: SupabaseClient,
  apiKey: string,
  n: Notification
): Promise<Sent> {
  // Kinds that are in-app only are skipped here (the notification is still stamped as handled by the caller)
  if (!shouldEmail((n.kind ?? "").toLowerCase())) return "skipped";

  // The owner can stop a kind of email from the database (table email_switches). The bell in the app still works.
  // These are never skipped: they warn people before something happens to their account, or confirm a payment.
  const kindNow = (n.kind ?? "").toLowerCase();
  if (!["inactive_warning", "owner_final_notice", "points_credited", "suspended_deletion_warning"].includes(kindNow)) {
    const { data: stopped } = await admin.from("email_switches").select("kind");
    if ((stopped ?? []).some((r: { kind: string }) => kindNow === r.kind || kindNow.startsWith(r.kind + "_"))) {
      return "skipped";
    }
  }

  // A suspended account, or one an admin stopped emails for, gets no ordinary emails.
  // The exception is the warning that the account will be deleted (and the always-send kinds above).
  // (The suspension email itself and replies to appeals are sent from other places and are not affected.)
  if (kindNow !== "suspended_deletion_warning") {
    const { data: susp } = await admin.from("profiles").select("is_suspended, emails_stopped").eq("id", n.user_id).maybeSingle();
    if (susp?.is_suspended) return "skipped";
    if (susp?.emails_stopped && !["inactive_warning", "owner_final_notice", "points_credited"].includes(kindNow)) return "skipped";
  }

  // Find the person's email address
  const { data: found, error: userError } = await admin.auth.admin.getUserById(n.user_id);
  const to = found?.user?.email;
  if (userError || !to) return "skipped";

  let who: Who = { firstName: "", userType: "" };
  const kindLower = (n.kind ?? "").toLowerCase();
  if (kindLower === "welcome" || kindLower === "welcome_gift" || kindLower.startsWith("seeker_connect_reminder_") || kindLower === "owner_seeker_digest_reminder" || kindLower === "connection_followup_reminder" || kindLower === "points_used_reminder" || kindLower === "request_declined" || kindLower === "request_accepted") {
    const { data: prof } = await admin.from("profiles").select("full_name, user_type").eq("id", n.user_id).maybeSingle();
    const first = (prof?.full_name ?? "").trim().split(/\s+/)[0] ?? "";
    who = { firstName: first.slice(0, 40), userType: prof?.user_type ?? "" };
  }
  // Owner reminders quote the real number of seekers who were active in the last month
  let seekerCount = 0;
  if (kindLower === "post_listing_reminder" || kindLower === "owner_apartment_reminder") {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const { count } = await admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("user_type", "seeker")
      .eq("is_suspended", false)
      .eq("is_paused", false)
      .eq("is_admin", false)
      .neq("photo_status", "flagged")
      .gte("last_active_at", since);
    seekerCount = count ?? 0;
  }
  const content = build(n, who, seekerCount);
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        // If this runs twice for the same notification, it is not emailed twice
        "Idempotency-Key": `notification-${n.id}`,
      },
      body: JSON.stringify({
        from: FROM,
        to: [to],
        reply_to: REPLY_TO,
        subject: content.subject,
        html: html(content),
      }),
    });
    if (!res.ok) {
      console.error("Resend error", res.status, await res.text());
      // A permanent refusal (for example a bad address) will never work, so it is skipped and not retried forever.
      // Busy (429) and server errors (5xx) are temporary, so they are tried again.
      if (res.status >= 400 && res.status < 500 && res.status !== 429 && res.status !== 408) return "skipped";
      return "failed";
    }
    return "sent";
  } catch (e) {
    console.error("Resend request failed", e);
    return "failed";
  }
}