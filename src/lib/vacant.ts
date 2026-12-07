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
