import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { dayTime } from "@/lib/adminHistory";

type TypeRow = {
  type: string;
  today: number;
  d7: number;
  prev7: number;
  d30: number;
  total: number;
  accepted30: number;
  declined30: number;
  pending30: number;
};
type Recent = { type: string; at: string; status: string; a: string | null; a_name: string | null; b: string | null; b_name: string | null };
type Ended = { type: string; cancelled: number; expired: number; other: number };
type Activity = { types: TypeRow[]; ended?: Ended[]; daily: { day: string; n: number }[]; recent: Recent[] };

const LABEL: Record<string, string> = {
  seeker_to_owner: "Seeker to apartment owner",
  owner_to_seeker: "Owner to seeker",
  seeker_to_seeker: "Seeker to seeker",
  join_group: "Seeker asks to join a group",
  group_invite: "Group invites a seeker",
  other: "Other",
};
const ORDER = ["seeker_to_owner", "owner_to_seeker", "seeker_to_seeker", "join_group", "group_invite", "other"];

function trend(now: number, before: number) {
  if (now === 0 && before === 0) return "no activity";
  if (before === 0) return "new this week";
  const pct = Math.round(((now - before) / before) * 100);
  return pct === 0 ? "same as last week" : pct > 0 ? `up ${pct}% on last week` : `down ${Math.abs(pct)}% on last week`;
}

export default async function AdminConnectionsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");

  const { data } = await supabase.rpc("admin_connection_activity");
  const act = (data ?? { types: [], daily: [], recent: [] }) as Activity;
  const byType = new Map(act.types.map((t) => [t.type, t]));
  const rows = ORDER.map((k) => byType.get(k)).filter((r): r is TypeRow => !!r);
  const sum = (f: (t: TypeRow) => number) => rows.reduce((a, t) => a + f(t), 0);
  const d7 = sum((t) => t.d7);
  const prev7 = sum((t) => t.prev7);
  const maxDay = Math.max(1, ...act.daily.map((d) => d.n));

  return (
    <main className="mx-auto max-w-5xl px-5 pb-12 pt-8 sm:px-8">
      <Link href="/admin" className="text-sm font-semibold text-brand-700">
        ← Admin tools
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">Connections</h1>
      <p className="mt-1 text-slate-600">
        Who is reaching out to whom. Admin accounts are left out. The table and the latest list show requests still on the system; requests cancelled or unanswered are counted separately below, starting from the day this page was added.
      </p>

      <section className="mt-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Today</p>
          <p className="mt-1 text-3xl font-extrabold text-slate-900">{sum((t) => t.today)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Last 7 days</p>
          <p className="mt-1 text-3xl font-extrabold text-slate-900">{d7}</p>
          <p className="text-xs text-slate-500">{trend(d7, prev7)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Last 30 days</p>
          <p className="mt-1 text-3xl font-extrabold text-slate-900">{sum((t) => t.d30)}</p>
          <p className="text-xs text-slate-500">{sum((t) => t.accepted30)} accepted, {sum((t) => t.declined30)} declined, {sum((t) => t.pending30)} waiting</p>
        </div>
      </section>

      <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-5">
        <h2 className="font-extrabold text-slate-900">Requests sent each day (last 14 days)</h2>
        <div className="mt-3 flex h-28 items-end gap-1.5">
          {act.daily.map((d) => (
            <div key={d.day} className="flex flex-1 flex-col items-center justify-end gap-1" title={`${d.day}: ${d.n}`}>
              <span className="text-[10px] font-semibold text-slate-600">{d.n || ""}</span>
              <span className="w-full rounded-t bg-brand-600" style={{ height: `${Math.max(d.n ? 6 : 2, Math.round((d.n / maxDay) * 80))}px`, opacity: d.n ? 1 : 0.2 }} />
              <span className="text-[9px] text-slate-400">{d.day.slice(8)}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-5">
        <h2 className="font-extrabold text-slate-900">By kind of connection</h2>
        {rows.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">No requests yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[34rem] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Kind</th>
                  <th className="px-2 text-right">Today</th>
                  <th className="px-2 text-right">7 days</th>
                  <th className="px-2 text-right">30 days</th>
                  <th className="px-2 text-right">Accepted</th>
                  <th className="px-2 text-right">Declined</th>
                  <th className="px-2 text-right">Waiting</th>
                  <th className="pl-2 text-right">All time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((t) => (
                  <tr key={t.type}>
                    <td className="py-2 pr-3 font-semibold text-slate-800">{LABEL[t.type] ?? t.type}</td>
                    <td className="px-2 text-right">{t.today}</td>
                    <td className="px-2 text-right">{t.d7}</td>
                    <td className="px-2 text-right">{t.d30}</td>
                    <td className="px-2 text-right text-green-700">{t.accepted30}</td>
                    <td className="px-2 text-right text-red-700">{t.declined30}</td>
                    <td className="px-2 text-right text-amber-700">{t.pending30}</td>
                    <td className="pl-2 text-right">{t.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-slate-500">Accepted, declined and waiting cover the last 30 days.</p>
          </div>
        )}
      </section>

      <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-5">
        <h2 className="font-extrabold text-slate-900">Requests that ended without an answer (last 30 days)</h2>
        <p className="mt-1 text-xs text-slate-500">
          Cancelled by the sender, or nobody answered in 3 days. These are anonymous counts: no names are kept.
        </p>
        {(act.ended ?? []).length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">None yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {ORDER.map((k) => (act.ended ?? []).find((e) => e.type === k)).filter((e): e is Ended => !!e).map((e) => (
              <li key={e.type} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-semibold text-slate-800">{LABEL[e.type] ?? e.type}</span>
                <span className="text-slate-600">
                  {e.cancelled} cancelled, {e.expired} unanswered{e.other ? `, ${e.other} removed for other reasons` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-5">
        <h2 className="font-extrabold text-slate-900">Latest requests</h2>
        {act.recent.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">Nothing yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {act.recent.map((r, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className="w-28 shrink-0 text-xs text-slate-500">{dayTime(r.at)}</span>
                <span className="min-w-0 flex-1 text-slate-800">
                  {r.a ? (
                    <Link href={`/admin/users/${r.a}`} className="font-semibold text-brand-700">
                      {r.a_name ?? "Member"}
                    </Link>
                  ) : (
                    "Member"
                  )}
                  {r.b && (
                    <>
                      {" → "}
                      <Link href={`/admin/users/${r.b}`} className="font-semibold text-brand-700">
                        {r.b_name ?? "Member"}
                      </Link>
                    </>
                  )}
                  <span className="ml-2 text-xs text-slate-500">{LABEL[r.type] ?? r.type}</span>
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    r.status === "accepted" ? "bg-green-100 text-green-800" : r.status === "declined" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {r.status === "accepted" ? "Accepted" : r.status === "declined" ? "Declined" : "Waiting"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
