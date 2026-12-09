import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Pill } from "@/components/ui";
import { groupPlace, GROUP_TYPE_LABELS } from "@/lib/groups";
import { dayTime } from "@/lib/adminHistory";

type Row = {
  at: string;
  kind: "left" | "removed";
  times_left: number;
  person_id: string;
  person_name: string | null;
  group_id: string;
  state: string;
  area: string | null;
  apartment_type: string;
  group_status: string;
  leader_id: string;
  leader_name: string | null;
  back_in_group: boolean;
};

const TABS = [
  { key: "all", label: "Everyone" },
  { key: "left", label: "Left by choice" },
  { key: "removed", label: "Removed by the leader" },
] as const;

export default async function AdminLeaversPage({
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

  const tab = TABS.some((t) => t.key === sp.kind) ? (sp.kind as string) : "all";
  const group = sp.group && /^[0-9a-f-]{36}$/i.test(sp.group) ? sp.group : null;
  const q = (sp.q ?? "").trim().slice(0, 60);

  const { data } = await supabase.rpc("admin_group_departures", {
    p_group: group,
    p_person: null,
    p_kind: tab,
    p_q: q || null,
    p_limit: 200,
  });
  const rows = (Array.isArray(data) ? data : []) as Row[];
  const here = encodeURIComponent(`/admin/leavers?kind=${tab}${group ? `&group=${group}` : ""}${q ? `&q=${encodeURIComponent(q)}` : ""}`);

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm font-semibold text-brand-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">Admin: who left a group</h1>
      <p className="mt-1 max-w-3xl text-slate-600">
        People who left a group by choice, and people a leader removed. Use it when someone complains that they were
        removed, or that a member left. A removed person cannot ask to join that group again. Someone who left can
        come back once.
      </p>
      {group && (
        <p className="mt-2 text-sm text-slate-700">
          Showing one group only.{" "}
          <Link href="/admin/leavers" className="font-semibold text-brand-700">
            Show everyone
          </Link>
        </p>
      )}

      <form className="mt-5 flex gap-2" action="/admin/leavers">
        <input type="hidden" name="kind" value={tab} />
        {group && <input type="hidden" name="group" value={group} />}
        <input
          name="q"
          defaultValue={q}
          placeholder="Search by the person's or leader's name"
          className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none"
        />
        <button className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white">Search</button>
      </form>

      <div className="mt-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/admin/leavers?kind=${t.key}${group ? `&group=${group}` : ""}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${
              tab === t.key ? "bg-brand-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      <ul className="mt-6 grid items-start gap-4 lg:grid-cols-2">
        {rows.length === 0 && <li className="rounded-2xl bg-slate-50 p-6 text-center text-slate-600">Nobody found.</li>}
        {rows.map((r) => (
          <li key={`${r.group_id}-${r.person_id}`} className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={r.kind === "removed" ? "red" : "slate"}>{r.kind === "removed" ? "Removed" : "Left"}</Pill>
              <Link href={`/admin/people/${r.person_id}?from=${here}`} className="font-semibold text-brand-700">
                {r.person_name || "Unknown person"}
              </Link>
              <span className="text-xs text-slate-500">{dayTime(r.at)}</span>
            </div>
            <p className="mt-1 text-sm text-slate-700">
              {GROUP_TYPE_LABELS[r.apartment_type] ?? r.apartment_type} group in {groupPlace(r.state, r.area)} · led by{" "}
              <Link href={`/admin/people/${r.leader_id}?from=${here}`} className="font-semibold text-brand-700">
                {r.leader_name || "unknown"}
              </Link>{" "}
              · {r.group_status}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {r.kind === "left" && r.times_left > 1 ? `Has left this group ${r.times_left} times. ` : ""}
              {r.back_in_group ? "Is in the group again. " : ""}
              <Link href={`/admin/leavers?group=${r.group_id}`} className="font-semibold text-brand-700">
                Everyone who left this group
              </Link>
              {" · "}
              <Link href={`/groups/${r.group_id}?from=admin`} className="font-semibold text-brand-700">
                Open the group
              </Link>
            </p>
          </li>
        ))}
      </ul>
    </main>
  );
}
