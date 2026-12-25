import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import AdminListingActions from "./AdminListingActions";
import RpcButton from "@/components/RpcButton";
import ApartmentDuplicates, { type VacantPair } from "./ApartmentDuplicates";

type Pair = {
  listing_a: string;
  listing_b: string;
  same_photos: number;
  similar_photos: number;
  same_text: boolean;
};
type Facts = {
  id: string;
  owner_joined_at: string;
  id_verified: boolean;
  apartment_verified: boolean;
  listed_at: string;
  earlier_removals: number;
  proof_requested_at: string | null;
  proof_resolved_at: string | null;
};
type L = {
  id: string;
  area: string | null;
  apartment_type: string | null;
  created_at: string;
  profiles: { full_name: string } | null;
};

export default async function DuplicatesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const tab = sp.tab === "apartments" ? "apartments" : "rooms";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: me } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .single();
  if (!me?.is_admin) redirect("/dashboard");

  const { data: rows, error } = await supabase.rpc("duplicate_listing_report");
  const pairs = (rows ?? []) as Pair[];
  const { data: vacantRows, error: vacantError } = await supabase.rpc("duplicate_vacant_report");
  const vacantPairs = (vacantRows ?? []) as VacantPair[];

  const ids = Array.from(new Set(pairs.flatMap((p) => [p.listing_a, p.listing_b])));
  const { data: ls } = ids.length
    ? await supabase
        .from("listings")
        .select("id, area, apartment_type, created_at, profiles(full_name)")
        .in("id", ids)
    : { data: [] };
  const byId = new Map(((ls ?? []) as unknown as L[]).map((l) => [l.id, l]));
  const { data: factRows } = ids.length ? await supabase.rpc("admin_listing_facts", { p_ids: ids }) : { data: [] };
  const facts = new Map(((Array.isArray(factRows) ? factRows : []) as Facts[]).map((f) => [f.id, f]));
  const day = (d: string) =>
    new Date(d).toLocaleString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

  // The one who listed first is most likely the real owner
  const firstOf = (a: string, b: string) => {
    const ta = byId.get(a)?.created_at;
    const tb = byId.get(b)?.created_at;
    if (!ta || !tb) return "";
    return new Date(ta) <= new Date(tb) ? a : b;
  };

  const card = (id: string, first: boolean) => {
    const l = byId.get(id);
    const f = facts.get(id);
    return (
      <div className="min-w-0 flex-1 rounded-xl bg-gray-50 p-2 text-sm">
        <p className={`mb-1 inline-block rounded-full px-2 py-0.5 text-xs font-bold ${first ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"}`}>
          {first ? "Listed first" : "Listed second"}
        </p>
        <p className="font-semibold text-gray-900">{l?.profiles?.full_name || "Unknown owner"}</p>
        <p className="text-gray-600">{l?.area ?? ""}</p>
        {f && (
          <ul className="mt-1 space-y-0.5 text-xs text-gray-600">
            <li>Listed: {day(f.listed_at)}</li>
            <li>Joined: {day(f.owner_joined_at)}</li>
            <li>{f.id_verified ? "🪪 ID verified" : "ID not verified"}{f.apartment_verified ? " · 🏠 Apartment verified" : ""}</li>
            {f.earlier_removals > 0 && (
              <li className="font-semibold text-red-700">
                {f.earlier_removals} apartment{f.earlier_removals === 1 ? "" : "s"} removed before
              </li>
            )}
            {f.proof_requested_at && !f.proof_resolved_at && (
              <li className="font-semibold text-amber-700">Proof asked {day(f.proof_requested_at)}</li>
            )}
            {f.proof_resolved_at && (
              <li className="font-semibold text-green-700">✓ Proof received {day(f.proof_resolved_at)}</li>
            )}
          </ul>
        )}
        <Link
          href={`/listings/${id}?from=duplicates`}
          className="mt-1 inline-block font-semibold text-emerald-700"
        >
          Open apartment
        </Link>
        <AdminListingActions listingId={id} proofAskedRecently={!!f?.proof_requested_at} verified={f ? f.apartment_verified : undefined} />
      </div>
    );
  };

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm font-semibold text-emerald-700">
        ← Back
      </Link>
      <h1 className="mb-1 mt-2 text-2xl font-bold text-gray-900">Admin: possible duplicates</h1>
      <div className="mb-4 flex flex-wrap gap-2">
        {[
          { key: "rooms", label: "Roommate apartments", n: pairs.length },
          { key: "apartments", label: "Agent apartments", n: vacantPairs.length },
        ].map((t) => (
          <Link
            key={t.key}
            href={`/admin/duplicates?tab=${t.key}`}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${
              tab === t.key ? "bg-brand-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"
            }`}
          >
            {t.label}
            <span
              className={`ml-1.5 rounded-full px-1.5 py-0.5 text-xs font-bold ${
                tab === t.key ? "bg-white/25 text-white" : t.n > 0 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"
              }`}
            >
              {t.n}
            </span>
          </Link>
        ))}
      </div>

      {tab === "apartments" ? (
        <>
          {vacantError && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{vacantError.message}</p>}
          <ApartmentDuplicates supabase={supabase} pairs={vacantPairs} />
        </>
      ) : (
      <>
      <p className="mb-4 text-sm text-gray-500">
        Apartments from different accounts that share a photo or the same description. This is a hint,
        not proof. Open both and decide. Only photos uploaded after this feature was added are checked.
      </p>

      {error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error.message}</p>}

      {pairs.length === 0 ? (
        <p className="text-sm text-gray-500">No duplicates found.</p>
      ) : (
        <ul className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {pairs.map((p) => (
            <li key={p.listing_a + p.listing_b} className="rounded-2xl border border-gray-200 p-3">
              <p className="mb-2 text-xs font-semibold text-amber-700">
                {[
                  p.same_photos > 0 ? `${p.same_photos} identical photo(s)` : "",
                  p.similar_photos > 0 ? `${p.similar_photos} look-alike photo(s)` : "",
                  p.same_text ? "same description" : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p className="mb-2 text-xs text-gray-500">
                The one who listed first is most likely the real owner. Ask the other for proof, then remove their
                apartment if they cannot show it. Suspending the account is the last step, from the reports page.
              </p>
              <div className="flex flex-col gap-2">
                {(() => {
                  const first = firstOf(p.listing_a, p.listing_b);
                  return (
                    <>
                      {card(p.listing_a, first === p.listing_a)}
                      {card(p.listing_b, first === p.listing_b)}
                    </>
                  );
                })()}
              </div>
              <div className="mt-3 rounded-xl border border-green-200 bg-green-50 p-3">
                <p className="mb-2 text-sm text-green-900">
                  Proof checked and fine, or you can see they are different? Clear this pair.
                </p>
                <RpcButton
                  fn="admin_dismiss_listing_pair"
                  args={{ p_a: p.listing_a, p_b: p.listing_b }}
                  tone="green"
                  confirm="Not a duplicate? This pair will stop showing here."
                >
                  Not a duplicate, both are fine
                </RpcButton>
              </div>
            </li>
          ))}
        </ul>
      )}
      </>
      )}
    </main>
  );
}