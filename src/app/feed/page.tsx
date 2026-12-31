import Link from "next/link";
import { inactiveCutoffISO } from "@/lib/inactivity";
import PointsChip from "@/components/PointsChip";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SearchFilters from "@/components/SearchFilters";
import SaveButton from "@/components/SaveButton";
import ShowProfileButton from "./ShowProfileButton";
import GroupsRail from "@/components/GroupsRail";
import RoommateRail from "@/components/RoommateRail";
import SeekerTabs from "@/components/SeekerTabs";
import { HowToBanner } from "@/components/HowToVideo";
import CardConnect from "@/components/CardConnect";
import { Avatar, EmptyState, SortTabs, ActivityBadge, isNew, timeAgo } from "@/components/ui";
import {
  HomeIcon,
  MapPinIcon,
  SearchIcon,
  ShieldCheckIcon,
} from "@/components/icons";
import { LOCATIONS, areaText, lookingText } from "@/lib/locations";

const PAGE_SIZE = 12;

const typeLabels: Record<string, string> = {
  self_contained: "Self-contained",
  "1_bedroom": "1 Bedroom",
  "2_bedroom": "2 Bedroom",
  "3_bedroom": "3 Bedroom",
  other: "Other",
};
const genderLabels: Record<string, string> = {
  male: "Male",
  female: "Female",
  other: "Other",
};
const occupationLabels: Record<string, string> = {
  student: "Student",
  nysc_corper: "NYSC Corper",
  professional: "Professional",
  other: "Other",
};
const prefLabels: Record<string, string> = { male: "Male roomie", female: "Female roomie", any: "Any gender" };
const sortOptions = [
  { value: "recent", label: "Most recent" },
  { value: "active", label: "Recently active" },
  { value: "oldest", label: "Oldest first" },
];

type Media = { path: string; category: string | null; kind: string };
type FeedListing = {
  id: string;
  owner_id: string;
  apartment_type: string | null;
  area: string | null;
  place_name: string | null;
  contribution_amount: number | null;
  move_in_date: string | null;
  apartment_verified: boolean;
  created_at: string;
  last_active_at: string | null;
  profiles: {
    full_name: string;
    gender: string | null;
    birth_year: number | null;
    occupation: string | null;
    avatar_url: string | null;
    bio: string | null;
    roomie_gender_preference: string | null;
    id_verified: boolean;
    phone_verified: boolean;
  };
  listing_media: Media[];
};

function moveInLabel(date: string | null) {
  if (!date) return null;
  const d = new Date(date);
  if (d.getTime() <= Date.now()) return "Available now";
  return `Available from ${d.toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })}`;
}

