export const TYPE_OPTIONS = [
  { value: "self_contained", label: "Self-contained" },
  { value: "1_bedroom", label: "1 Bedroom" },
  { value: "2_bedroom", label: "2 Bedroom" },
  { value: "3_bedroom", label: "3 Bedroom" },
  { value: "other", label: "Other" },
];

// "2 Bedroom, Self-contained" for a seeker's chosen types (empty list = any type). Shown to other seekers only, never to owners.
export function typesText(values: string[] | null | undefined) {
  const list = (values ?? []).map((v) => TYPE_OPTIONS.find((o) => o.value === v)?.label).filter(Boolean) as string[];
  return list.length ? list.join(", ") : "Any type";
}
