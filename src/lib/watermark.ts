import type { SupabaseClient } from "@supabase/supabase-js";

/** The first name that goes on the faint mark of apartment photos. Empty if it cannot be read. */
export async function ownerFirstName(supabase: SupabaseClient, userId: string): Promise<string> {
  try {
    const { data } = await supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle();
    const first = String(data?.full_name ?? "").trim().split(/\s+/)[0] ?? "";
    return first.slice(0, 20);
  } catch {
    return "";
  }
}
