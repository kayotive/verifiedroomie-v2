// "How did you hear about VerifiedRoomie?" answers. Keys must match the database function admin_signup_source.
export const HEARD_FROM: { value: string; label: string }[] = [
  { value: "tiktok", label: "TikTok" },
  { value: "instagram", label: "Instagram" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "facebook", label: "Facebook" },
  { value: "x", label: "X (Twitter)" },
  { value: "google", label: "Google search" },
  { value: "friend", label: "A friend or family" },
  { value: "flyer", label: "Flyer or poster" },
  { value: "other", label: "Somewhere else" },
];

export function heardFromLabel(v: string | null | undefined) {
  if (!v || v === "not_said") return "Did not say";
  return HEARD_FROM.find((h) => h.value === v)?.label ?? "Somewhere else";
}
