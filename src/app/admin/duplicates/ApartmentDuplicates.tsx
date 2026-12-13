import type { SupabaseClient } from "@supabase/supabase-js";
import PhotoViewer from "@/components/PhotoViewer";
import { Avatar, Pill } from "@/components/ui";
import { GROUP_TYPE_LABELS, groupPlace, naira } from "@/lib/groups";
import { VACANT_STATUS_LABELS, photoLabel, vacantTone } from "@/lib/vacant";
import AdminApartmentActions from "./AdminApartmentActions";

export type VacantPair = {
  apartment_a: string;
  apartment_b: string;
  same_photos: number;
  similar_photos: number;
  same_text: boolean;
};

type Facts = {
  id: string;
  agent_name: string;
  agent_photo: string | null;
  agent_joined_at: string;
  id_verified: boolean;
  apartment_type: string;
  state: string;
  area: string;
  yearly_rent: number;
  status: string;
  posted_at: string;
  proof_requested_at: string | null;
  proof_resolved_at: string | null;
  earlier_rejections: number;
  media: { category: string | null; path: string }[];
};

const day = (d: string) =>
  new Date(d).toLocaleString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

export default async function ApartmentDuplicates({
  supabase,
  pairs,
}: {
  supabase: SupabaseClient;
  pairs: VacantPair[];
}) {
  const ids = Array.from(new Set(pairs.flatMap((p) => [p.apartment_a, p.apartment_b])));
  const { data } = ids.length ? await supabase.rpc("admin_vacant_pair_facts", { p_ids: ids }) : { data: [] };
  const facts = new Map(((Array.isArray(data) ? data : []) as Facts[]).map((f) => [f.id, f]));
  const url = (p: string) => supabase.storage.from("listing-media").getPublicUrl(p).data.publicUrl;

  const card = (id: string, otherId: string, first: boolean) => {
    const f = facts.get(id);
    if (!f) return <div className="rounded-xl bg-gray-50 p-3 text-sm text-gray-500">This apartment is gone.</div>;
    return (
      <div className="min-w-0 rounded-2xl bg-slate-50 p-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-bold ${first ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"}`}
          >
            {first ? "Posted first" : "Posted second"}
          </span>
          <Pill tone={vacantTone(f.status)}>{VACANT_STATUS_LABELS[f.status] ?? f.status}</Pill>
        </div>
        <div className="mt-2 flex items-center gap-3">
          <Avatar src={f.agent_photo} name={f.agent_name} size={48} />
          <div className="min-w-0">
            <p className="truncate font-extrabold text-slate-900">{f.agent_name}</p>
            <p className="text-xs text-slate-600">{f.id_verified ? "🪪 ID verified" : "ID not verified"}</p>
          </div>
        </div>
        <p className="mt-2 font-semibold text-slate-900">
          {naira(f.yearly_rent)} <span className="text-xs font-normal text-slate-500">/ year</span>
        </p>
        <p className="text-xs text-slate-600">
          {GROUP_TYPE_LABELS[f.apartment_type] ?? f.apartment_type} · 📍 {groupPlace(f.state, f.area)}
        </p>
        <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
          <li>Posted: {day(f.posted_at)}</li>
          <li>Agent joined: {day(f.agent_joined_at)}</li>
          {f.earlier_rejections > 0 && (
            <li className="font-semibold text-red-700">
              {f.earlier_rejections} apartment{f.earlier_rejections === 1 ? "" : "s"} not approved before
            </li>
          )}
          {f.proof_requested_at && !f.proof_resolved_at && (
            <li className="font-semibold text-amber-700">Proof asked {day(f.proof_requested_at)}</li>
          )}
          {f.proof_resolved_at && (
            <li className="font-semibold text-green-700">✓ Proof received {day(f.proof_resolved_at)}</li>
          )}
        </ul>
        <div className="mt-2">
          <PhotoViewer
            gridClass="grid grid-cols-3 gap-1.5"
            thumbClass="h-16 w-full rounded-md object-cover"
            photos={f.media.map((m) => ({ url: url(m.path), label: photoLabel(m.category) }))}
          />
        </div>
        <AdminApartmentActions
          id={id}
          otherId={otherId}
          status={f.status}
          proofAskedRecently={!!f.proof_requested_at}
        />
      </div>
    );
  };

  if (pairs.length === 0) return <p className="text-sm text-gray-500">No look-alike apartments found.</p>;

  return (
    <>
      <p className="mb-4 text-sm text-gray-500">
        Apartments from different agents that share a photo or the same description. This is only a hint: a landlord
        can let more than one agent look for a tenant, so two posts are not always a fraud. Ask the one who posted second
        for a note from the landlord, and take action only if they cannot show one. Only photos uploaded after this
        feature was added are checked; the description is checked for all.
      </p>
      <ul className="flex flex-col gap-4">
        {pairs.map((p) => {
          const ta = facts.get(p.apartment_a)?.posted_at;
          const tb = facts.get(p.apartment_b)?.posted_at;
          const firstIsA = !ta || !tb || new Date(ta) <= new Date(tb);
          return (
            <li key={p.apartment_a + p.apartment_b} className="rounded-3xl border border-gray-200 bg-white p-3">
              <p className="mb-2 text-xs font-semibold text-amber-700">
                {[
                  p.same_photos > 0 ? `${p.same_photos} identical photo(s)` : "",
                  p.similar_photos > 0 ? `${p.similar_photos} look-alike photo(s)` : "",
                  p.same_text ? "same description" : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <div className="grid gap-3 md:grid-cols-2">
                {card(firstIsA ? p.apartment_a : p.apartment_b, firstIsA ? p.apartment_b : p.apartment_a, true)}
                {card(firstIsA ? p.apartment_b : p.apartment_a, firstIsA ? p.apartment_a : p.apartment_b, false)}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
