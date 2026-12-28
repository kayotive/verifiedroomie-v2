import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import PointsChip from "@/components/PointsChip";
import SeekerTabs from "@/components/SeekerTabs";
import MarketFilters from "@/components/MarketFilters";
import VisibleToSeekers from "@/components/VisibleToSeekers";
import RoommateConnectButton from "@/components/RoommateConnectButton";
import { Avatar, EmptyState, Pill, ActivityBadge } from "@/components/ui";
import { UsersIcon } from "@/components/icons";
import { LOCATIONS, lookingText } from "@/lib/locations";
import { typesText } from "@/lib/apartmentTypes";

const PAGE_SIZE = 12;
const occupationLabels: Record<string, string> = {
  student: "Student",
  nysc_corper: "NYSC Corper",
  professional: "Professional",
  other: "Other",
};
const smokingLabels: Record<string, string> = { non_smoker: "Non-smoker", smoker: "Smoker" };
const genderLabels: Record<string, string> = { male: "Male", female: "Female", other: "Other" };

type Person = {
  user_id: string;
  first_name: string;
  age: number | null;
  gender: string | null;
  occupation: string | null;
  smoking: string | null;
  avatar_url: string | null;
  bio: string | null;
  looking_state: string | null;
  looking_area: string | null;
  looking_types?: string[] | null;
  last_active_at: string | null;
  relation: "sent" | "received" | "connected" | null;
};

