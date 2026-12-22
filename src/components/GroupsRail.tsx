import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Avatar, Pill } from "@/components/ui";
import { GROUP_TYPE_LABELS, groupPlace, naira } from "@/lib/groups";

type Row = {
  id: string;
  owner_name: string;
  owner_age: number | null;
  owner_avatar: string | null;
  state: string;
  area: string | null;
  apartment_type: string;
  per_person: number;
  people_needed: number;
  member_count: number;
};

/** A short strip on the seeker's main page: groups that are looking for people right now. */
export default async function GroupsRail() {
  const supabase = await createClient();

  const { data: myGroupId } = await supabase.rpc("my_group_id");
  if (myGroupId) {
    return (
      <section className="mx-auto max-w-7xl px-5 pt-6 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-100 bg-brand-50 px-4 py-3">
          <p className="text-sm font-medium text-slate-700">👥 You are in a looking-together group.</p>
          <Link href={`/groups/${myGroupId}`} className="text-sm font-semibold text-brand-700 hover:text-brand-800">
            Open my group →
          </Link>
        </div>
      </section>
    );
  }

  const { data } = await supabase.rpc("list_groups", {
    p_state: null,
    p_area: null,
    p_type: null,
    p_sort: "recent",
    p_limit: 3,
    p_offset: 0,
  });
  const rows = (Array.isArray(data) ? data : []) as Row[];

  return (
    <section className="mx-auto max-w-7xl px-5 pt-6 sm:px-8">
      <div className="rounded-3xl border border-brand-100 bg-brand-50/60 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">👥 Team up and share the rent</h2>
            <p className="text-sm text-slate-600">
              {rows.length > 0
                ? "These groups are looking for people right now."
                : "No groups to join yet. Start one for free, and others can ask to join."}
            </p>
          </div>
          <div className="flex items-center gap-3 text-sm font-semibold">
            <Link href="/groups/new" className="rounded-full bg-brand-600 px-4 py-2 text-white shadow-sm hover:bg-brand-700">
              Start a group
            </Link>
            {rows.length > 0 && (
              <Link href="/groups" className="text-brand-700 hover:text-brand-800">
                See all
              </Link>
            )}
          </div>
        </div>

        {rows.length > 0 && (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((g) => {
              const left = g.people_needed - g.member_count;
              return (
                <li key={g.id}>
                  <Link
                    href={`/groups/${g.id}`}
                    className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-4 transition hover:-translate-y-0.5 hover:shadow-md"
                  >
                    <div className="flex items-center gap-3">
                      <Avatar src={g.owner_avatar} name={g.owner_name} size={40} zoom={false} />
                      <p className="min-w-0 truncate font-bold text-slate-900">
                        {g.owner_name}
                        {g.owner_age ? `, ${g.owner_age}` : ""}
                      </p>
                    </div>
                    <p className="mt-3 text-xl font-extrabold text-slate-900">
                      {naira(g.per_person)}
                      <span className="text-xs font-semibold text-slate-500"> / year each</span>
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Pill tone="brand">{GROUP_TYPE_LABELS[g.apartment_type] ?? g.apartment_type}</Pill>
                      <Pill>📍 {groupPlace(g.state, g.area)}</Pill>
                    </div>
                    <p className="mt-3 text-sm font-semibold text-slate-700">
                      {g.member_count} of {g.people_needed} joined
                      <span className="font-normal text-slate-500">
                        {" "}
                        · {left} {left === 1 ? "place" : "places"} left
                      </span>
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
