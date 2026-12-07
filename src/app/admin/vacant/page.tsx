import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Pill, timeAgo } from "@/components/ui";
import { GROUP_TYPE_LABELS, groupPlace, naira } from "@/lib/groups";
import { VACANT_STATUS_LABELS, prettyPhone } from "@/lib/vacant";
import ReviewVacant from "./ReviewVacant";

type Row = {
  id: string;
  agent_id: string;
  agent_name: string;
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
  media: { kind: string; category: string | null; path: string }[];
};

const TABS = [
  { key: "pending", label: "To check" },
  { key: "published", label: "Live" },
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
  const url = (p: string) => supabase.storage.from("listing-media").getPublicUrl(p).data.publicUrl;

  return (
    <main className="mx-auto max-w-4xl px-5 py-8">
      <Link href="/dashboard" className="text-sm font-semibold text-brand-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">Vacant apartments</h1>
      <p className="mt-1 text-slate-600">
        An agent&apos;s first apartment is checked here before it goes live. After that, their apartments go live
        by themselves. Rejecting a live apartment takes it down.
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
          </Link>
        ))}
      </div>

      <div className="mt-6 flex flex-col gap-5">
        {rows.length === 0 && <p className="rounded-2xl bg-slate-50 p-6 text-center text-slate-600">Nothing here.</p>}
        {rows.map((r) => (
          <article key={r.id} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-card">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={r.status === "pending" ? "amber" : r.status === "published" ? "green" : "slate"}>
                {VACANT_STATUS_LABELS[r.status] ?? r.status}
              </Pill>
              <Pill tone="brand">{GROUP_TYPE_LABELS[r.apartment_type] ?? r.apartment_type}</Pill>
              <Pill>📍 {groupPlace(r.state, r.area)}</Pill>
              <span className="text-xs text-slate-500">{timeAgo(r.created_at)}</span>
            </div>
            <p className="mt-3 text-xl font-extrabold text-slate-900">
              {naira(r.yearly_rent)} <span className="text-sm font-semibold text-slate-500">/ year</span>
            </p>
            <p className="mt-1 text-sm text-slate-700">
              Agent: <strong>{r.agent_name}</strong> {r.agent_id_verified ? "· 🪪 ID verified" : "· ID not verified"} ·
              WhatsApp {prettyPhone(r.whatsapp)} · {r.contact_count} contact{r.contact_count === 1 ? "" : "s"}
            </p>
            <p className="mt-3 whitespace-pre-line text-sm text-slate-700">{r.description}</p>
            <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
              {r.media
                .filter((m) => m.kind === "photo")
                .map((m) => (
                  <a key={m.path} href={url(m.path)} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url(m.path)} alt={m.category ?? "photo"} className="h-24 w-full rounded-lg object-cover" />
                  </a>
                ))}
            </div>
            {r.admin_note && <p className="mt-3 rounded-lg bg-amber-50 p-2.5 text-sm text-amber-900">Note: {r.admin_note}</p>}
            {(r.status === "pending" || r.status === "published") && <ReviewVacant id={r.id} status={r.status} />}
          </article>
        ))}
      </div>
    </main>
  );
}
