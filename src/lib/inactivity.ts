// People who have not been active for this many days are left out of People, Roommates and the feed.
// Keep in step with the "90 days" in public.list_roommates() in the database.
export const INACTIVE_HIDE_DAYS = 90;

export function inactiveCutoffISO() {
  return new Date(Date.now() - INACTIVE_HIDE_DAYS * 24 * 60 * 60 * 1000).toISOString();
}
