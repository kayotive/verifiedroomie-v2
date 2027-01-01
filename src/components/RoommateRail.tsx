import { createClient } from "@/lib/supabase/server";
import RoommateSlides, { type SlidePerson } from "./RoommateSlides";

/**
 * A strip on the seeker's main page: a few other seekers, sliding one after another, to remind people they can
 * rent together. It only appears for a seeker who has not sent a roommate request yet and is not in a group,
 * and only shows seekers who are visible to other seekers (the same people "Find roommates" shows).
 */
export default async function RoommateRail() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: me }, { count: sent }, { data: myGroupId }] = await Promise.all([
    supabase.from("profiles").select("user_type, roomie_gender_preference, connect_points").eq("id", user.id).single(),
    supabase.from("roommate_requests").select("id", { count: "exact", head: true }).eq("requester_id", user.id),
    supabase.rpc("my_group_id"),
  ]);
  if (me?.user_type !== "seeker" || (sent ?? 0) > 0 || myGroupId) return null;

  // Someone who wants a male or female roommate sees that gender first; otherwise everyone
  const pref = me.roomie_gender_preference === "male" || me.roomie_gender_preference === "female" ? me.roomie_gender_preference : null;
  const { data: res } = await supabase.rpc("list_roommates", {
    p_state: null,
    p_area: null,
    p_gender: pref,
    p_limit: 8,
    p_offset: 0,
  });
  const people = ((res as { people?: (SlidePerson & { relation: string | null })[] } | null)?.people ?? []).filter(
    (p) => !p.relation && p.avatar_url
  );
  if (people.length === 0) return null;

  return <RoommateSlides people={people.slice(0, 8)} points={Number(me.connect_points ?? 0)} total={Number((res as { total?: number } | null)?.total ?? 0)} />;
}