export default async function FeedPage({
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
    .select("user_type, connect_points, is_paused, looking_state, looking_area")
    .eq("id", user.id)
    .single();
  if (!me?.user_type) redirect("/onboarding");
  if (me.user_type === "owner") redirect("/dashboard");
  if (me.user_type === "agent") redirect("/agent");

  const { count: pending } = await supabase
    .from("connections")
    .select("id", { count: "exact", head: true })
    .eq("receiver_id", user.id)
    .eq("status", "pending");

  // Search: a state first, then (optionally) an area in that state
  const loc = LOCATIONS.find((l) => l.state === sp.state);
  const state = loc ? loc.state : "";
  const area = loc && loc.areas.includes(sp.area ?? "") ? (sp.area as string) : "";
  const sort = sortOptions.some((o) => o.value === sp.sort) ? (sp.sort as string) : "recent";
  // Two separate gender filters: the owner's own gender, and the roomie gender the room accepts
  const hostGender = sp.is === "male" || sp.is === "female" ? sp.is : "";
  const acceptsGender = sp.pref === "male" || sp.pref === "female" ? sp.pref : "";
  const type = typeLabels[sp.type ?? ""] ? (sp.type as string) : "";
  const page = Math.max(1, parseInt(sp.page ?? "1") || 1);
  const from = (page - 1) * PAGE_SIZE;
  const year = new Date().getFullYear();
  const staleCutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  // Listings to leave out: ones where a request was declined (either way), and, if the box is
  // ticked, ones this seeker is already connected with.
  const hideConnected = sp.hideConnected === "1";
  const { data: relRows } = await supabase
    .from("connections")
    .select("listing_id, status")
    .in("status", ["rejected", "accepted"])
    .or(`requester_id.eq.${user.id},receiver_id.eq.${user.id}`);
  const leaveOutIds = Array.from(
    new Set(
      (relRows ?? [])
        .filter((r) => r.status === "rejected" || hideConnected)
        .map((r) => r.listing_id as string)
    )
  );

  // Owners who declined this seeker, or whose invitation this seeker declined, stay hidden for good
  const { data: declinedData } = await supabase.rpc("declined_user_ids");
  const declinedOwners = (declinedData ?? []) as string[];

  let query = supabase
    .from("listings")
    .select(
      `id, owner_id, apartment_type, area, place_name, contribution_amount, move_in_date, apartment_verified, created_at, last_active_at,
       profiles!inner(full_name, gender, birth_year, occupation, avatar_url, bio, roomie_gender_preference, id_verified, phone_verified),
       listing_media(path, category, kind)`,
      { count: "exact" }
    )
    .eq("status", "published")
    .eq("room_available", true)
    .eq("profiles.is_admin", false)
    .gte("profiles.last_active_at", inactiveCutoffISO())
    .gte("last_confirmed_at", staleCutoff);

  if (leaveOutIds.length > 0) query = query.not("id", "in", `(${leaveOutIds.join(",")})`);
  if (declinedOwners.length > 0) query = query.not("owner_id", "in", `(${declinedOwners.join(",")})`);

  if (loc) query = query.eq("state", loc.state);
  if (loc && area) query = query.eq("area", areaText(loc, area));

  // Rooms accepting that gender (or any), and/or the owner's own gender
  if (acceptsGender) {
    query = query.in("profiles.roomie_gender_preference", [acceptsGender, "any"]);
  }
  if (hostGender) {
    query = query.eq("profiles.gender", hostGender);
  }
  // Apartment type
  if (type) query = query.eq("apartment_type", type);

  // Sorting uses real timestamps from the database
  if (sort === "oldest") {
    query = query.order("created_at", { ascending: true });
  } else if (sort === "active") {
    query = query
      .order("last_active_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false });
  } else {
    query = query.order("created_at", { ascending: false });
  }

  const { data, error, count } = await query.range(from, from + PAGE_SIZE - 1);
  const listings = (data ?? []) as unknown as FeedListing[];

  const { data: savedRows } = await supabase
    .from("saved_listings")
    .select("listing_id")
    .eq("user_id", user.id);
  const savedIds = new Set((savedRows ?? []).map((r) => r.listing_id as string));

  // Listings where the owner has already accepted this seeker
  const { data: acceptedRows } = await supabase
    .from("connections")
    .select("listing_id")
    .eq("status", "accepted");
  const connectedListingIds = new Set(
    (acceptedRows ?? []).map((r) => r.listing_id as string)
  );

  // Listings where a request is still waiting: one this seeker sent, or one an owner sent to them
  const { data: pendingRows } = await supabase
    .from("connections")
    .select("listing_id, requester_id")
    .eq("status", "pending")
    .or(`requester_id.eq.${user.id},receiver_id.eq.${user.id}`);
  const sentListingIds = new Set<string>();
  const receivedListingIds = new Set<string>();
  for (const r of pendingRows ?? []) {
    (r.requester_id === user.id ? sentListingIds : receivedListingIds).add(r.listing_id as string);
  }

  const total = count ?? listings.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = !!(loc || hostGender || acceptsGender || type || hideConnected);
  const where = loc ? lookingText(state, area || null) : "";
  const summary = [
    where ? `in ${where}` : "",
    acceptsGender ? `owners accepting ${acceptsGender} roomies` : "",
    hostGender ? `owner is ${hostGender === "male" ? "a man" : "a woman"}` : "",
    type ? typeLabels[type] : "",
  ]
    .filter(Boolean)
    .join(" · ");

  // Seeker reminder: where they said they want a roomie who already has an apartment
  const seekerPlace = me.looking_state
    ? me.looking_area || /^(anywhere|all|any)\b/i.test(lookingText(me.looking_state, null))
      ? lookingText(me.looking_state, me.looking_area)
      : `anywhere in ${lookingText(me.looking_state, null)}`
    : "";

  function hrefWith(overrides: { page?: number; sort?: string }) {
    const params = new URLSearchParams();
    if (state) params.set("state", state);
    if (area) params.set("area", area);
    if (hostGender) params.set("is", hostGender);
    if (acceptsGender) params.set("pref", acceptsGender);
    if (type) params.set("type", type);
    if (hideConnected) params.set("hideConnected", "1");
    const nextSort = overrides.sort ?? sort;
    if (nextSort !== "recent") params.set("sort", nextSort);
    if (overrides.page && overrides.page > 1) params.set("page", String(overrides.page));
    const qs = params.toString();
    return qs ? `/feed?${qs}` : "/feed";
  }

  return (
    <main>
      {me.is_paused && (
        <div className="border-b border-amber-200 bg-amber-50">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-8">
            <p className="text-sm font-medium text-amber-900">
              🔒 Your profile is hidden from owners.
            </p>
            <ShowProfileButton />
          </div>
        </div>
      )}

      <section className="border-b border-slate-100 bg-linear-to-b from-brand-50 to-white">
        <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                Find your room
              </h1>
              <p className="mt-1 text-slate-600">
                Verified owners with space to share. Pick a city or town, then an area, to see rooms near
                you.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <PointsChip points={me.connect_points} />
              {!!pending && (
                <Link
                  href="/requests"
                  className="inline-flex items-center rounded-full bg-brand-600 px-4 py-2 font-semibold text-white shadow-sm transition hover:bg-brand-700"
                >
                  {pending} new request{pending === 1 ? "" : "s"}
                </Link>
              )}
            </div>
          </div>

          <HowToBanner className="mb-4" />

          <SeekerTabs active="listings" />

          <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {[
              { href: "/requests", label: "My requests", badge: pending },
              { href: "/saved", label: "Saved" },
              { href: "/profile", label: "My profile" },
              { href: "/points", label: "Buy points" },
            ].map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 transition hover:bg-brand-50 hover:text-brand-700"
              >
                {l.label}
                {!!l.badge && (
                  <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-bold leading-none text-white">
                    {l.badge}
                  </span>
                )}
              </Link>
            ))}
          </div>

          {seekerPlace && (
            <div className="vr-rise mt-5 flex items-start gap-3 rounded-xl bg-brand-600 px-4 py-3 text-sm font-medium leading-snug text-white shadow-sm sm:items-center sm:text-[15px]">
              <span aria-hidden="true" className="shrink-0 text-base leading-snug">📍</span>
              <p>
                You are looking for a roomie who already has an apartment in{" "}
                <strong className="font-extrabold">{seekerPlace}</strong>. You can change this anytime from
                your profile.
              </p>
            </div>
          )}

          <div className="mt-6">
            <SearchFilters
              mode="feed"
              action="/feed"
              state={state}
              area={area}
              isGender={hostGender}
              prefGender={acceptsGender}
              type={type}
              sort={sort}
              hideConnected={hideConnected}
            />
            {!loc && me.looking_state && (
  <p className="mt-3 text-sm">
    <Link
      href={`/feed?state=${encodeURIComponent(me.looking_state)}${
        me.looking_area ? `&area=${encodeURIComponent(me.looking_area)}` : ""
      }${hostGender ? `&is=${hostGender}` : ""}${acceptsGender ? `&pref=${acceptsGender}` : ""}${type ? `&type=${type}` : ""}`}
      className="font-semibold text-brand-700 hover:text-brand-800"
    >
      📍 Show owners&apos; apartments in{" "}
      {me.looking_area || /^(anywhere|all|any)\b/i.test(lookingText(me.looking_state, null))
        ? lookingText(me.looking_state, me.looking_area)
        : `anywhere in ${lookingText(me.looking_state, null)}`}
    </Link>
  </p>
)}
          </div>
        </div>
      </section>

      <RoommateRail />
      <GroupsRail />

      <section className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        {error ? (
          <p className="rounded-2xl bg-red-50 p-4 text-sm text-red-700">
            Something went wrong loading apartments: {error.message}
          </p>
        ) : (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-medium text-slate-600">
                {filtered
                  ? `${total} apartment${total === 1 ? "" : "s"} match your search${summary ? ` (${summary})` : ""}`
                  : total === 1
                    ? "1 owner's apartment available right now"
                    : `${total} owners' apartments available right now`}
              </p>
              <SortTabs
                options={sortOptions}
                current={sort}
                hrefFor={(value) => hrefWith({ sort: value })}
              />
            </div>

            {listings.length === 0 ? (
              <EmptyState
                icon={SearchIcon}
                title="No apartments match yet"
                action={
                  filtered ? (
                    <Link
                      href="/feed"
                      className="rounded-xl bg-brand-600 px-5 py-3 font-semibold text-white transition hover:bg-brand-700"
                    >
                      Clear search
                    </Link>
                  ) : undefined
                }
              >
                {filtered
                  ? "Try another area or gender, or choose Anywhere to see the whole city or town."
                  : "New rooms are added all the time. Check back soon."}
              </EmptyState>
            ) : (
              <ul className="vr-rise grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {listings.map((l) => {
                  const photos = l.listing_media.filter((m) => m.kind === "photo" && m.category !== "owner_in_room");
                  const cover =
                    photos.find((m) => m.category === "living_room") ?? photos[0];
                  const coverUrl = cover
                    ? supabase.storage.from("listing-media").getPublicUrl(cover.path).data
                        .publicUrl
                    : null;
                  const p = l.profiles;
                  const age = p.birth_year ? year - p.birth_year : null;
                  const firstName = p.full_name.split(" ")[0] || "Owner";
                  const moveIn = moveInLabel(l.move_in_date);
                  const canConnect =
                    !me.is_paused &&
                    !connectedListingIds.has(l.id) &&
                    !sentListingIds.has(l.id) &&
                    !receivedListingIds.has(l.id);

                  return (
                    <li key={l.id} className="relative">
                      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 aspect-[4/3]">
                        {!connectedListingIds.has(l.id) && sentListingIds.has(l.id) && (
                          <span className="absolute bottom-3 left-3 rounded-md bg-white px-2.5 py-1 text-xs font-bold text-slate-800 shadow-md">
                            Request sent
                          </span>
                        )}
                        {!connectedListingIds.has(l.id) && !sentListingIds.has(l.id) && receivedListingIds.has(l.id) && (
                          <span className="absolute bottom-3 left-3 rounded-md bg-amber-300 px-2.5 py-1 text-xs font-bold text-amber-950 shadow-md">
                            Wants to connect
                          </span>
                        )}
                        {connectedListingIds.has(l.id) ? (
                          <span className="absolute bottom-3 right-3 rounded-md bg-green-600 px-2.5 py-1 text-xs font-bold text-white shadow-md">
                            Connected ✓
                          </span>
                        ) : (
                          <div className="pointer-events-auto absolute bottom-3 right-3">
                            <SaveButton
                              listingId={l.id}
                              userId={user.id}
                              initialSaved={savedIds.has(l.id)}
                            />
                          </div>
                        )}
                      </div>
                      <Link
                        href={`/listings/${l.id}`}
                        className="group flex h-full flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white transition duration-200 hover:-translate-y-1 hover:border-brand-200 hover:shadow-card"
                      >
                        <div className="relative aspect-[4/3] overflow-hidden bg-slate-100">
                          {coverUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={coverUrl}
                              alt="Apartment"
                              className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center bg-linear-to-br from-brand-50 to-brand-100 text-brand-300">
                              <HomeIcon className="h-12 w-12" />
                            </div>
                          )}
                          {isNew(l.created_at) && (
                            <span className="absolute left-3 top-3 rounded-md bg-amber-300 px-2.5 py-1 text-xs font-bold text-amber-950 shadow-md">
                              New apartment
                            </span>
                          )}
                          <span className="absolute right-3 top-3 rounded-md bg-brand-600 px-2.5 py-1 text-xs font-bold text-white shadow-md">
                            {typeLabels[l.apartment_type ?? "other"]}
                          </span>
                        </div>

                        <div className={`flex flex-1 flex-col p-5 ${canConnect ? "pb-[4.75rem]" : ""}`}>
                          <p className="text-xl font-extrabold text-slate-900">
                            ₦{l.contribution_amount?.toLocaleString("en-NG")}
                            <span className="ml-1 text-sm font-medium text-slate-500">/ year</span>
                          </p>
                          <p className="mt-1 flex items-center gap-1.5 text-slate-700">
                            <MapPinIcon className="h-4 w-4 shrink-0 text-brand-600" />
                            <span className="truncate">{l.area}</span>
                          </p>
                          <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500">
                            <span>{moveIn}</span>
                            <ActivityBadge iso={l.last_active_at} />
                          </div>

                          <div className="mt-4 flex items-center gap-3 border-t border-slate-100 pt-4">
                            <Avatar src={p.avatar_url} name={p.full_name} size={40} />
                            <div className="min-w-0">
                              <p className="break-words text-sm font-semibold leading-snug text-slate-900">
                                {firstName}
                                {age ? `, ${age}` : ""}
                                {p.gender ? ` · ${genderLabels[p.gender]}` : ""}
                              </p>
                              <span className="mt-0.5 inline-flex items-center rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">
                                Owner
                              </span>
                              <p className="mt-0.5 truncate text-xs text-slate-500">
                                {p.occupation ? `${occupationLabels[p.occupation]} · ` : ""}
                                Posted {timeAgo(l.created_at)}
                              </p>
                            </div>
                          </div>

                          <p className="mt-3 text-xs font-semibold text-brand-700">
                            Accepting: {prefLabels[p.roomie_gender_preference ?? "any"]}
                          </p>
                          <p className="mt-0.5 text-xs font-semibold text-slate-700">I already have an apartment</p>
                          {p.bio && (
                            <p className="mt-3 line-clamp-3 whitespace-pre-line text-sm text-slate-600">
                              {p.bio}
                            </p>
                          )}

                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {p.id_verified && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700">
                                <ShieldCheckIcon className="h-3.5 w-3.5" /> ID verified
                              </span>
                            )}
                            {l.apartment_verified && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700">
                                <HomeIcon className="h-3.5 w-3.5" /> Apartment verified
                              </span>
                            )}
                            {!p.id_verified && !l.apartment_verified && (
                              <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">
                                Email verified
                              </span>
                            )}
                          </div>

                          <span className="mt-4 text-sm font-semibold text-brand-700 transition group-hover:translate-x-0.5">
                            View details →
                          </span>
                        </div>
                      </Link>
                      {canConnect && (
                          <div className="absolute inset-x-5 bottom-5 z-20">
                            <CardConnect
                              receiverId={l.owner_id}
                              listingId={l.id}
                              points={me.connect_points ?? 0}
                              name={firstName}
                              avatarUrl={p.avatar_url}
                              summary={`${typeLabels[l.apartment_type ?? "other"]} in ${l.area}, ₦${l.contribution_amount?.toLocaleString("en-NG")} a year`}
                            />
                          </div>
                        )}
                    </li>
                  );
                })}
              </ul>
            )}

            {totalPages > 1 && (
              <nav className="mt-10 flex items-center justify-between" aria-label="Pages">
                {page > 1 ? (
                  <Link
                    href={hrefWith({ page: page - 1 })}
                    className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-brand-300 hover:text-brand-700"
                  >
                    ← Previous
                  </Link>
                ) : (
                  <span />
                )}
                <span className="text-sm text-slate-500">
                  Page {page} of {totalPages}
                </span>
                {page < totalPages ? (
                  <Link
                    href={hrefWith({ page: page + 1 })}
                    className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-brand-300 hover:text-brand-700"
                  >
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