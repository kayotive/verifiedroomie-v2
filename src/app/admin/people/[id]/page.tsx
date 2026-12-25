import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Avatar, Pill } from "@/components/ui";
import { groupPlace, naira } from "@/lib/groups";
import { ROLE_LABELS } from "@/lib/roles";
import { HISTORY_LABELS, dayTime, type HistoryRow } from "@/lib/adminHistory";

type Person = {
  id: string;
  name: string | null;
  email: string | null;
  user_type: string | null;
  photo: string | null;
  points: number;
  is_admin: boolean;
  is_suspended: boolean;
  suspended_reason: string | null;
  is_paused: boolean;
  id_verified: boolean;
  id_check_status: string | null;
  joined_at: string;
  listings: { id: string; area: string | null; status: string; created_at: string; apartment_verified: boolean }[];
  apartments: { id: string; area: string; status: string; created_at: string }[];
  reports_against: { id: string; type: string; details: string | null; status: string; created_at: string }[];
  reports_made: number;
  group_contacts: number;
  group_took_it: number;
  group_refunds: number;
  payments: { id: string; points: number; amount_kobo: number; status: string; created_at: string; credited_by_hand: boolean }[];
};

const REPORT_TYPES: Record<string, string> = {
  fake_listing: "Fake apartment",
  fraud: "Fraud",
  scam: "Scam",
  harassment: "Harassment",
  other: "Something else",
};

function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-5 break-inside-avoid rounded-3xl border border-slate-200 bg-white p-5">
      <h2 className="font-extrabold text-slate-900">{title}</h2>
      <div className="mt-2 text-sm text-slate-700">{children}</div>
    </section>
  );
}

