import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Avatar, Pill, timeAgo } from "@/components/ui";
import PhotoViewer from "@/components/PhotoViewer";
import { GROUP_TYPE_LABELS, groupPlace, naira } from "@/lib/groups";
import { VACANT_STATUS_LABELS, photoLabel, prettyPhone, vacantTone } from "@/lib/vacant";
import ReviewVacant from "./ReviewVacant";

type Row = {
  id: string;
  agent_id: string;
  agent_name: string;
  agent_photo: string | null;
  agent_id_verified: boolean;
  apartment_type: string;
  state: string;
  area: string;
  yearly_rent: number;
  description: string;
  available_from: string | null;
  whatsapp: string;
  status: string;
  admin_note: string | null;
  created_at: string;
  contact_count: number;
  last_confirmed_at: string | null;
  days_since_confirmed: number | null;
  media: { kind: string; category: string | null; path: string }[];
};

// A coloured edge on each card, so the status can be read at a glance
const EDGE: Record<string, string> = {
  published: "bg-green-500",
  rented: "bg-red-500",
  pending: "bg-amber-400",
  rejected: "bg-amber-400",
  paused: "bg-slate-300",
};

const TABS = [
  { key: "pending", label: "To check" },
  { key: "published", label: "Live" },
  { key: "paused", label: "Paused" },
  { key: "rented", label: "Rented" },
  { key: "rejected", label: "Not approved" },
  { key: "all", label: "All" },
] as const;

export default async function AdminVacantPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");

  const tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as string) : "pending";
  const { data } = await supabase.rpc("admin_list_vacant", { p_status: tab });
  const rows = (Array.isArray(data) ? data : []) as Row[];
  const { data: countData } = await supabase.rpc("admin_vacant_counts");
  const counts = (countData ?? {}) as Record<string, number>;
  const url = (p: string) => supabase.storage.from("listing-media").getPublicUrl(p).data.publicUrl;

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm font-semibold text-brand-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">Vacant apartments</h1>
      <p className="mt-1 max-w-3xl text-slate-600">
        Every apartment is checked here before it goes live. Look at the agent&apos;s face and make sure it matches
        the name, then look through the photos. Rejecting a live apartment takes it down.
      </p>

      <div className="mt-5 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/admin/vacant?tab=${t.key}`}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${
              tab === t.key ? "bg-brand-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"
            }`}
          >
            {t.label}
            <span
              className={`ml-1.5 rounded-full px-1.5 py-0.5 text-xs font-bold ${
                tab === t.key ? "bg-white/25 text-white" : t.key === "pending" && (counts[t.key] ?? 0) > 0 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"
              }`}
            >
              {counts[t.key] ?? 0}
            </span>
          </Link>
        ))}
      </div>

      <div className="mt-6 grid items-start gap-4 lg:grid-cols-2">
        {rows.length === 0 && <p className="rounded-2xl bg-slate-50 p-6 text-center text-slate-600">Nothing here.</p>}
        {rows.map((r) => (
          <article key={r.id} className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-5 pl-7 shadow-card">
            <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-2 ${EDGE[r.status] ?? "bg-slate-300"}`} />
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={vacantTone(r.status)}>
                {VACANT_STATUS_LABELS[r.status] ?? r.status}
              </Pill>
              <Pill tone="brand">{GROUP_TYPE_LABELS[r.apartment_type] ?? r.apartment_type}</Pill>
              <Pill>📍 {groupPlace(r.state, r.area)}</Pill>
              <span className="text-xs text-slate-500">{timeAgo(r.created_at)}</span>
              {r.status === "published" && r.days_since_confirmed !== null && (
                <Pill tone={r.days_since_confirmed >= 25 ? "amber" : "slate"}>
                  {r.days_since_confirmed === 0
                    ? "Confirmed today"
                    : `Last confirmed ${r.days_since_confirmed} day${r.days_since_confirmed === 1 ? "" : "s"} ago`}
                  {r.days_since_confirmed >= 25 ? " · may be stale" : ""}
                </Pill>
              )}
            </div>
            <p className="mt-3 text-xl font-extrabold text-slate-900">
              {naira(r.yearly_rent)} <span className="text-sm font-semibold text-slate-500">/ year</span>
            </p>
            <div className="mt-3 flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
              <Avatar src={r.agent_photo} name={r.agent_name} size={64} />
              <div className="min-w-0">
                <p className="truncate text-lg font-extrabold text-slate-900">{r.agent_name}</p>
                <p className="text-sm text-slate-600">
                  {r.agent_id_verified ? "🪪 ID verified" : "ID not verified"} · WhatsApp {prettyPhone(r.whatsapp)} ·{" "}
                  {r.contact_count} contact{r.contact_count === 1 ? "" : "s"}
                </p>
                <p className="text-xs text-slate-500">Tap the face to enlarge it.</p>
              </div>
            </div>
            <p className="mt-3 whitespace-pre-line text-sm text-slate-700">{r.description}</p>
            <div className="mt-3">
              <PhotoViewer
                photos={r.media
                  .filter((m) => m.kind === "photo")
                  .map((m) => ({ url: url(m.path), label: photoLabel(m.category) }))}
              />
              {r.media.find((m) => m.kind === "video") && (
                <div className="mt-3">
                  <p className="mb-1 text-sm font-semibold text-slate-700">Walkthrough video</p>
                  <video
                    controls
                    preload="metadata"
                    src={url(r.media.find((m) => m.kind === "video")!.path)}
                    className="w-full rounded-2xl"
                  />
                </div>
              )}
            </div>
            {r.admin_note && <p className="mt-3 rounded-lg bg-amber-50 p-2.5 text-sm text-amber-900">Note: {r.admin_note}</p>}
            {(r.status === "pending" || r.status === "published" || r.status === "paused") && <ReviewVacant id={r.id} status={r.status} />}
          </article>
        ))}
      </div>
    </main>
  );
}
