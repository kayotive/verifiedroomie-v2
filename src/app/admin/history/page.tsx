import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { HISTORY_LABELS, dayTime, type HistoryRow } from "@/lib/adminHistory";

const TABS = [
  { key: "all", label: "Everything" },
  { key: "listings", label: "Roommate apartments" },
  { key: "apartments", label: "Agent apartments" },
  { key: "people", label: "IDs, photos and suspensions" },
  { key: "announcements", label: "Announcements" },
  { key: "payments", label: "Payments" },
] as const;

export default async function AdminHistoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");

  const tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as string) : "all";
  const { data } = await supabase.rpc("admin_action_history", { p_filter: tab, p_person: null, p_limit: 200 });
  const rows = (Array.isArray(data) ? data : []) as HistoryRow[];

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm font-semibold text-brand-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">Admin: action history</h1>
      <p className="mt-1 max-w-3xl text-slate-600">
        A record of what admins did: who did it, to whom, when and why. It shows the last 200 actions. Use it when
        someone writes in to ask why their apartment was removed, their ID was rejected or their account was suspended.
      </p>

      <div className="mt-5 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/admin/history?tab=${t.key}`}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${
              tab === t.key ? "bg-brand-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      <ul className="mt-6 grid items-start gap-4 lg:grid-cols-2">
        {rows.length === 0 && <li className="rounded-2xl bg-slate-50 p-6 text-center text-slate-600">Nothing recorded yet.</li>}
        {rows.map((r, i) => {
          const l = HISTORY_LABELS[r.kind] ?? { icon: "•", text: r.kind };
          return (
            <li key={i} className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="font-semibold text-slate-900">
                {l.icon} {l.text}
                {r.place ? <span className="font-normal text-slate-600"> · {r.place}</span> : null}
              </p>
              <p className="mt-0.5 text-sm text-slate-700">
                {r.person_id ? (
                  <Link href={`/admin/people/${r.person_id}?from=${encodeURIComponent(`/admin/history?tab=${tab}`)}`} className="font-semibold text-brand-700">
                    {r.person_name || "Unknown person"}
                  </Link>
                ) : (
                  "Unknown person"
                )}{" "}
                · by {r.admin_name || "an admin"} · {dayTime(r.at)}
              </p>
              {r.reason && <p className="mt-1 rounded-lg bg-slate-50 p-2 text-sm text-slate-700">Reason: {r.reason}</p>}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
