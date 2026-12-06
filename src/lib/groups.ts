// Looking Together: shared helpers for the groups pages.
// Groups are open in Abuja and the four Lagos hubs only. This list must match the
// public.group_areas table in the database.
import { LOCATIONS, stateLabel } from "@/lib/locations";

export const GROUP_STATE_KEYS = [
  "FCT",
  "Lagos Mainland",
  "Lagos Island and Lekki",
  "Ikorodu and Epe",
  "Ojo and Badagry",
];

export const GROUP_LOCATIONS = LOCATIONS.filter((l) => GROUP_STATE_KEYS.includes(l.state));

export const GROUP_TYPE_LABELS: Record<string, string> = {
  self_contained: "Self-contained",
  "1_bedroom": "1 Bedroom",
  "2_bedroom": "2 Bedroom",
  "3_bedroom": "3 Bedroom",
  other: "Other",
};

export const GROUP_STATUS_LABELS: Record<string, string> = {
  open: "Open",
  full: "Full",
  paused: "Paused",
  housed: "Housed",
  closed: "Closed",
};

export function naira(n: number | string | null | undefined) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "";
  return `₦${v.toLocaleString("en-NG")}`;
}

/** "Yaba, Lagos" or, with no area, "Lagos Mainland" / "Abuja (FCT)" */
export function groupPlace(state: string | null | undefined, area: string | null | undefined) {
  const loc = LOCATIONS.find((l) => l.state === state);
  if (!loc) return area || state || "";
  if (area) return `${area}, ${loc.display ?? loc.state}`;
  return stateLabel(loc);
}

/** Groups have no typed name. This is their name everywhere: "Yaba, Lagos · 2 Bedroom · Women's group of 3" */
export function groupLabel(g: {
  state: string;
  area: string | null;
  apartment_type: string;
  gender: string;
  people_needed: number;
}) {
  const who = g.gender === "female" ? "Women's" : g.gender === "male" ? "Men's" : "Mixed";
  return `${groupPlace(g.state, g.area)} · ${GROUP_TYPE_LABELS[g.apartment_type] ?? g.apartment_type} · ${who} group of ${g.people_needed}`;
}

export const genderWord: Record<string, string> = { male: "Male", female: "Female", other: "Other" };