export default async function AdminPersonPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  // Where the admin came from (only pages inside /admin are allowed)
  const from = sp.from && /^\/admin\/[A-Za-z0-9/_\-?=&%.]*$/.test(sp.from) && !sp.from.startsWith("//") ? sp.from : null;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");

  const [{ data: pData }, { data: hData }, { data: dData }] = await Promise.all([
    supabase.rpc("admin_person", { p_id: id }),
    supabase.rpc("admin_action_history", { p_filter: "all", p_person: id, p_limit: 100 }),
    supabase.rpc("admin_group_departures", { p_group: null, p_person: id, p_kind: "all", p_q: null, p_limit: 50 }),
  ]);
  const moves = (Array.isArray(dData) ? dData : []) as {
    at: string;
    kind: string;
    times_left: number;
    state: string;
    area: string | null;
    leader_name: string | null;
    group_id: string;
    back_in_group: boolean;
  }[];
  const p = pData as Person | null;
  if (!p) notFound();
  const history = (Array.isArray(hData) ? hData : []) as HistoryRow[];
  const openReports = p.reports_against.filter((r) => r.status === "open").length;

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <div className="flex items-center justify-between gap-3">
        <Link href="/admin/people" className="text-sm font-semibold text-brand-700">
          ← Find another person
        </Link>
        {from && (
          <Link
            href={from}
            aria-label="Close and go back to where you were"
            title="Close and go back"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-xl font-bold leading-none text-slate-600 hover:bg-slate-50"
          >
            ✕
          </Link>
        )}
      </div>

      <div className="mt-4 flex items-center gap-4">
        <Avatar src={p.photo} name={p.name ?? "?"} size={72} />
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-extrabold text-slate-900">{p.name || "No name yet"}</h1>
          <Link href={`/admin/audit/person/${id}`} className="mt-1 inline-block text-sm font-semibold text-brand-700">
            Open the full audit of this person →
          </Link>
          <p className="truncate text-sm text-slate-600">{p.email}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <Pill tone="brand">{ROLE_LABELS[p.user_type ?? ""] ?? "Not set up"}</Pill>
            {p.is_admin && <Pill tone="solid">Admin</Pill>}
            {p.id_verified ? <Pill tone="live">ID verified</Pill> : <Pill>ID not verified{p.id_check_status === "pending" ? " (waiting for check)" : ""}</Pill>}
            {p.is_suspended && <Pill tone="red">Suspended</Pill>}
            {p.is_paused && <Pill tone="amber">Paused</Pill>}
          </div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-3 gap-3 text-center">
        <div className="rounded-2xl bg-slate-50 p-3">
          <p className="text-2xl font-extrabold text-slate-900">{p.points}</p>
          <p className="text-xs text-slate-600">Connect Points</p>
        </div>
        <div className="rounded-2xl bg-slate-50 p-3">
          <p className={`text-2xl font-extrabold ${openReports > 0 ? "text-red-700" : "text-slate-900"}`}>{openReports}</p>
          <p className="text-xs text-slate-600">Open reports against</p>
        </div>
        <div className="rounded-2xl bg-slate-50 p-3">
          <p className="text-2xl font-extrabold text-slate-900">{p.reports_made}</p>
          <p className="text-xs text-slate-600">Reports they made</p>
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-500">Joined {dayTime(p.joined_at)}</p>

      {p.is_suspended && (
        <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">
          Suspended{p.suspended_reason ? `: ${p.suspended_reason}` : "."} Suspend and reinstate from{" "}
          <Link href="/admin/reports" className="font-semibold underline">Admin: reports</Link>.
        </p>
      )}

      <div className="mt-5 lg:columns-2 lg:gap-5">
      <Box title={`Reports against this person (${p.reports_against.length})`}>
        {p.reports_against.length === 0 ? (
          "None."
        ) : (
          <ul className="flex flex-col gap-2">
            {p.reports_against.map((r) => (
              <li key={r.id} className="rounded-xl bg-slate-50 p-2.5">
                <span className="font-semibold">{REPORT_TYPES[r.type] ?? r.type}</span> · {r.status} · {dayTime(r.created_at)}
                {r.details && <span className="mt-0.5 block text-slate-600">{r.details}</span>}
              </li>
            ))}
          </ul>
        )}
        {openReports > 0 && (
          <Link href="/admin/reports" className="mt-3 inline-block font-semibold text-brand-700">
            Handle reports →
          </Link>
        )}
      </Box>

      {p.listings.length > 0 && (
        <Box title={`Roommate apartments (${p.listings.length})`}>
          <ul className="flex flex-col gap-2">
            {p.listings.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-2.5">
                <span>
                  📍 {l.area} · {l.status}
                  {l.apartment_verified ? " · 🏠 Apartment verified" : ""} · {dayTime(l.created_at)}
                </span>
                <Link href={`/listings/${l.id}?from=duplicates`} className="font-semibold text-brand-700">
                  Open
                </Link>
              </li>
            ))}
          </ul>
        </Box>
      )}

      {p.user_type === "agent" && (
        <Box title="How this agent delivers">
          <p className="text-sm text-slate-700">
            Groups contacted: <b>{p.group_contacts}</b> · Groups that took an apartment: <b>{p.group_took_it}</b> ·
            Points taken back for no reply: <b>{p.group_refunds}</b>
          </p>
        </Box>
      )}

      {p.apartments.length > 0 && (
        <Box title={`Vacant apartments (${p.apartments.length})`}>
          <ul className="flex flex-col gap-2">
            {p.apartments.map((a) => (
              <li key={a.id} className="rounded-xl bg-slate-50 p-2.5">
                📍 {a.area} · {a.status} · {dayTime(a.created_at)}
              </li>
            ))}
          </ul>
          <Link href="/admin/vacant?tab=all" className="mt-3 inline-block font-semibold text-brand-700">
            Open the vacant apartments tool →
          </Link>
        </Box>
      )}

      {moves.length > 0 && (
        <Box title={`Groups left or removed from (${moves.length})`}>
          <ul className="flex flex-col gap-2">
            {moves.map((m) => (
              <li key={m.group_id} className="rounded-xl bg-slate-50 p-2.5">
                <span className="font-semibold">{m.kind === "removed" ? "Removed from" : "Left"}</span> a group in{" "}
                {groupPlace(m.state, m.area)} · led by {m.leader_name || "unknown"} · {dayTime(m.at)}
                {m.kind === "left" && m.times_left > 1 ? ` · left ${m.times_left} times` : ""}
                {m.back_in_group ? " · is in it again" : ""}
              </li>
            ))}
          </ul>
        </Box>
      )}

      <Box title={`Payments (${p.payments.length})`}>
        {p.payments.length === 0 ? (
          "No purchases."
        ) : (
          <ul className="flex flex-col gap-2">
            {p.payments.map((x) => (
              <li key={x.id} className="rounded-xl bg-slate-50 p-2.5">
                {naira(x.amount_kobo / 100)} for {x.points} points · {x.status}
                {x.credited_by_hand ? " (added by hand)" : ""} · {dayTime(x.created_at)}
              </li>
            ))}
          </ul>
        )}
        <Link href="/admin/payments?tab=all" className="mt-3 inline-block font-semibold text-brand-700">
          Open payments →
        </Link>
      </Box>

      <Box title={`What admins did about this person (${history.length})`}>
        {history.length === 0 ? (
          "Nothing recorded."
        ) : (
          <ul className="flex flex-col gap-2">
            {history.map((h, i) => {
              const l = HISTORY_LABELS[h.kind] ?? { icon: "•", text: h.kind };
              return (
                <li key={i} className="rounded-xl bg-slate-50 p-2.5">
                  <span className="font-semibold">
                    {l.icon} {l.text}
                  </span>
                  {h.place ? ` · ${h.place}` : ""} · by {h.admin_name || "an admin"} · {dayTime(h.at)}
                  {h.reason && <span className="mt-0.5 block text-slate-600">Reason: {h.reason}</span>}
                </li>
              );
            })}
          </ul>
        )}
      </Box>
      </div>
    </main>
  );
}
