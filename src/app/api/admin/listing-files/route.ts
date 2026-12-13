import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/payments";

// Called by the admin screen right after a listing was removed. Deletes that listing's photo and
// video files from storage. Only an admin may use it, and it never touches a file that another
// listing still uses.
export async function POST(request: Request) {
  let paths: string[] = [];
  try {
    const body = await request.json();
    if (Array.isArray(body.paths)) {
      paths = body.paths.filter((p: unknown): p is string => typeof p === "string" && p.length > 0 && !p.includes(".."));
    }
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (paths.length === 0) return NextResponse.json({ removed: 0 });
  paths = paths.slice(0, 60);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please log in." }, { status: 401 });
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) return NextResponse.json({ error: "Not allowed." }, { status: 403 });

  try {
    const admin = adminClient();
    const { data: stillUsed } = await admin.from("listing_media").select("path").in("path", paths);
    const keep = new Set((stillUsed ?? []).map((r: { path: string }) => r.path));
    const toRemove = paths.filter((p) => !keep.has(p));
    if (toRemove.length === 0) return NextResponse.json({ removed: 0 });
    const { error } = await admin.storage.from("listing-media").remove(toRemove);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ removed: toRemove.length });
  } catch {
    return NextResponse.json({ error: "Could not remove the files." }, { status: 500 });
  }
}
