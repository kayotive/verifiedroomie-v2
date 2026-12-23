import Link from "next/link";
import PointsChip from "@/components/PointsChip";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import RpcButton from "@/components/RpcButton";
import GroupFilters from "@/components/GroupFilters";
import { Avatar, EmptyState, Pill, SortTabs, isNew, timeAgo } from "@/components/ui";
import { UsersIcon } from "@/components/icons";
import PastGroupCard, { type PastGroup } from "@/components/PastGroupCard";
import OpenToInvites from "@/components/OpenToInvites";
import GroupInvitesForYou, { type GroupInvite } from "@/components/GroupInvitesForYou";
import {
  GROUP_LOCATIONS,
  GROUP_TYPE_LABELS,
  groupPlace,
  naira,
} from "@/lib/groups";

const PAGE_SIZE = 12;

const sortOptions = [
  { value: "recent", label: "Newest" },
  { value: "oldest", label: "Oldest first" },
];

type Row = {
  id: string;
  owner_id: string;
  owner_name: string;
  owner_age: number | null;
  owner_avatar: string | null;
  state: string;
  area: string | null;
  apartment_type: string;
  total_rent: number;
  per_person: number;
  people_needed: number;
  member_count: number;
  about: string;
  created_at: string;
  my_request: string | null;
  total_count: number;
};

