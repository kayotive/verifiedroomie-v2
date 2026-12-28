"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { apartmentWords } from "@/lib/words";

export type NotificationItem = {
  id: string;
  kind: string;
  message: string;
  /** Extra text such as the reason for a decline. */
  detail?: string | null;
  link: string | null;
  read: boolean;
  when: string;
};

const icons: Record<string, string> = {
  refund: "🪙",
  request_received: "📩",
  request_accepted: "🎉",
  request_declined: "🚫",

  id_verified: "✅",
  id_rejected: "⚠️",
  photo_flagged: "📷",
  group_request_received: "👥",
  group_request_accepted: "🎉",
  group_request_declined: "🚫",
  group_request_reminder: "⏰",
  group_invite_received: "💌",
  roommate_request_received: "🤝",
  roommate_request_accepted: "🎉",
  roommate_request_declined: "🚫",
  roommate_request_reminder: "⏰",
  seeker_connect_reminder_1: "🤝",
  seeker_connect_reminder_2: "🏡",
  seeker_connect_reminder_3: "👋",
  seeker_connect_reminder_4: "🤝",
  points_used_reminder: "🪙",
  group_invite_accepted: "🎉",
  group_invite_declined: "🚫",
  group_invite_reminder: "⏰",
  group_full: "🏡",
  group_housed: "🎉",
  group_apartments_open: "🔑",
  vacant_contact: "📞",
  vacant_approved: "✅",
  vacant_rejected: "⚠️",
  vacant_pending: "🕵️",
  vacant_stale: "⏰",
  points_credited: "💳",
  proof_overdue: "⏰",
  vacant_proof_requested: "📸",
  vacant_rented: "🔴",
  listing_removed: "⚠️",
  listing_proof_requested: "📸",
  group_full_reminder: "⏰",
  group_member_left: "👋",
  group_removed: "⚠️",
  group_closed: "🔒",
  group_paused: "⏸️",
  group_hidden: "⚠️",
  group_leader_changed: "👑",
  announcement: "📢",
  system_health: "🩺",
  vacant_rented_by_group: "🏠",
  vacant_refund: "↩️",
  vacant_reply_nudge: "⏰",
};

export default function NotificationList({ items }: { items: NotificationItem[] }) {
  const router = useRouter();

  // Remember which ones were new when the page opened, so they stay highlighted
  const [newIds] = useState(() => new Set(items.filter((i) => !i.read).map((i) => i.id)));

  // Mark them as read once they have been seen, then refresh the header count
  useEffect(() => {
    if (newIds.size === 0) return;
    createClient()
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .in("id", Array.from(newIds))
      .then(({ error }) => {
        if (!error) router.refresh();
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <ul className="mt-6 flex flex-col gap-3">
      {items.map((n) => {
        const isNew = newIds.has(n.id);
        const body = (
          <div
            className={`flex items-start gap-3 rounded-2xl border p-4 ${
              isNew ? "border-brand-200 bg-brand-50" : "border-slate-200 bg-white"
            }`}
          >
            <span className="text-xl" aria-hidden="true">
              {icons[n.kind] ?? "🔔"}
            </span>
            <div className="min-w-0 flex-1">
              <p className="whitespace-pre-line text-sm text-slate-800">{apartmentWords(n.message)}</p>
              {n.detail && (
                <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">
                  <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Their reason</span>
                  {n.detail}
                </p>
              )}
              <p className="mt-1 text-xs text-slate-500">{n.when}</p>
            </div>
            {isNew && (
              <span
                className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-brand-600"
                aria-label="New"
              />
            )}
          </div>
        );
        return (
          <li key={n.id}>
            {n.link ? (
              <Link href={n.link} className="block transition hover:opacity-90">
                {body}
              </Link>
            ) : (
              body
            )}
          </li>
        );
      })}
    </ul>
  );
}