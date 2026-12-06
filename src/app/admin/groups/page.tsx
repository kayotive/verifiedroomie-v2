import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Pill, timeAgo } from "@/components/ui";
import RpcButton from "@/components/RpcButton";
import { GROUP_STATUS_LABELS, genderWord, groupPlace } from "@/lib/groups";

type Row = {
  id: string;
  owner_id: string;
  owner_name: string;
  state: string;
  area: string | null;
  gender: string;
  status: string;
  admin_hidden: boolean;
  people_needed: number;
  member_count: number;
  pending_count: number;
  created_at: string;
};

export default async function AdminGroupsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");

  const { data } = await supabase.rpc("admin_list_groups");
  const rows = (data ?? []) as Row[];

  return (
    <main className="mx-auto max-w-4xl px-5 py-8 sm:px-8">
      <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Groups</h1>
      <p className="mt-1 text-slate-600">
        Newest 200 groups. Hiding a group takes it off the list for everyone but keeps it, so you can show it
        again. Closing for good ends it, returns waiting Connect Points and frees its members.
      </p>

      {rows.length === 0 ? (
        <p className="mt-8 rounded-2xl bg-slate-50 p-6 text-center text-slate-600">No groups yet.</p>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {rows.map((g) => {
            const ended = g.status === "closed" || g.status === "housed";
            return (
              <li key={g.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900">
                      {g.owner_name} · {groupPlace(g.state, g.area)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {genderWord[g.gender] ?? g.gender} · {g.member_count} of {g.people_needed} joined ·{" "}
                      {g.pending_count} waiting · started {timeAgo(g.created_at)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Pill tone={g.status === "open" ? "green" : g.status === "paused" ? "amber" : "slate"}>
                      {GROUP_STATUS_LABELS[g.status] ?? g.status}
                    </Pill>
                    {g.admin_hidden && <Pill tone="amber">Hidden</Pill>}
                  </div>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  <Link
                    href={`/groups/${g.id}`}
                    className="rounded-xl border border-slate-200 px-4 py-2.5 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    View
                  </Link>
                  {!ended && (
                    <>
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
                        confirm="Close this group for good? Its members are freed and waiting requests are refunded."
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