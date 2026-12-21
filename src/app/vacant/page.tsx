import ClaimRefund from "./ClaimRefund";
import Link from "next/link";
import PointsChip from "@/components/PointsChip";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Avatar, EmptyState, Pill } from "@/components/ui";
import { HomeIcon } from "@/components/icons";
import { GROUP_LOCATIONS, GROUP_TYPE_LABELS, groupPlace, naira } from "@/lib/groups";
import { stateLabel } from "@/lib/locations";
import { prettyPhone } from "@/lib/vacant";

type Row = {
  id: string;
  apartment_type: string;
  state: string;
  area: string;
  yearly_rent: number;
  available_from: string | null;
  cover_path: string | null;
  photo_count: number;
  agent_name: string;
  agent_photo: string | null;
  agent_id_verified: boolean;
  contacted: boolean;
};

type Contact = {
  contact_id: string;
  replied_at: string | null;
  refunded: boolean;
  outcome: string | null;
  can_claim: boolean;
  days_left: number;
  apartment_id: string;
  area: string;
  state: string;
  apartment_type: string;
  yearly_rent: number;
  whatsapp: string | null;
  agent_name: string;
  agent_photo: string | null;
  agent_id_verified: boolean;
  contacted_at: string;
};

type MyGroup = {
  mode: "ready" | "building";
  member_count: number;
  id: string;
  state: string;
  area: string | null;
  apartment_type: string;
  total_rent: number;
  people_needed: number;
  gender: string;
};

