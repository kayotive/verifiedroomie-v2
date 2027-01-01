import { createClient } from "@/lib/supabase/server";
import { inactiveCutoffISO } from "@/lib/inactivity";
import RoommateSlides, { type SlidePerson } from "./RoommateSlides";

type Row = {
  id: string;
  full_name: string;
  gender: string | null;
  birth_year: number | null;
  occupation: string | null;
  smoking: string | null;
  avatar_url: string | null;
  bio: string | null;
  roomie_gender_preference: string | null;
  looking_state: string | null;
  looking_area: string | null;
  last_active_at: string | null;
  created_at: string;
};

/**
 * A strip on the owner's dashboard: a few seekers, sliding one after another, so an owner sees at a glance that
 * people are looking. It follows the same rules as the People page (active, not paused or hidden, nobody blocked or
 * declined, photo not flagged) and never shows the apartment type a seeker wants.
 */
export default async function OwnerSeekerRail() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: me }, { data: myListing }] = await Promise.all([
    supabase.from("profiles").select("user_type, connect_points, gender, roomie_gender_preference").eq("id", user.id).single(),
    supabase.from("listings").select("area").eq("owner_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (me?.user_type !== "owner") return null;

  // Leave out anyone blocked, anyone who declined (either way), and anyone already linked with or waiting on this owner
  const [{ data: hiddenData }, { data: declinedData }, { data: connRows }] = await Promise.all([
    supabase.rpc("hidden_user_ids"),
    supabase.rpc("declined_user_ids"),
    supabase
      .from("connections")
      .select("requester_id, receiver_id")
      .or(`requester_id.eq.${user.id},receiver_id.eq.${user.id}`)
      .in("status", ["accepted", "pending"]),
  ]);
  const hidden = new Set<string>([...((hiddenData ?? []) as string[]), ...((declinedData ?? []) as string[])]);
  for (const r of connRows ?? []) hidden.add((r.requester_id === user.id ? r.receiver_id : r.requester_id) as string);

  const base = supabase
    .from("profiles")
    .select(
      "id, full_name, gender, birth_year, occupation, smoking, avatar_url, bio, roomie_gender_preference, looking_state, looking_area, last_active_at, created_at",
      { count: "exact" }
    )
    .eq("user_type", "seeker")
    .eq("is_suspended", false)
    .eq("is_paused", false)
    .eq("is_admin", false)
    .gte("last_active_at", inactiveCutoffISO())
    .neq("photo_status", "flagged")
    .not("avatar_url", "is", null);
  // The filters below are added one by one; the query type is kept loose so TypeScript does not overwork
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let query: any = base;

  // The housemate gender the owner accepts, and the owner's own gender against the seeker's wish
  const wants = me.roomie_gender_preference === "male" || me.roomie_gender_preference === "female" ? me.roomie_gender_preference : null;
  if (wants) query = query.eq("gender", wants);
  const mine = me.gender === "male" || me.gender === "female" ? me.gender : null;
  if (mine) query = query.or(`roomie_gender_preference.in.(${mine},any),roomie_gender_preference.is.null`);
  if (hidden.size > 0) query = query.not("id", "in", `(${Array.from(hidden).join(",")})`);

  const { data, count } = await query.order("created_at", { ascending: false }).limit(40);
  const rows = (data ?? []) as Row[];
  if (rows.length === 0) return null;

  // Seekers looking near the owner's apartment first
  const where = String(myListing?.area ?? "").toLowerCase();
  const near = (r: Row) =>
    !!where &&
    ((r.looking_area && where.includes(r.looking_area.toLowerCase())) || (r.looking_state && where.includes(r.looking_state.toLowerCase())));
  const ordered = [...rows].sort((a, b) => Number(near(b)) - Number(near(a)));

  const year = new Date().getFullYear();
  const people: SlidePerson[] = ordered.slice(0, 8).map((r) => ({
    user_id: r.id,
    first_name: (r.full_name ?? "").split(" ")[0] || "Member",
    age: r.birth_year ? year - r.birth_year : null,
    gender: r.gender,
    occupation: r.occupation,
    smoking: r.smoking,
    bio: r.bio,
    last_active_at: r.last_active_at,
    created_at: r.created_at,
    avatar_url: r.avatar_url,
    looking_state: r.looking_state,
    looking_area: r.looking_area,
  }));

  return (
    <RoommateSlides
      variant="owner"
      people={people}
      points={Number(me.connect_points ?? 0)}
      total={count ?? rows.length}
      needsListing={!myListing}
    />
  );
}