export default async function GroupsPage({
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

  const { data: me } = await supabase
    .from("profiles")
    .select("user_type, gender, photo_status, connect_points")
    .eq("id", user.id)
    .single();
  if (!me?.user_type) redirect("/onboarding");
  if (me.user_type === "owner") redirect("/dashboard");

  const { data: myGroupId } = await supabase.rpc("my_group_id");
  const { data: pastData } = await supabase.rpc("my_past_groups");
  const pastGroups = (Array.isArray(pastData) ? pastData : []) as PastGroup[];
  let invites: GroupInvite[] = [];
  let openFlag = false;
  if (!myGroupId) {
    const [inv, flag] = await Promise.all([supabase.rpc("my_group_invites"), supabase.rpc("my_open_to_invites")]);
    invites = (Array.isArray(inv.data) ? inv.data : []) as GroupInvite[];
    openFlag = Boolean(flag.data);
  }

  const loc = GROUP_LOCATIONS.find((l) => l.state === sp.state);
  const state = loc ? loc.state : "";
  const area = loc && loc.areas.includes(sp.area ?? "") ? (sp.area as string) : "";
  const type = GROUP_TYPE_LABELS[sp.type ?? ""] ? (sp.type as string) : "";
  const sort = sortOptions.some((o) => o.value === sp.sort) ? (sp.sort as string) : "recent";
  const page = Math.max(1, parseInt(sp.page ?? "1") || 1);

  const { data } = await supabase.rpc("list_groups", {
    p_state: state || null,
    p_area: area || null,
    p_type: type || null,
    p_sort: sort,
    p_limit: PAGE_SIZE,
    p_offset: (page - 1) * PAGE_SIZE,
  });
  const rows = (data ?? []) as Row[];
  const total = rows[0] ? Number(rows[0].total_count) : 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function hrefWith(overrides: { page?: number; sort?: string }) {
    const params = new URLSearchParams();
    if (state) params.set("state", state);
    if (area) params.set("area", area);
    if (type) params.set("type", type);
    const nextSort = overrides.sort ?? sort;
    if (nextSort !== "recent") params.set("sort", nextSort);
    if (overrides.page && overrides.page > 1) params.set("page", String(overrides.page));
    const qs = params.toString();
    return qs ? `/groups?${qs}` : "/groups";
  }

  const photoOk = me.photo_status === "approved";

  return (
    <main>
      <section className="border-b border-slate-100 bg-linear-to-b from-brand-50 to-white">
        <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                Looking Together
              </h1>
              <p className="mt-1 text-slate-600">
                Don&apos;t have an apartment yet? Join other people like you, share the rent, and look for a
                place together.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <PointsChip points={me.connect_points} />
              {myGroupId ? (
                <Link
                  href={`/groups/${myGroupId}`}
                  className="inline-flex items-center rounded-full bg-brand-600 px-4 py-2 font-semibold text-white shadow-sm transition hover:bg-brand-700"
                >
                  Open my group
                </Link>
              ) : (
                <Link
                  href="/groups/new"
                  className="inline-flex items-center rounded-full bg-brand-600 px-4 py-2 font-semibold text-white shadow-sm transition hover:bg-brand-700"
                >
                  Start a group
                </Link>
              )}
            </div>
          </div>

          <div className="vr-rise mt-5 flex items-start gap-3 rounded-xl bg-brand-600 px-4 py-3 text-sm font-medium leading-snug text-white shadow-sm sm:items-center sm:text-[15px]">
            <span aria-hidden="true" className="shrink-0 text-base leading-snug">
              📍
            </span>
            <p>
              Groups are open in <strong className="font-extrabold">Lagos and Abuja</strong> only. You see
              groups of your own gender. Asking to join costs 1 Connect Point, and starting a group is free.
            </p>
          </div>

          {!photoOk && (
            <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-900">
              Your profile photo is still waiting for approval. You can browse, but you need an approved photo
              to start or join a group.
            </p>
          )}

          <div className="mt-6">
            <GroupFilters state={state} area={area} type={type} sort={sort} />
          </div>
        </div>
      </section>

      {!myGroupId && <GroupInvitesForYou invites={invites} />}

      {!myGroupId && (
        <section className="mx-auto max-w-7xl px-5 pt-8 sm:px-8">
          <OpenToInvites initial={openFlag} photoOk={photoOk} />
        </section>
      )}

      {pastGroups.length > 0 && (
        <section className="mx-auto flex max-w-7xl flex-col gap-4 px-5 pt-8 sm:px-8">
          {pastGroups.map((p) => (
            <PastGroupCard key={p.id} g={p} />
          ))}
        </section>
      )}

      <section className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        {myGroupId ? (
          <EmptyState
            icon={UsersIcon}
            title="You are already in a group"
            action={
              <Link
                href={`/groups/${myGroupId}`}
                className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
              >
                Open my group
              </Link>
            }
          >
            You can be in one group at a time. Leave or close your group if you want to look at others.
          </EmptyState>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={UsersIcon}
            title="No groups here yet"
            action={
              <Link
                href="/groups/new"
                className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
              >
                Start the first group
              </Link>
            }
          >
            {state || area || type
              ? "Try a different place or apartment type, or start your own group."
              : "Be the first. Start a group and other people like you can ask to join."}
          </EmptyState>
        ) : (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-medium text-slate-600">
                {total} {total === 1 ? "group" : "groups"} looking for people right now
              </p>
              <SortTabs options={sortOptions} current={sort} hrefFor={(v) => hrefWith({ sort: v })} />
            </div>

            <ul className="vr-rise grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {rows.map((g) => {
                const left = g.people_needed - g.member_count;
                return (
                  <li key={g.id}>
                    <div className="flex h-full flex-col rounded-3xl border border-slate-200 bg-white p-5 shadow-card transition hover:-translate-y-0.5 hover:shadow-md">
                      <Link href={`/groups/${g.id}`} className="flex flex-1 flex-col">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <Avatar src={g.owner_avatar} name={g.owner_name} size={48} zoom={false} />
                            <div className="min-w-0">
                              <p className="truncate font-bold text-slate-900">
                                {g.owner_name}
                                {g.owner_age ? `, ${g.owner_age}` : ""}
                              </p>
                              <p className="text-xs text-slate-500">Started {timeAgo(g.created_at)}</p>
                            </div>
                          </div>
                          {isNew(g.created_at) && <Pill tone="solid">New group</Pill>}
                        </div>

                        <p className="mt-4 text-2xl font-extrabold text-slate-900">
                          {naira(g.per_person)}
                          <span className="text-sm font-semibold text-slate-500"> / year each</span>
                        </p>
                        <p className="text-xs text-slate-500">
                          {naira(g.total_rent)} a year, shared by {g.people_needed} people
                        </p>

                        <div className="mt-3 flex flex-wrap gap-2">
                          <Pill tone="brand">{GROUP_TYPE_LABELS[g.apartment_type] ?? g.apartment_type}</Pill>
                          <Pill>📍 {groupPlace(g.state, g.area)}</Pill>
                        </div>

                        <p className="mt-3 line-clamp-3 text-sm text-slate-600">{g.about}</p>

                        <p className="mt-auto pt-4 text-sm font-semibold text-slate-700">
                          {g.member_count} of {g.people_needed} joined
                          <span className="font-normal text-slate-500">
                            {" "}
                            · {left} {left === 1 ? "place" : "places"} left
                          </span>
                        </p>
                      </Link>

                      <div className="pt-3">
                        {g.my_request === "pending" ? (
                          <span className="inline-block rounded-full bg-green-600 px-3 py-1.5 text-xs font-bold text-white">
                            Request sent
                          </span>
                        ) : g.owner_id === user.id ? (
                          <span className="text-xs font-semibold text-slate-500">This is your group</span>
                        ) : (
                          <RpcButton
                            fn="request_join"
                            args={{ p_group: g.id }}
                            spendsPoint
                            confirmTitle="Ask to join this group?"
                            confirm={`Asking to join costs 1 Connect Point. You have ${me.connect_points}. If the leader accepts you, the leader will see your WhatsApp number.`}
                            confirmLabel="Ask to join"
                          >
                            Ask to join
                          </RpcButton>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            {totalPages > 1 && (
              <nav className="mt-8 flex items-center justify-center gap-4 text-sm font-semibold" aria-label="Pages">
                {page > 1 ? (
                  <Link href={hrefWith({ page: page - 1 })} className="rounded-xl border border-slate-200 px-4 py-2 text-slate-700 hover:bg-slate-50">
                    ← Previous
                  </Link>
                ) : (
                  <span />
                )}
                <span className="text-slate-500">
                  Page {page} of {totalPages}
                </span>
                {page < totalPages ? (
                  <Link href={hrefWith({ page: page + 1 })} className="rounded-xl border border-slate-200 px-4 py-2 text-slate-700 hover:bg-slate-50">
                    Next →
                  </Link>
                ) : (
                  <span />
                )}
              </nav>
            )}
          </>
        )}
      </section>
    </main>
  );
}