import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Pill } from "@/components/ui";
import { dayTime } from "@/lib/adminHistory";

type Job = {
  name: string;
  schedule: string | null;
  last_run_at: string | null;
  last_status: string | null;
  last_message: string;
  last_success_at: string | null;
  runs_7d: number;
  failed_7d: number;
  state: "ok" | "new" | "late" | "failed" | "off" | "missing";
};
type Health = { checked_at: string; jobs: Job[]; emails_unsent: number; payments_stuck: number };

const JOB_LABELS: Record<string, { title: string; what: string }> = {
  "expire-requests": { title: "Expire old requests", what: "Ends requests nobody answered in 3 days and returns the point." },
  "notify-email-retry": { title: "Resend missed emails", what: "Tries again for notification emails that did not go out." },
  "expire-group-requests": { title: "Expire group requests", what: "Ends join requests nobody answered in 3 days and returns the point." },
  "expire-group-invites": { title: "Expire group invitations", what: "Ends unanswered invitations after 3 days and returns the point." },
  "auto-pause-groups": { title: "Pause idle groups", what: "Pauses a group that has been open for 30 days without filling up." },
  "remind-full-groups": { title: "Remind full groups", what: "Asks leaders of full groups to mark them housed or close them." },
  "remind-stale-vacant": { title: "Remind agents to confirm", what: "Asks agents on day 25 to confirm an apartment is still available." },
  "remind-overdue-proofs": { title: "Remind owners about proof", what: "Reminds owners who were asked for proof and have not sent it." },
  "pass-idle-leaders": { title: "Hand over idle group leaders", what: "Every morning, passes leadership of a group to its longest-standing active member when the leader has been away for 14 days." },
  "daily-health-email": { title: "Daily health email", what: "Checks all these jobs every morning and emails admins if one failed. All-fine note on Mondays." },
  "daily-audit-email": { title: "Daily audit email", what: "Every morning, emails admins a summary of the last 24 hours: new people, money, points, role changes, ID views and warning flags." },
  "weekly-audit-email": { title: "Weekly audit email", what: "Every Monday morning, emails the owner a summary of the last 7 days: people joining, active people, money in and warning flags." },
  "remind-silent-agents": { title: "Nudge silent agents", what: "On day 2, asks an agent to reply to a group that contacted them." },
};

const STATE: Record<Job["state"], { label: string; tone: "live" | "slate" | "amber" | "red" }> = {
  ok: { label: "Running well", tone: "live" },
  new: { label: "Not run yet", tone: "slate" },
  late: { label: "Late", tone: "amber" },
  failed: { label: "Failed", tone: "red" },
  off: { label: "Switched off", tone: "red" },
  missing: { label: "Missing", tone: "red" },
};

export default async function AdminHealthPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");

  const { data, error } = await supabase.rpc("admin_job_health");
  const h = (data ?? null) as Health | null;
  const jobs = h?.jobs ?? [];
  const problems = jobs.filter((j) => !["ok", "new"].includes(j.state)).length;

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm font-semibold text-brand-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">Admin: system health</h1>
      <p className="mt-1 max-w-3xl text-slate-600">
        Many things on VerifiedRoomie happen by themselves: reminders, expiries, refunds and email retries. Each one is
        a promise to a user. This page shows whether each automatic job ran on time. Check it once a day, or when
        something looks wrong.
      </p>

      {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">Could not check: {error.message}</p>}

      {h && (
        <>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className={`rounded-2xl p-4 ${problems ? "bg-red-50" : "bg-green-50"}`}>
              <p className="text-3xl font-extrabold text-slate-900">{problems}</p>
              <p className="text-sm text-slate-700">{problems ? "automatic jobs need a look" : "All automatic jobs are fine"}</p>
            </div>
            <div className={`rounded-2xl p-4 ${h.emails_unsent ? "bg-amber-50" : "bg-green-50"}`}>
              <p className="text-3xl font-extrabold text-slate-900">{h.emails_unsent}</p>
              <p className="text-sm text-slate-700">
                {h.emails_unsent ? "notification emails not sent after 15 minutes (last 2 days)" : "No unsent notification emails"}
              </p>
            </div>
            <div className={`rounded-2xl p-4 ${h.payments_stuck ? "bg-amber-50" : "bg-green-50"}`}>
              <p className="text-3xl font-extrabold text-slate-900">{h.payments_stuck}</p>
              <p className="text-sm text-slate-700">
                {h.payments_stuck ? (
                  <>
                    payments unconfirmed after 15 minutes.{" "}
                    <Link href="/admin/payments" className="font-semibold text-brand-700">
                      Open payments
                    </Link>
                  </>
                ) : (
                  "No stuck payments"
                )}
              </p>
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-500">Checked {dayTime(h.checked_at)}. Refresh the page to check again.</p>

          <ul className="mt-6 grid items-start gap-4 lg:grid-cols-2">
            {jobs.map((j) => {
              const info = JOB_LABELS[j.name] ?? { title: j.name, what: "" };
              const s = STATE[j.state];
              return (
                <li key={j.name} className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill tone={s.tone}>{s.label}</Pill>
                    <span className="font-semibold text-slate-900">{info.title}</span>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{info.what}</p>
                  <p className="mt-2 text-xs text-slate-500">
                    Last run: {j.last_run_at ? dayTime(j.last_run_at) : "never"} · Runs in 7 days: {j.runs_7d}
                    {j.failed_7d ? ` (${j.failed_7d} failed)` : ""} · Schedule: {j.schedule ?? "none"}
                  </p>
                  {j.state === "failed" && j.last_message && (
                    <p className="mt-2 rounded-lg bg-red-50 p-2.5 text-sm text-red-800">Error: {j.last_message}</p>
                  )}
                  {j.state === "missing" && (
                    <p className="mt-2 rounded-lg bg-red-50 p-2.5 text-sm text-red-800">
                      This job does not exist in the database. Run the migration that creates it.
                    </p>
                  )}
                  {j.state === "late" && j.last_success_at && (
                    <p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-sm text-amber-900">
                      It has not run on time. The last good run was {dayTime(j.last_success_at)}.
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </main>
  );
}
