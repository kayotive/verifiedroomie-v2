import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/payments";

// Adds the faint VerifiedRoomie mark to apartment photos that were uploaded before the mark existed.
// The admin page (/admin/watermark) draws the mark in the browser and sends the finished photo here.
// This route:  1) copies the untouched original into a PRIVATE backup bucket,
//              2) saves the marked photo under a new name,
//              3) points the photo row at the new file, and only then
//              4) removes the old public file.
// If any step fails nothing is lost: the original is still in the public folder or in the backup.
// Only an admin may use it.

export const maxDuration = 30;

const MEDIA = "listing-media";
const BACKUPS = "listing-originals";
const MAX_MARKED_BYTES = 4_000_000; // Vercel accepts about 4.5 MB per request
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TABLES = {
  // owners' apartments
  listing_media: { parent: "listings", fk: "listing_id", owner: "owner_id" },
  // agents' vacant apartments
  vacant_media: { parent: "vacant_apartments", fk: "apartment_id", owner: "agent_id" },
} as const;
type TableName = keyof typeof TABLES;

type Row = {
  id: string;
  path: string;
  kind: string;
  marked_at: string | null;
  original_path: string | null;
};

function isTable(t: unknown): t is TableName {
  return t === "listing_media" || t === "vacant_media";
}

async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please log in." }, { status: 401 });
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  return null;
}

function splitPath(path: string) {
  const slash = path.lastIndexOf("/");
  const dir = slash >= 0 ? path.slice(0, slash + 1) : "";
  const file = path.slice(slash + 1);
  const base = file.replace(/\.[^.]+$/, "") || "photo";
  return { dir, base };
}

function extFor(contentType: string) {
  if (contentType.includes("png")) return "png";
  if (contentType.includes("webp")) return "webp";
  return "jpg";
}

// Is this storage path still used by some photo row? (so a shared file is never removed by mistake)
async function stillUsed(admin: ReturnType<typeof adminClient>, path: string) {
  const [a, b] = await Promise.all([
    admin.from("listing_media").select("id", { count: "exact", head: true }).eq("path", path),
    admin.from("vacant_media").select("id", { count: "exact", head: true }).eq("path", path),
  ]);
  if (a.error || b.error) return true; // when unsure, keep the file
  return (a.count ?? 0) + (b.count ?? 0) > 0;
}

// GET ?mode=mark|restore&limit=10&exclude=id,id
// Returns how many photos are waiting, and the next few to work on.
export async function GET(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const url = new URL(request.url);
  const mode = url.searchParams.get("mode") === "restore" ? "restore" : "mark";
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 10, 1), 25);
  const exclude = (url.searchParams.get("exclude") ?? "")
    .split(",")
    .filter((x) => UUID.test(x))
    .slice(0, 300);

  try {
    const admin = adminClient();
    let waiting = 0;
    let backedUp = 0;
    const batch: { table: TableName; id: string; url: string; owner: string }[] = [];

    for (const table of Object.keys(TABLES) as TableName[]) {
      const cfg = TABLES[table];

      const w = await admin
        .from(table)
        .select("id", { count: "exact", head: true })
        .eq("kind", "photo")
        .is("marked_at", null);
      if (w.error) return NextResponse.json({ error: w.error.message }, { status: 500 });
      waiting += w.count ?? 0;

      const b = await admin
        .from(table)
        .select("id", { count: "exact", head: true })
        .not("original_path", "is", null);
      if (b.error) return NextResponse.json({ error: b.error.message }, { status: 500 });
      backedUp += b.count ?? 0;

      const room = limit - batch.length;
      if (room <= 0) continue;

      const picked = admin.from(table).select(`id, path, ${cfg.fk}`).eq("kind", "photo");
      const filtered = mode === "mark" ? picked.is("marked_at", null) : picked.not("original_path", "is", null);
      const q = (exclude.length > 0 ? filtered.not("id", "in", `(${exclude.join(",")})`) : filtered)
        .order("id")
        .limit(room);
      const { data, error } = await q;
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      const rows = (data ?? []) as unknown as Record<string, string>[];
      if (rows.length === 0) continue;

      // Owner's first name, for the mark
      const parentIds = Array.from(new Set(rows.map((r) => r[cfg.fk])));
      const parents = await admin.from(cfg.parent).select(`id, ${cfg.owner}`).in("id", parentIds);
      const ownerOf = new Map<string, string>();
      for (const p of (parents.data ?? []) as unknown as Record<string, string>[]) ownerOf.set(p.id, p[cfg.owner]);
      const ownerIds = Array.from(new Set(Array.from(ownerOf.values())));
      const profs = ownerIds.length
        ? await admin.from("profiles").select("id, full_name").in("id", ownerIds)
        : { data: [] as { id: string; full_name: string | null }[] };
      const nameOf = new Map<string, string>();
      for (const p of (profs.data ?? []) as { id: string; full_name: string | null }[]) {
        nameOf.set(p.id, String(p.full_name ?? "").trim().split(/\s+/)[0]?.slice(0, 20) ?? "");
      }

      for (const r of rows) {
        batch.push({
          table,
          id: r.id,
          url: admin.storage.from(MEDIA).getPublicUrl(r.path).data.publicUrl,
          owner: nameOf.get(ownerOf.get(r[cfg.fk]) ?? "") ?? "",
        });
      }
    }
    return NextResponse.json({ waiting, backedUp, batch });
  } catch {
    return NextResponse.json({ error: "Could not read the photo list." }, { status: 500 });
  }
}

