export type HistoryRow = {
  at: string;
  kind: string;
  grp: string;
  person_id: string | null;
  person_name: string | null;
  admin_name: string | null;
  place: string | null;
  reason: string | null;
};

export const HISTORY_LABELS: Record<string, { icon: string; text: string }> = {
  listing_removed: { icon: "🗑️", text: "Removed a roommate apartment" },
  listing_proof_requested: { icon: "📸", text: "Asked an owner for proof" },
  vacant_proof_requested: { icon: "📸", text: "Asked an agent for proof of permission" },
  vacant_rejected: { icon: "⚠️", text: "Rejected an apartment" },
  vacant_rented: { icon: "🔴", text: "Marked an apartment rented" },
  report_resolved: { icon: "🚩", text: "Resolved a report" },
  report_dismissed: { icon: "🚩", text: "Dismissed a report" },
  id_approved: { icon: "🪪", text: "Approved an ID" },
  id_rejected: { icon: "⚠️", text: "Rejected an ID" },
  photo_approved: { icon: "🖼️", text: "Approved a profile photo" },
  photo_flagged: { icon: "🚫", text: "Flagged a profile photo" },
  photo_reupload_requested: { icon: "🔁", text: "Asked for a new profile photo (could not display it)" },
  suspended: { icon: "⛔", text: "Suspended an account" },
  reinstated: { icon: "✅", text: "Reinstated an account" },
  appeal_closed: { icon: "📬", text: "Closed an appeal" },
  appeal_rejected: { icon: "📬", text: "Rejected an appeal" },
  broadcast_sent: { icon: "📢", text: "Sent an announcement" },
  points_credited: { icon: "💳", text: "Added points by hand" },
  refund_recorded: { icon: "↩️", text: "Recorded a refund" },
};

export const dayTime = (d: string) =>
  new Date(d).toLocaleString("en-NG", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });
