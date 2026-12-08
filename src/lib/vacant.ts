// Looking Together, part 2: shared helpers for agents and vacant apartments.
export const VACANT_STATUS_LABELS: Record<string, string> = {
  draft: "Not finished",
  pending: "Waiting for approval",
  published: "Live",
  paused: "Paused",
  rented: "Rented",
  rejected: "Not approved",
};

/** WhatsApp link from a stored number like 2348031234567 */
export function waLink(digits: string, text?: string) {
  const base = `https://wa.me/${digits.replace(/\D/g, "")}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

/** 2348031234567 -> 0803 123 4567 */
export function prettyPhone(digits: string) {
  const d = digits.replace(/\D/g, "");
  if (d.startsWith("234") && d.length === 13) {
    const l = `0${d.slice(3)}`;
    return `${l.slice(0, 4)} ${l.slice(4, 7)} ${l.slice(7)}`;
  }
  return digits;
}

/** "bedroom_2" -> "Bedroom 2", "living_room" -> "Living room" */
export function photoLabel(category: string | null | undefined) {
  if (!category) return "Photo";
  const text = category.replace(/_/g, " ").replace(/\b(\w+) (\d)$/, "$1 $2");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export type Slot = { key: string; label: string; required: boolean };

// The photo boxes change with the apartment type. A living room, a bedroom, a bathroom and a kitchen
// are always asked for (a self-contained room has no living room). The extra rooms are optional.
export function slotsFor(type: string): Slot[] {
  if (!type) return [];
  const bed = (n: number, req: boolean): Slot => ({ key: `bedroom_${n}`, label: `Bedroom ${n}`, required: req });
  const bath = (n: number, req: boolean): Slot => ({ key: `bathroom_${n}`, label: `Bathroom or toilet ${n}`, required: req });
  const living: Slot = { key: "living_room", label: "Living room", required: true };
  const kitchen: Slot = { key: "kitchen", label: "Kitchen", required: true };
  const compound: Slot = { key: "compound", label: "Compound or outside", required: false };

  if (type === "self_contained") {
    return [
      { key: "bedroom_1", label: "The room", required: true },
      { key: "bathroom_1", label: "Bathroom or toilet", required: true },
      kitchen,
      { key: "living_room", label: "Sitting area (if there is one)", required: false },
      compound,
    ];
  }
  if (type === "1_bedroom") return [living, bed(1, true), bath(1, true), kitchen, compound];
  if (type === "2_bedroom") return [living, bed(1, true), bed(2, false), bath(1, true), bath(2, false), kitchen, compound];
  return [
    living,
    bed(1, true),
    bed(2, false),
    bed(3, false),
    bath(1, true),
    bath(2, false),
    bath(3, false),
    kitchen,
    compound,
  ];
}

/** Colour of a vacant apartment's status label: Live is green, Rented is red, waiting or stale is amber. */
export function vacantTone(status: string, stale = false): "live" | "red" | "amber" | "slate" {
  if (status === "rented") return "red";
  if (status === "published") return stale ? "amber" : "live";
  if (status === "pending" || status === "rejected") return "amber";
  return "slate";
}
