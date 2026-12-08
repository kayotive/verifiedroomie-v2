// Where to send someone back to after they pay. Only pages inside our own site are accepted,
// so nobody can use this to send people to another website.
export const RETURN_COOKIE = "vr_return";

export function safeReturnPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  if (v.length === 0 || v.length > 300) return null;
  if (!v.startsWith("/") || v.startsWith("//") || v.includes("\\")) return null;
  if (/[\u0000-\u001f]/.test(v)) return null;
  // Never send people back into the payment or sign-in pages or the API
  if (/^\/(payment|api|login|register|auth)(\/|\?|$)/.test(v)) return null;
  return v;
}
