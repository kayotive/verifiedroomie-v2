import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, Pill } from "@/components/ui";
import { HomeIcon } from "@/components/icons";
import { GROUP_LOCATIONS, GROUP_TYPE_LABELS, groupPlace, naira } from "@/lib/groups";
import { stateLabel } from "@/lib/locations";
import { prettyPhone } from "@/lib/vacant";

type Row = {
  id: string;
  apartment_type: string;
  state: string;
  area: string;
  yearly_rent: number;
  available_from: string | null;
  cover_path: string | null;
  photo_count: number;
  agent_name: string;
  agent_id_verified: boolean;
  contacted: boolean;
};

type Contact = {
  apartment_id: string;
  area: string;
  state: string;
  apartment_type: string;
  yearly_rent: number;
  whatsapp: string | null;
  contacted_at: string;
};

export default async function VacantPage({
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

  const { data: me } = await supabase
    .from("profiles")
    .select("user_type, connect_points")
    .eq("id", user.id)
    .single();
  if (!me?.user_type) redirect("/onboarding");
  if (me.user_type === "owner") redirect("/dashboard");
  if (me.user_type === "agent") redirect("/agent");

  const state = sp.state ?? "";
  const type = sp.type ?? "";

  const { data: unlock } = await supabase.rpc("my_vacant_unlock");
  const unlocked = !!unlock;

  let rows: Row[] = [];
  if (unlocked) {
    const { data } = await supabase.rpc("list_vacant", {
      p_state: state || null,
      p_type: type || null,
    });
    rows = (data ?? []) as Row[];
  }
  const { data: contactData } = await supabase.rpc("my_vacant_contacts");
  const contacts = (contactData ?? []) as Contact[];

  const photoUrl = (path: string | null) =>
    path ? supabase.storage.from("listing-media").getPublicUrl(path).data.publicUrl : null;

  const select =
    "rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100";

  return (
    <main>
      <section className="border-b border-slate-100 bg-linear-to-b from-brand-50 to-white">
        <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                Vacant apartments
              </h1>
              <p className="mt-1 text-slate-600">
                Apartments posted by verified agents, for groups that are complete and ready to move.
              </p>
            </div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200">
              <span className="h-2 w-2 rounded-full bg-brand-600" />
              {me.connect_points} Connect Points
            </span>
          </div>

          {unlocked && (
            <>
              <div className="vr-rise mt-5 flex items-start gap-3 rounded-xl bg-brand-600 px-4 py-3 text-sm font-medium leading-snug text-white shadow-sm sm:items-center sm:text-[15px]">
                <span aria-hidden="true" className="shrink-0 text-base leading-snug">
                  🔑
                </span>
                <p>
                  Your group is complete, so these are open for you. Contacting an agent costs{" "}
                  <strong className="font-extrabold">1 Connect Point</strong> and shows their WhatsApp number.
                </p>
              </div>
              <form method="get" className="mt-5 flex flex-wrap items-center gap-3">
                <select name="state" defaultValue={state} className={select} aria-label="City or town">
                  <option value="">All places</option>
                  {GROUP_LOCATIONS.map((l) => (
                    <option key={l.state} value={l.state}>
                      {stateLabel(l)}
                    </option>
                  ))}
                </select>
                <select name="type" defaultValue={type} className={select} aria-label="Apartment type">
                  <option value="">All types</option>
                  {Object.entries(GROUP_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700"
                >
                  Search
                </button>
              </form>
            </>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        {!unlocked ? (
          <EmptyState
            icon={HomeIcon}
            title="Vacant apartments open when your group is complete"
            action={
              <Link
                href="/groups"
                className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
              >
                Go to Groups
              </Link>
            }
          >
            Start or join a group. Once the group is full, the owner of the group can see vacant apartments and
            contact agents.
          </EmptyState>
        ) : rows.length === 0 ? (
          <EmptyState icon={HomeIcon} title="No apartments here yet">
            {state || type
              ? "Try a different place or apartment type."
              : "Agents are adding apartments all the time. Check back soon."}
          </EmptyState>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((r) => {
              const cover = photoUrl(r.cover_path);
              return (
                <Link
                  key={r.id}
                  href={`/vacant/${r.id}`}
                  className="group overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-card transition hover:shadow-lg"
                >
                  {cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cover} alt="" className="h-48 w-full object-cover" />
                  ) : (
                    <div className="h-48 w-full bg-slate-100" />
                  )}
                  <div className="p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Pill tone="brand">{GROUP_TYPE_LABELS[r.apartment_type] ?? r.apartment_type}</Pill>
                      {r.contacted && <Pill tone="green">Contacted</Pill>}
                    </div>
                    <p className="mt-3 text-2xl font-extrabold text-slate-900">
                      {naira(r.yearly_rent)}
                      <span className="text-base font-semibold text-slate-500"> / year</span>
                    </p>
                    <p className="mt-1 text-sm text-slate-600">📍 {groupPlace(r.state, r.area)}</p>
                    <p className="mt-2 text-xs font-medium text-slate-500">
                      Agent {r.agent_name}
                      {r.agent_id_verified ? " · 🪪 ID verified" : ""}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}

        {contacts.length > 0 && (
          <div className="mt-10">
            <h2 className="text-xl font-extrabold text-slate-900">Agents you contacted</h2>
            <div className="mt-4 flex flex-col gap-3">
              {contacts.map((c) => (
                <Link
                  key={c.apartment_id}
                  href={`/vacant/${c.apartment_id}`}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card hover:bg-slate-50"
                >
                  <p className="font-semibold text-slate-900">
                    {GROUP_TYPE_LABELS[c.apartment_type] ?? c.apartment_type} in {groupPlace(c.state, c.area)} ·{" "}
                    {naira(c.yearly_rent)} a year
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    {c.whatsapp ? `WhatsApp ${prettyPhone(c.whatsapp)}` : "This agent is no longer available."}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