export default async function VacantPage({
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
    .select("user_type, connect_points")
    .eq("id", user.id)
    .single();
  if (!me?.user_type) redirect("/onboarding");
  if (me.user_type === "owner") redirect("/dashboard");
  if (me.user_type === "agent") redirect("/agent");

  const { data: statusData } = await supabase.rpc("my_vacant_status");
  const status = (statusData ?? { mode: "none" }) as { mode: string } & Partial<Omit<MyGroup, "mode">>;
  // "ready" = leader of a full group (can contact). "building" = leader of a group still gathering (can look only).
  const grp = status.mode === "ready" || status.mode === "building" ? (status as unknown as MyGroup) : null;
  // "solo" = a seeker who is not in any group: can look and contact an agent alone
  const solo = status.mode === "solo";
  const browsing = !!grp || solo;
  const unlocked = status.mode === "ready" || solo;
  const isMemberOnly = status.mode === "member";

  // The screen starts at the place the group is looking in. "All places" shows everything.
  const state = sp.state === undefined ? (grp?.state ?? (solo ? ((status as { state?: string | null }).state ?? "") : "")) : sp.state === "all" ? "" : sp.state;
  const type = sp.type ?? "";
  const withinBudget = sp.budget === "1" && !!grp;

  let rows: Row[] = [];
  if (browsing) {
    const { data } = await supabase.rpc("list_vacant", {
      p_state: state || null,
      p_type: type || null,
      p_max_rent: withinBudget ? grp.total_rent : null,
    });
    rows = (data ?? []) as Row[];
  }
  const { data: contactData } = await supabase.rpc("my_vacant_contacts");
  const contacts = (contactData ?? []) as Contact[];

  const photoUrl = (path: string | null) =>
    path ? supabase.storage.from("listing-media").getPublicUrl(path).data.publicUrl : null;

  const select =
    "rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100";
  const filtered = !!state || !!type || withinBudget;

  return (
    <main>
      <section className="border-b border-slate-100 bg-linear-to-b from-brand-50 to-white">
        <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                Vacant apartments
              </h1>
              <p className="mt-1 text-slate-600">
                Apartments posted by agents, for groups that are complete and ready to move, and for people renting on their own.
              </p>
            </div>
            <PointsChip points={me.connect_points} />
          </div>

          {grp && !unlocked && (
            <div className="vr-rise mt-5 flex items-start gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium leading-snug text-amber-900 ring-1 ring-amber-200 sm:items-center sm:text-[15px]">
              <span aria-hidden="true" className="shrink-0 text-base leading-snug">
                👀
              </span>
              <p>
                Your group has {grp.member_count} of {grp.people_needed} places taken. You can look around now.
                Contacting an agent opens when your group is full.
              </p>
            </div>
          )}

          {solo && (
            <div className="vr-rise mt-5 flex items-start gap-3 rounded-xl bg-brand-600 px-4 py-3 text-sm font-medium leading-snug text-white shadow-sm sm:items-center sm:text-[15px]">
              <span aria-hidden="true" className="shrink-0 text-base leading-snug">
                🔑
              </span>
              <p>
                Renting on your own? These are open for you. Contacting an agent costs{" "}
                <strong className="font-extrabold">1 Connect Point</strong> and shows you their WhatsApp number. Not
                in a group, so it is just you and the agent.
              </p>
            </div>
          )}

          {browsing && (
            <>
              {grp && unlocked && (
              <div className="vr-rise mt-5 flex items-start gap-3 rounded-xl bg-brand-600 px-4 py-3 text-sm font-medium leading-snug text-white shadow-sm sm:items-center sm:text-[15px]">
                <span aria-hidden="true" className="shrink-0 text-base leading-snug">
                  🔑
                </span>
                <p>
                  Your group is complete, so these are open for you. Contacting an agent costs{" "}
                  <strong className="font-extrabold">1 Connect Point</strong> and shows their WhatsApp number to
                  you, the group leader. You can share it with your group.
                </p>
              </div>
              )}

              <form method="get" className="mt-5 flex flex-wrap items-center gap-3">
                <select name="state" defaultValue={state || "all"} className={select} aria-label="City or town">
                  <option value="all">All places</option>
                  {GROUP_LOCATIONS.map((l) => (
                    <option key={l.state} value={l.state}>
                      {stateLabel(l)}
                    </option>
                  ))}
                </select>
                <select name="type" defaultValue={type} className={select} aria-label="Apartment type">
                  <option value="">All types</option>
                  {Object.entries(GROUP_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                {grp && (
                  <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                    <input
                      type="checkbox"
                      name="budget"
                      value="1"
                      defaultChecked={withinBudget}
                      className="h-5 w-5 rounded border-slate-300 accent-brand-600"
                    />
                    Only within our budget ({naira(grp.total_rent)} a year)
                  </label>
                )}
                <button
                  type="submit"
                  className="rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700"
                >
                  Show apartments
                </button>
              </form>

              <p className="mt-3 text-sm text-slate-600">
                Showing{" "}
                <strong className="text-slate-900">
                  {state ? groupPlace(state, null) : "all places"}
                  {type ? ` · ${GROUP_TYPE_LABELS[type] ?? type}` : ""}
                  {withinBudget && grp ? ` · up to ${naira(grp.total_rent)} a year` : ""}
                </strong>
                .{" "}
                {filtered && (
                  <Link href="/vacant?state=all" className="font-semibold text-brand-700 underline">
                    Show everything
                  </Link>
                )}
              </p>
            </>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        {!browsing ? (
          <EmptyState
            icon={HomeIcon}
            title={isMemberOnly ? "Your group leader looks for apartments here" : "Vacant apartments are for seekers"}
            action={
              <Link
                href="/groups"
                className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
              >
                {isMemberOnly ? "Go to my group" : "Go to Groups"}
              </Link>
            }
          >
            {isMemberOnly
              ? "You are a member of a group, and only the group leader can look for apartments and contact agents in the app. You can still search for an apartment on your own, outside the app, and tell your group in the group chat."
              : "Vacant apartments are for seekers: on your own, or as the leader of a group. If you just found a place, congratulations: the agents you contacted stay listed below."}
          </EmptyState>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={HomeIcon}
            title="No apartments match"
            action={
              filtered ? (
                <Link
                  href="/vacant?state=all"
                  className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
                >
                  Show everything
                </Link>
              ) : undefined
            }
          >
            {filtered
              ? "Try another place or apartment type, or turn off the budget filter."
              : "Agents are adding apartments all the time. Check back soon."}
          </EmptyState>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((r) => {
              const cover = photoUrl(r.cover_path);
              return (
                <Link
                  key={r.id}
                  href={`/vacant/${r.id}`}
                  className="group overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-card transition hover:border-brand-300 hover:shadow-lg"
                >
                  {cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cover} alt="" className="h-48 w-full object-cover" />
                  ) : (
                    <div className="h-48 w-full bg-slate-100" />
                  )}
                  <div className="p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Pill tone="brand">{GROUP_TYPE_LABELS[r.apartment_type] ?? r.apartment_type}</Pill>
                      {r.contacted && <Pill tone="green">Contacted</Pill>}
                    </div>
                    <p className="mt-3 text-2xl font-extrabold text-slate-900">
                      {naira(r.yearly_rent)}
                      <span className="text-base font-semibold text-slate-500"> / year</span>
                    </p>
                    <p className="mt-1 text-sm text-slate-600">📍 {groupPlace(r.state, r.area)}</p>
                    <div className="mt-3 flex items-center gap-2.5">
                      <Avatar src={r.agent_photo} name={r.agent_name} size={36} />
                      <p className="text-xs font-medium text-slate-600">
                        Agent <strong className="text-slate-800">{r.agent_name}</strong>
                        {r.agent_id_verified ? " · 🪪 ID verified" : ""}
                      </p>
                    </div>
                    <p className="mt-4 text-sm font-bold text-brand-700 group-hover:underline">View details →</p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}

        {contacts.length > 0 && (
          <div className="mt-10">
            <h2 className="text-xl font-extrabold text-slate-900">Agents you contacted</h2>
            <p className="mt-1 text-sm text-slate-600">Tap an agent to see the apartment and their WhatsApp number.</p>
            <div className="mt-4 flex flex-col gap-3">
              {contacts.map((c) => (
                <div key={c.apartment_id}>
                <Link
                  href={`/vacant/${c.apartment_id}`}
                  className="group flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-card transition hover:border-brand-300 hover:bg-slate-50"
                >
                  <Avatar src={c.agent_photo} name={c.agent_name} size={52} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-slate-900">
                      Agent {c.agent_name}
                      {c.agent_id_verified ? " · 🪪 ID verified" : ""}
                    </p>
                    <p className="truncate text-sm text-slate-600">
                      {GROUP_TYPE_LABELS[c.apartment_type] ?? c.apartment_type} in {groupPlace(c.state, c.area)} ·{" "}
                      {naira(c.yearly_rent)} a year
                    </p>
                    <p className="text-sm text-slate-600">
                      {c.whatsapp
                        ? `WhatsApp ${prettyPhone(c.whatsapp)}`
                        : c.refunded
                          ? "You took your point back, so the number is hidden."
                          : "This agent is no longer available."}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-bold text-brand-700 group-hover:underline">Open →</span>
                </Link>
                <ClaimRefund
                  contactId={c.contact_id}
                  replied={!!c.replied_at}
                  refunded={c.refunded}
                  took={c.outcome === "rented_to_group"}
                  canClaim={c.can_claim}
                  daysLeft={c.days_left}
                  solo={solo}
                />
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
