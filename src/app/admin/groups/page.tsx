import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Pill, timeAgo } from "@/components/ui";
import RpcButton from "@/components/RpcButton";
import { GROUP_STATUS_LABELS, groupLabel } from "@/lib/groups";

type Row = {
  id: string;
  owner_id: string;
  owner_name: string;
  state: string;
  area: string | null;
  apartment_type: string;
  gender: string;
  status: string;
  admin_hidden: boolean;
  closed_by_admin: boolean;
  people_needed: number;
  member_count: number;
  pending_count: number;
  created_at: string;
  full_since: string | null;
  last_full_reminder_at: string | null;
  ended_at: string | null;
};

const TABS = [
  { key: "live", label: "Looking" },
  { key: "full", label: "Full" },
  { key: "ended", label: "Ended" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

function tabOf(r: Row): TabKey {
  if (r.status === "housed" || r.status === "closed") return "ended";
  if (r.status === "full") return "full";
  return "live";
}

function daysSince(iso: string) {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
}

export default async function AdminGroupsPage({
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

  const { data } = await supabase.rpc("admin_list_groups");
  const all = (data ?? []) as Row[];

  const tab: TabKey = TABS.some((t) => t.key === sp.tab) ? (sp.tab as TabKey) : "live";
  const counts = { live: 0, full: 0, ended: 0 };
  for (const r of all) counts[tabOf(r)]++;

  const rows = all.filter((r) => tabOf(r) === tab);
  if (tab === "full") {
    // Groups that have been full the longest come first
    rows.sort((a, b) => new Date(a.full_since ?? 0).getTime() - new Date(b.full_since ?? 0).getTime());
  } else if (tab === "ended") {
    rows.sort((a, b) => new Date(b.ended_at ?? 0).getTime() - new Date(a.ended_at ?? 0).getTime());
  }

  const emptyText: Record<TabKey, string> = {
    live: "No groups are looking for people right now.",
    full: "No full groups.",
    ended: "No ended groups yet.",
  };

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm font-semibold text-brand-700 hover:text-brand-800">
        ← Back to dashboard
      </Link>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">Groups</h1>
      <p className="mt-1 max-w-3xl text-slate-600">
        <strong>Looking</strong> groups still have free places. <strong>Full</strong> groups have all their
        people. <strong>Ended</strong> groups were closed or housed, and are kept for your records.
      </p>

      <nav className="mt-5 inline-flex rounded-xl bg-slate-100 p-1 text-sm font-semibold" aria-label="Groups">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/admin/groups?tab=${t.key}`}
            aria-current={tab === t.key ? "true" : undefined}
            className={`rounded-lg px-4 py-1.5 transition ${
              tab === t.key ? "bg-white text-brand-700 shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {t.label} ({counts[t.key]})
          </Link>
        ))}
      </nav>

      {tab === "full" && (
        <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
          A full group that nobody closes may have moved to WhatsApp. The owner gets an automatic reminder
          after 7 days of being full, then every 7 days. You can also send one yourself, or close the group.
          Closing a full group does not cost anyone points; it only gives points back to people who were still
          waiting to join.
        </p>
      )}

      {rows.length === 0 ? (
        <p className="mt-8 rounded-2xl bg-slate-50 p-6 text-center text-slate-600">{emptyText[tab]}</p>
      ) : (
        <ul className="mt-6 grid items-start gap-4 lg:grid-cols-2">
          {rows.map((g) => {
            const ended = tab === "ended";
            return (
              <li key={g.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900">{groupLabel(g)}</p>
                    <p className="mt-0.5 text-sm text-slate-600">Started by {g.owner_name}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {tab === "live" &&
                        `${g.member_count} of ${g.people_needed} joined · ${g.pending_count} waiting · started ${timeAgo(g.created_at)}`}
                      {tab === "full" &&
                        (g.full_since
                          ? `Full for ${daysSince(g.full_since)} ${daysSince(g.full_since) === 1 ? "day" : "days"} · ${
                              g.last_full_reminder_at
                                ? `last reminded ${timeAgo(g.last_full_reminder_at)}`
                                : "never reminded"
                            }`
                          : "Full")}
                      {ended &&
                        `${g.status === "housed" ? "Housed" : "Closed"}${
                          g.closed_by_admin ? " by an admin" : " by the owner"
                        }${g.ended_at ? ` · ${timeAgo(g.ended_at)}` : ""} · started ${timeAgo(g.created_at)}`}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Pill tone={g.status === "open" ? "green" : g.status === "paused" ? "amber" : "slate"}>
                      {GROUP_STATUS_LABELS[g.status] ?? g.status}
                    </Pill>
                    {g.admin_hidden && <Pill tone="amber">Hidden</Pill>}
                  </div>
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <Link
                    href={`/groups/${g.id}?from=admin&tab=${tab}`}
                    className="rounded-xl border border-slate-200 px-4 py-2.5 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    View
                  </Link>
                  <Link
                    href={`/admin/leavers?group=${g.id}`}
                    className="rounded-xl border border-slate-200 px-4 py-2.5 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Who left
                  </Link>
                  {!ended && (
                    <>
                      {tab === "full" && (
                        <RpcButton
                          fn="admin_remind_group"
                          args={{ p_group: g.id }}
                          tone="soft"
                          successText="Reminder sent to the owner."
                        >
                          Remind the owner
                        </RpcButton>
                      )}
                      <RpcButton
                        fn="admin_hide_group"
                        args={{ p_group: g.id, p_hide: !g.admin_hidden }}
                        tone="soft"
                      >
                        {g.admin_hidden ? "Show again" : "Hide"}
                      </RpcButton>
                      <RpcButton
                        fn="admin_close_group"
                        args={{ p_group: g.id }}
                        tone="danger"
                        confirm="Close this group for good? Its members are freed and anyone still waiting to join gets their point back."
                      >
                        Close for good
                      </RpcButton>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}