/** Seekers browsing other seekers (men and women). Anyone who switched "Show me to other seekers" off is left out. */
export default async function RoommatesPage({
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
  if (me.user_type === "owner") redirect("/people");
  if (me.user_type === "agent") redirect("/agent");

  const loc = LOCATIONS.find((l) => l.state === sp.state);
  const state = loc ? loc.state : "";
  const area = loc && loc.areas.includes(sp.area ?? "") ? (sp.area as string) : "";
  const gender = sp.gender === "male" || sp.gender === "female" ? sp.gender : "";
  const page = Math.max(1, parseInt(sp.page ?? "1") || 1);

  const [{ data: visible }, { data: res }, { data: waitingCount }] = await Promise.all([
    supabase.rpc("my_visible_to_seekers"),
    supabase.rpc("list_roommates", {
      p_state: state || null,
      p_area: area || null,
      p_gender: gender || null,
      p_limit: PAGE_SIZE,
      p_offset: (page - 1) * PAGE_SIZE,
    }),
    supabase.rpc("my_roommate_pending_count"),
  ]);
  const isOn = visible === true;
  const people = ((res as { people?: Person[] } | null)?.people ?? []) as Person[];
  const total = Number((res as { total?: number } | null)?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const waiting = Number(waitingCount ?? 0);
  const where = loc ? lookingText(state, area || null) : "";

  const params = new URLSearchParams();
  if (state) params.set("state", state);
  if (area) params.set("area", area);
  if (gender) params.set("gender", gender);
  const href = (p: number) => {
    const q = new URLSearchParams(params);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `/roommates?${s}` : "/roommates";
  };

  return (
    <main>
      <section className="border-b border-slate-100 bg-linear-to-b from-brand-50 to-white">
        <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">Find a roommate</h1>
              <p className="mt-1 max-w-2xl text-slate-600">
                Other seekers who also want to share. Connect with one, find a place together, or start a
                group. Sending a request costs 1 Connect Point and comes back if it is not answered in 3 days.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <PointsChip points={me.connect_points} />
              <Link
                href="/requests"
                className="inline-flex items-center rounded-full bg-white px-4 py-2 font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-brand-50"
              >
                My roommate requests
                {waiting > 0 && (
                  <span className="ml-2 rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-bold leading-none text-white">
                    {waiting}
                  </span>
                )}
              </Link>
            </div>
          </div>

          <SeekerTabs active="roommates" waiting={waiting} />

          <div className="mt-5">
            <VisibleToSeekers initial={isOn} />
          </div>

          <div className="mt-5">
            <MarketFilters
              state={state}
              area={area}
              action="/roommates"
              showType={false}
              showGender
              gender={gender}
              
            />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        {people.length === 0 ? (
          <EmptyState icon={UsersIcon} title="No seekers to show yet">
            No other seekers {where ? `are showing in ${where}` : "are showing here"} yet. Try a wider area, or check
            back soon. You can also start a group from the Groups page.
          </EmptyState>
        ) : (
          <>
            <p className="mb-4 text-sm text-slate-600">
              {total} seeker{total === 1 ? "" : "s"}
              {where ? ` looking in ${where}` : ""}
            </p>
            <ul className="vr-rise grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {people.map((p) => (
                <li key={p.user_id} className="flex flex-col rounded-3xl border border-slate-200 bg-white p-6">
                  <div className="flex items-start gap-4">
                    <div className="flex w-[88px] shrink-0 flex-col items-center gap-2">
                      <Avatar src={p.avatar_url} name={p.first_name} size={72} className="ring-4 ring-brand-50" />
                      <ActivityBadge iso={p.last_active_at} stacked className="text-sm text-slate-500" />
                    </div>
                    <div className="min-w-0">
                      <p className="break-words text-lg font-bold leading-tight text-slate-900">{p.first_name || "Member"}</p>
                      <p className="mt-1 text-sm text-slate-600">
                        {[
                          p.age ? `${p.age} yrs` : null,
                          p.gender ? genderLabels[p.gender] : null,
                          p.occupation ? occupationLabels[p.occupation] : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {p.smoking && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <Pill>{smokingLabels[p.smoking]}</Pill>
                        </div>
                      )}
                    </div>
                  </div>
                  {p.looking_state && (
                    <p className="mt-3 text-xs font-semibold text-brand-700">
                      📍 Looking in: {lookingText(p.looking_state, p.looking_area)}
                    </p>
                  )}
                  <p className="mt-1 text-xs font-semibold text-slate-700">
                    🏢 Apartment type: {typesText(p.looking_types)}
                  </p>
                  <p className="mt-3 line-clamp-4 flex-1 text-sm leading-relaxed text-slate-600">
                    {p.bio || "This member hasn't written a bio yet."}
                  </p>
                  <div className="mt-4">
                    {p.relation === "connected" ? (
                      <Link
                        href="/requests"
                        className="block rounded-xl bg-green-600 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-green-700"
                      >
                        Connected ✓ See contact
                      </Link>
                    ) : p.relation === "sent" ? (
                      <p className="rounded-xl bg-slate-100 px-4 py-2.5 text-center text-sm font-semibold text-slate-700">
                        Request sent
                      </p>
                    ) : p.relation === "received" ? (
                      <Link
                        href="/requests"
                        className="block rounded-xl bg-amber-100 px-4 py-2.5 text-center text-sm font-semibold text-amber-900 hover:bg-amber-200"
                      >
                        Wants to connect. Answer →
                      </Link>
                    ) : (
                      <RoommateConnectButton
                        receiverId={p.user_id}
                        points={Number(me.connect_points ?? 0)}
                        name={p.first_name || "this person"}
                        avatarUrl={p.avatar_url}
                        summary={[p.age ? `${p.age} yrs` : null, p.occupation ? occupationLabels[p.occupation] : null].filter(Boolean).join(" · ")}
                      />
                    )}
                  </div>
                </li>
              ))}
            </ul>

            {totalPages > 1 && (
              <nav className="mt-8 flex items-center justify-center gap-3 text-sm font-semibold">
                {page > 1 && (
                  <Link href={href(page - 1)} className="rounded-xl bg-white px-4 py-2 ring-1 ring-slate-200 hover:bg-slate-50">
                    Previous
                  </Link>
                )}
                <span className="text-slate-600">
                  Page {page} of {totalPages}
                </span>
                {page < totalPages && (
                  <Link href={href(page + 1)} className="rounded-xl bg-white px-4 py-2 ring-1 ring-slate-200 hover:bg-slate-50">
                    Next
                  </Link>
                )}
              </nav>
            )}
          </>
        )}
      </section>
    </main>
  );
}
