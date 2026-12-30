// Plain-words ages for the admin screens ("5 days ago", "3 weeks ago", "4 months ago").
// Days up to 13, weeks up to 8, then months, then years. No "1 month 1 day" clutter.

const DAY = 24 * 60 * 60 * 1000;

export function ageWords(iso: string, now = Date.now()): string {
  const days = Math.max(0, Math.floor((now - new Date(iso).getTime()) / DAY));
  if (days < 1) return "today";
  if (days < 2) return "yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) {
    const w = Math.floor(days / 7);
    return `${w} weeks ago`;
  }
  if (days < 365) {
    const m = Math.floor(days / 30.44);
    return `${m} month${m === 1 ? "" : "s"} ago`;
  }
  const y = Math.floor(days / 365);
  const m = Math.floor((days - y * 365) / 30.44);
  return `${y} year${y === 1 ? "" : "s"}${m > 0 ? ` ${m} month${m === 1 ? "" : "s"}` : ""} ago`;
}

/** "Joined 3 weeks ago" */
export function joinedLabel(iso: string): string {
  const w = ageWords(iso);
  return `Joined ${w}`;
}

/**
 * What an admin should read about the last visit when the normal "Active this week" badge shows nothing
 * (the person was last on more than 7 days ago). Returns null when the badge already covers it.
 */
export function lastSeenLabel(
  lastActive: string | null | undefined,
  joined: string,
  now = Date.now()
): { text: string; stale: boolean } | null {
  const last = lastActive ? new Date(lastActive).getTime() : null;
  if (last !== null && now - last < 7 * DAY) return null; // ActivityBadge covers the last 7 days
  const joinedMs = new Date(joined).getTime();
  if (last === null || last - joinedMs < 60 * 60 * 1000) {
    // Never seen again after the first visit
    if (now - joinedMs < 7 * DAY) return null;
    return { text: "Has not been back since joining", stale: now - joinedMs > 14 * DAY };
  }
  const days = Math.floor((now - last) / DAY);
  return { text: `Last active ${ageWords(lastActive as string, now)}`, stale: days >= 14 };
}
