import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Pill } from "@/components/ui";
import { naira } from "@/lib/groups";
import { HISTORY_LABELS } from "@/lib/adminHistory";

const ROLE: Record<string, string> = { owner: "Owner", seeker: "Seeker", agent: "Agent" };
const REASON: Record<string, string> = {
  purchase: "Bought",
  admin_credit: "Added by hand",
  spent: "Spent",
  refund_or_other: "Returned or other",
  opening_balance: "Opening balance",
  account_deleted: "Lost on account delete",
  launch_reset: "Launch reset",
  refund_reversal: "Taken back after refund",
};
const day = (d: string | null) =>
  d ? new Date(d).toLocaleString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "never";

type Counts = Record<string, number>;
const countText = (c: Counts | undefined) => {
  const e = Object.entries(c ?? {});
  return e.length ? e.map(([k, n]) => `${n} ${k}`).join(", ") : "none";
};

export default async function PersonAuditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const { data, error } = await supabase.rpc("admin_audit_person", { p_id: id });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d = (data ?? {}) as any;
  if (error || !d.person) notFound();
  const p = d.person;

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:px-8">
      <Link href="/admin/audit" className="text-sm font-semibold text-brand-700">
        ← Back to audit
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">{p.name}</h1>
      <p className="mt-1 text-slate-600">
        {p.email} · {ROLE[p.role] ?? "No role yet"} · {p.gender ?? "gender not given"}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {p.id_verified && <Pill tone="live">ID verified</Pill>}
        {d.id_check && !p.id_verified && <Pill tone="amber">ID check: {d.id_check}</Pill>}
        {p.suspended && <Pill tone="red">Suspended</Pill>}
        {p.paused && <Pill tone="slate">Profile paused</Pill>}
        {p.is_admin && <Pill tone="brand">Admin</Pill>}
        {d.in_group && <Pill tone="slate">In a group</Pill>}
      </div>
      {p.suspended && p.suspended_reason && <p className="mt-2 rounded-xl bg-red-50 p-3 text-sm text-red-800">Reason: {p.suspended_reason}</p>}
      <p className="mt-3 text-sm text-slate-600">
        Joined {day(p.joined)} · last active {day(p.last_active)} · <b>{p.points}</b> Connect Points now ·{" "}
        <Link href={`/admin/people/${p.id}`} className="font-semibold text-brand-700">
          open the person page to act (suspend, verify)
        </Link>
      </p>

      {(d.same_phone ?? []).length > 0 && (
        <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          Same phone number as:{" "}
          {(d.same_phone as { id: string; name: string }[]).map((x, i) => (
            <span key={x.id}>
              {i > 0 && ", "}
              <Link href={`/admin/audit/person/${x.id}`} className="font-semibold underline">
                {x.name}
              </Link>
            </span>
          ))}
        </p>
      )}

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-bold text-slate-900">Activity</h2>
          <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
            <li>Requests sent: {countText(d.requests_sent)}</li>
            <li>Requests received: {countText(d.requests_received)}</li>
            <li>Groups led: {countText(d.groups_led)}</li>
            <li>Reports made: {d.reports_made ?? 0}</li>
            <li>Reports against them: {(d.reports_against ?? []).length}</li>
          </ul>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-bold text-slate-900">Role changes</h2>
          <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
            {(d.switches ?? []).length === 0 && <li className="text-slate-500">Never switched.</li>}
            {(d.switches ?? []).map((s: { at: string; from: string | null; to: string | null }, i: number) => (
              <li key={i}>
                {ROLE[s.from ?? ""] ?? s.from} → {ROLE[s.to ?? ""] ?? s.to} <span className="text-xs text-slate-500">· {day(s.at)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-bold text-slate-900">Payments</h2>
        <ul className="mt-2 divide-y divide-slate-100 text-sm">
          {(d.payments ?? []).length === 0 && <li className="py-2 text-slate-500">No payments.</li>}
          {(d.payments ?? []).map((x: { at: string; plan: string; points: number; amount_kobo: number; status: string; by_hand: boolean; tx_ref: string }) => (
            <li key={x.tx_ref} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <b className="capitalize">{x.plan}</b> · {x.points} points · {naira(x.amount_kobo / 100)}{" "}
                <Pill tone={x.status === "paid" ? "live" : "slate"}>{x.status === "paid" ? "Paid" : "Not paid"}</Pill>
                {x.by_hand && <Pill tone="brand" className="ml-1">By hand</Pill>}
              </span>
              <span className="text-xs text-slate-500">{day(x.at)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-bold text-slate-900">Points history</h2>
        <ul className="mt-2 divide-y divide-slate-100 text-sm">
          {(d.ledger ?? []).length === 0 && <li className="py-2 text-slate-500">No point movements recorded.</li>}
          {(d.ledger ?? []).map((l: { at: string; delta: number; balance: number; reason: string }, i: number) => (
            <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
              <span>
                <b className={l.delta < 0 ? "text-red-700" : "text-green-700"}>
                  {l.delta > 0 ? "+" : ""}
                  {l.delta}
                </b>{" "}
                {REASON[l.reason] ?? l.reason} <span className="text-xs text-slate-500">· balance {l.balance}</span>
              </span>
              <span className="text-xs text-slate-500">{day(l.at)}</span>
            </li>
          ))}
        </ul>
      </section>

      {(d.reports_against ?? []).length > 0 && (
        <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-bold text-slate-900">Reports against them</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {(d.reports_against as { at: string; type: string; details: string | null }[]).map((r, i) => (
              <li key={i}>
                <b>{r.type}</b> <span className="text-xs text-slate-500">· {day(r.at)}</span>
                {r.details && <span className="block text-slate-700">{r.details}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-bold text-slate-900">What admins did about them</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {(d.admin_actions ?? []).length === 0 && <li className="text-slate-500">Nothing.</li>}
            {(d.admin_actions ?? []).map((a: { at: string; kind: string; admin: string | null; reason: string | null }, i: number) => (
              <li key={i}>
                {HISTORY_LABELS[a.kind]?.icon} {HISTORY_LABELS[a.kind]?.text ?? a.kind} <span className="text-xs text-slate-500">· {a.admin ?? "admin"} · {day(a.at)}</span>
                {a.reason && <span className="block text-xs text-slate-600">{a.reason}</span>}
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-bold text-slate-900">Who opened their ID document</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {(d.documents_viewed ?? []).length === 0 && <li className="text-slate-500">Nobody.</li>}
            {(d.documents_viewed ?? []).map((v: { at: string; admin: string | null }, i: number) => (
              <li key={i}>
                {v.admin ?? "An admin"} <span className="text-xs text-slate-500">· {day(v.at)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