// POST (multipart): table, id, file  -> adds the mark to one photo
// POST (json): { mode: "restore", table, id }  -> puts one original back
// POST (json): { mode: "cleanup" }             -> deletes the backups
export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const type = request.headers.get("content-type") ?? "";
  try {
    if (type.includes("multipart/form-data")) return await markOne(request);
    const body = await request.json().catch(() => ({}));
    if (body?.mode === "restore") return await restoreOne(body.table, body.id);
    if (body?.mode === "cleanup") return await cleanup();
    return NextResponse.json({ error: "Unknown request." }, { status: 400 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Something went wrong.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

async function markOne(request: Request) {
  const form = await request.formData();
  const table = form.get("table");
  const id = String(form.get("id") ?? "");
  const file = form.get("file");
  if (!isTable(table) || !UUID.test(id)) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  if (!(file instanceof File) || file.size < 1 || file.size > MAX_MARKED_BYTES || file.type !== "image/jpeg") {
    return NextResponse.json({ error: "The marked photo is missing, too big, or not a JPEG." }, { status: 400 });
  }

  const admin = adminClient();
  const { data, error: readErr } = await admin
    .from(table)
    .select("id, path, kind, marked_at, original_path")
    .eq("id", id)
    .maybeSingle();
  if (readErr) return NextResponse.json({ error: readErr.message }, { status: 500 });
  const row = data as Row | null;
  if (!row || row.kind !== "photo") return NextResponse.json({ error: "Photo not found." }, { status: 404 });
  if (row.marked_at) return NextResponse.json({ skipped: true });

  // 1. Private backup of the untouched original
  const dl = await admin.storage.from(MEDIA).download(row.path);
  if (dl.error || !dl.data) {
    return NextResponse.json({ error: `Could not read the original (${dl.error?.message ?? "missing"}).` }, { status: 500 });
  }
  const backupPath = `${table}-${row.id}`;
  const backup = await admin.storage
    .from(BACKUPS)
    .upload(backupPath, Buffer.from(await dl.data.arrayBuffer()), {
      contentType: dl.data.type || "image/jpeg",
      upsert: true,
    });
  if (backup.error) return NextResponse.json({ error: `Backup failed (${backup.error.message}).` }, { status: 500 });

  // 2. Save the marked photo under a new name
  const { dir, base } = splitPath(row.path);
  const newPath = `${dir}${base}-wm${Date.now()}.jpg`;
  const up = await admin.storage
    .from(MEDIA)
    .upload(newPath, Buffer.from(await file.arrayBuffer()), { contentType: "image/jpeg", upsert: false });
  if (up.error) return NextResponse.json({ error: `Upload failed (${up.error.message}).` }, { status: 500 });

  // 3. Point the photo row at the new file (only if nobody marked it in the meantime)
  const upd = await admin
    .from(table)
    .update({ path: newPath, marked_at: new Date().toISOString(), original_path: backupPath })
    .eq("id", row.id)
    .is("marked_at", null)
    .select("id");
  if (upd.error || !upd.data || upd.data.length === 0) {
    await admin.storage.from(MEDIA).remove([newPath]);
    if (upd.error) return NextResponse.json({ error: `Could not save (${upd.error.message}).` }, { status: 500 });
    return NextResponse.json({ skipped: true });
  }

  // 4. Remove the old public file (unless another row still uses it)
  if (!(await stillUsed(admin, row.path))) {
    await admin.storage.from(MEDIA).remove([row.path]);
  }
  return NextResponse.json({ ok: true, url: admin.storage.from(MEDIA).getPublicUrl(newPath).data.publicUrl });
}

async function restoreOne(table: unknown, id: unknown) {
  if (!isTable(table) || typeof id !== "string" || !UUID.test(id)) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const admin = adminClient();
  const { data, error } = await admin
    .from(table)
    .select("id, path, kind, marked_at, original_path")
    .eq("id", id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const row = data as Row | null;
  if (!row || !row.original_path) return NextResponse.json({ skipped: true });

  const dl = await admin.storage.from(BACKUPS).download(row.original_path);
  if (dl.error || !dl.data) {
    return NextResponse.json({ error: `The backup is missing (${dl.error?.message ?? "not found"}).` }, { status: 500 });
  }
  const { dir, base } = splitPath(row.path);
  const type = dl.data.type || "image/jpeg";
  const restoredPath = `${dir}${base}-orig${Date.now()}.${extFor(type)}`;
  const up = await admin.storage
    .from(MEDIA)
    .upload(restoredPath, Buffer.from(await dl.data.arrayBuffer()), { contentType: type, upsert: false });
  if (up.error) return NextResponse.json({ error: `Upload failed (${up.error.message}).` }, { status: 500 });

  const upd = await admin
    .from(table)
    .update({ path: restoredPath, marked_at: null, original_path: null })
    .eq("id", row.id)
    .not("original_path", "is", null)
    .select("id");
  if (upd.error || !upd.data || upd.data.length === 0) {
    await admin.storage.from(MEDIA).remove([restoredPath]);
    return NextResponse.json({ error: upd.error?.message ?? "Could not save." }, { status: 500 });
  }
  if (!(await stillUsed(admin, row.path))) await admin.storage.from(MEDIA).remove([row.path]);
  await admin.storage.from(BACKUPS).remove([row.original_path]);
  return NextResponse.json({ ok: true });
}

async function cleanup() {
  const admin = adminClient();
  let removed = 0;
  for (let i = 0; i < 20; i++) {
    const { data, error } = await admin.storage.from(BACKUPS).list("", { limit: 100 });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const names = (data ?? []).map((f) => f.name).filter(Boolean);
    if (names.length === 0) break;
    const rm = await admin.storage.from(BACKUPS).remove(names);
    if (rm.error) return NextResponse.json({ error: rm.error.message }, { status: 500 });
    removed += names.length;
    if (names.length < 100) break;
  }
  // Only forget the backups once the files are really gone
  const left = await admin.storage.from(BACKUPS).list("", { limit: 1 });
  if (!left.error && (left.data ?? []).length === 0) {
    for (const table of Object.keys(TABLES) as TableName[]) {
      await admin.from(table).update({ original_path: null }).not("original_path", "is", null);
    }
    return NextResponse.json({ removed, done: true });
  }
  return NextResponse.json({ removed, done: false });
}
