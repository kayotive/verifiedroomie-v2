import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import MarketFilters from "@/components/MarketFilters";
import OwnerTabs from "@/components/OwnerTabs";
import { EmptyState, timeAgo } from "@/components/ui";
import { HomeIcon, MapPinIcon } from "@/components/icons";
import { LOCATIONS, areaText, lookingText } from "@/lib/locations";
import { TYPE_OPTIONS } from "@/lib/apartmentTypes";

const PAGE_SIZE = 12;
const typeLabels: Record<string, string> = Object.fromEntries(TYPE_OPTIONS.map((t) => [t.value, t.label]));

type Row = {
  apartment_type: string | null;
  state: string | null;
  area: string | null;
  contribution_amount: number | null;
  move_in_date: string | null;
  created_at: string;
  cover_path: string | null;
  total_count: number;
  avg_rent: number | null;
  min_rent: number | null;
  max_rent: number | null;
};

const naira = (n: number | null | undefined) => (n == null ? "" : `₦${Math.round(Number(n)).toLocaleString("en-NG")}`);

/** Owners only: a read-only look at what other owners ask for. No names, photos, exact places or contact. */
export default async function MarketPage({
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

  const { data: me } = await supabase.from("profiles").select("user_type").eq("id", user.id).single();
  if (!me?.user_type) redirect("/onboarding");
  if (me.user_type === "seeker") redirect("/feed");
  if (me.user_type === "agent") redirect("/agent");

  const loc = LOCATIONS.find((l) => l.state === sp.state);
  const state = loc ? loc.state : "";
  const area = loc && loc.areas.includes(sp.area ?? "") ? (sp.area as string) : "";
  const type = typeLabels[sp.type ?? ""] ? (sp.type as string) : "";
  const page = Math.max(1, parseInt(sp.page ?? "1") || 1);

  const [{ data }, { data: mine }] = await Promise.all([
    supabase.rpc("market_listings", {
      p_state: state || null,
      p_area: loc && area ? areaText(loc, area) : null,
      p_type: type || null,
      p_limit: PAGE_SIZE,
      p_offset: (page - 1) * PAGE_SIZE,
    }),
    supabase
      .from("listings")
      .select("contribution_amount, apartment_type, area")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const rows = (Array.isArray(data) ? data : []) as Row[];
  const total = rows[0]?.total_count ? Number(rows[0].total_count) : 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const stats = rows[0];

  const where = loc ? lookingText(state, area || null) : "all cities and towns";
  const params = new URLSearchParams();
  if (state) params.set("state", state);
  if (area) params.set("area", area);
  if (type) params.set("type", type);
  const href = (p: number) => {
    const q = new URLSearchParams(params);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `/market?${s}` : "/market";
  };

  const mineRent = mine?.contribution_amount != null ? Number(mine.contribution_amount) : null;
  let compare = "";
  if (mineRent != null && stats?.avg_rent != null && total >= 3) {
    const diff = Math.round(((mineRent - Number(stats.avg_rent)) / Number(stats.avg_rent)) * 100);
    compare =
      Math.abs(diff) < 5
        ? "Your rent is close to the average here."
        : diff > 0
          ? `Your rent is about ${diff}% above the average here.`
          : `Your rent is about ${Math.abs(diff)}% below the average here.`;
  }

  return (
    <main>
      <section className="border-b border-slate-100 bg-linear-to-b from-brand-50 to-white">
        <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
          <OwnerTabs active="similar" />
          <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">Similar apartments</h1>
          <p className="mt-1 max-w-2xl text-slate-600">
            See what other owners ask for their rooms, so you can price and present yours well. This page is for looking
            only: you see the first photo of the room, the apartment type, the area and the rent. Names, exact places
            and contact details are not shown.
          </p>
          <div className="mt-6">
            <MarketFilters state={state} area={area} type={type} />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        {total >= 3 && stats && (
          <div className="mb-6 rounded-2xl bg-white p-5 shadow-card ring-1 ring-slate-200">
            <p className="text-sm font-semibold text-slate-900">Rents in {where}</p>
            <div className="mt-2 grid grid-cols-3 gap-3 text-center">
              <div>
                <p className="text-xs text-slate-500">Lowest</p>
                <p className="font-extrabold text-slate-900">{naira(stats.min_rent)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Average</p>
                <p className="font-extrabold text-slate-900">{naira(stats.avg_rent)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Highest</p>
                <p className="font-extrabold text-slate-900">{naira(stats.max_rent)}</p>
              </div>
            </div>
            <p className="mt-2 text-center text-xs text-slate-500">Per year, from {total} apartments.</p>
            {compare && <p className="mt-2 text-center text-sm font-medium text-slate-700">{compare}</p>}
          </div>
        )}

        {rows.length === 0 ? (
          <EmptyState icon={HomeIcon} title="No other apartments here yet">
            There are no other apartments for these choices right now. Try a wider area or another apartment type.
          </EmptyState>
        ) : (
          <>
            <p className="mb-4 text-sm text-slate-600">
              {total} apartment{total === 1 ? "" : "s"} in {where}
            </p>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {rows.map((r, i) => (
                <li key={i} className="overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-slate-200">
                  <div className="relative aspect-[4/3] bg-slate-100">
                    {r.cover_path ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={supabase.storage.from("listing-media").getPublicUrl(r.cover_path).data.publicUrl}
                        alt="Apartment"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center bg-linear-to-br from-brand-50 to-brand-100 text-brand-300">
                        <HomeIcon className="h-12 w-12" />
                      </div>
                    )}
                  </div>
                  <div className="p-5">
                  <span className="rounded-md bg-brand-50 px-2.5 py-1 text-xs font-bold text-brand-700">
                    {typeLabels[r.apartment_type ?? "other"] ?? "Other"}
                  </span>
                  <p className="mt-3 text-xl font-extrabold text-slate-900">
                    {naira(r.contribution_amount)}
                    <span className="ml-1 text-sm font-medium text-slate-500">/ year</span>
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-slate-700">
                    <MapPinIcon className="h-4 w-4 shrink-0 text-brand-600" />
                    <span className="truncate">{r.area}</span>
                  </p>
                  <p className="mt-2 text-xs text-slate-500">Posted {timeAgo(r.created_at)}</p>
                  </div>
                </li>
              ))}
            </ul>

            {totalPages > 1 && (
              <nav className="mt-8 flex items-center justify-center gap-3 text-sm font-semibold">
                {page > 1 && (
                  <Link href={href(page - 1)} className="rounded-xl bg-white px-4 py-2 ring-1 ring-slate-200 hover:bg-slate-50">
                    Previous
                  </Link>
                )}
                <span className="text-slate-600">Page {page} of {totalPages}</span>
                {page < totalPages && (
                  <Link href={href(page + 1)} className="rounded-xl bg-white px-4 py-2 ring-1 ring-slate-200 hover:bg-slate-50">
                    Next
                  </Link>
                )}
              </nav>
            )}
          </>
        )}
      </section>
    </main>
  );
}
