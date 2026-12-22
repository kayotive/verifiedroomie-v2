// Simple "does this number or date make sense" checks shared by the forms.
export const RENT_MIN = 10000;
export const OWNER_RENT_MAX = 50_000_000;
export const APARTMENT_RENT_MAX = 1_000_000_000;

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Today's date as yyyy-mm-dd on the person's own clock. */
export const todayLocal = () => iso(new Date());

/** The latest date we accept for a move-in: two years from today. */
export function maxMoveInLocal() {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 2);
  return iso(d);
}

/** Returns a friendly message when the date is in the past or too far ahead, otherwise an empty string. */
export function moveInDateProblem(value: string) {
  if (!value) return "";
  if (value < todayLocal()) return "The move-in date cannot be in the past.";
  if (value > maxMoveInLocal()) return "The move-in date cannot be more than 2 years from today.";
  return "";
}

/** Returns a friendly message when the yearly rent is not a sensible whole number, otherwise an empty string. */
export function rentProblem(value: number, max: number) {
  if (!Number.isFinite(value) || value <= 0) return "Please enter the yearly rent in naira.";
  if (!Number.isInteger(value)) return "Please enter the rent as a whole number, with no decimals.";
  if (value < RENT_MIN) return `The yearly rent looks too low. Please enter at least ₦${RENT_MIN.toLocaleString("en-NG")}.`;
  if (value > max) return `The yearly rent looks too high. The most we accept is ₦${max.toLocaleString("en-NG")}.`;
  return "";
}
