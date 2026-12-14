import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Pill } from "@/components/ui";
import { naira } from "@/lib/groups";
import RefundButton from "./RefundButton";

const TABS = [
  { key: "overview", label: "People" },
  { key: "money", label: "Money in" },
  { key: "points", label: "Points" },
  { key: "roles", label: "Role changes" },
  { key: "activity", label: "Activity" },
  { key: "business", label: "Business" },
  { key: "flags", label: "Warning flags" },
  { key: "documents", label: "Documents viewed" },
  { key: "checks", label: "Checks" },
] as const;

const ROLE: Record<string, string> = { owner: "Owners", seeker: "Seekers", agent: "Agents", not_set: "Not set up yet" };
const GENDER: Record<string, string> = { male: "Male", female: "Female", other: "Other", not_set: "Not given" };
const REASON: Record<string, { label: string; note: string }> = {
  purchase: { label: "Bought with money", note: "Points added after a confirmed payment." },
  admin_credit: { label: "Added by hand", note: "An admin added the points for a payment that did not arrive." },
  spent: { label: "Spent", note: "Requests, invitations and apartment contacts." },
  refund_or_other: { label: "Returned or other", note: "Refunds when a request ends, plus any other addition." },
  opening_balance: { label: "Opening balance", note: "Points people already held when this audit began." },
  account_deleted: { label: "Lost on account delete", note: "Unused points that left with the person." },
  launch_reset: { label: "Launch reset", note: "The one-time reset before launch." },
  refund_reversal: { label: "Taken back after a refund", note: "Points removed when money was refunded." },
};

const day = (d: string) =>
  new Date(d).toLocaleString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const dateOnly = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

type Counts = Record<string, number>;

function Stat({ label, value, note, tone = "slate" }: { label: string; value: string | number; note?: string; tone?: "slate" | "green" | "brand" | "amber" }) {
  const tones = {
    slate: "bg-white border-slate-200",
    green: "bg-green-50 border-green-200",
    brand: "bg-brand-50 border-brand-100",
    amber: "bg-amber-50 border-amber-200",
  };
  return (
    <div className={`rounded-2xl border p-4 ${tones[tone]}`}>
      <p className="text-sm font-semibold text-slate-600">{label}</p>
      <p className="mt-1 text-2xl font-extrabold text-slate-900">{value}</p>
      {note && <p className="mt-1 text-xs text-slate-500">{note}</p>}
    </div>
  );
}

function CountList({ title, data, labels }: { title: string; data: Counts; labels?: Record<string, string> }) {
  const entries = Object.entries(data ?? {});
  const total = entries.reduce((a, [, n]) => a + Number(n), 0);
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="font-bold text-slate-900">{title}</p>
      {entries.length === 0 && <p className="mt-2 text-sm text-slate-500">Nothing yet.</p>}
      <ul className="mt-2 space-y-1.5">
        {entries.map(([k, n]) => (
          <li key={k} className="flex items-center justify-between gap-3 text-sm">
            <span className="text-slate-700">{labels?.[k] ?? k.replace(/_/g, " ")}</span>
            <span className="font-bold text-slate-900">
              {Number(n).toLocaleString("en-NG")}
              {total > 0 && <span className="ml-1.5 text-xs font-semibold text-slate-500">{Math.round((Number(n) / total) * 100)}%</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function AdminAuditPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");

  const tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as string) : "overview";
  const from = isDate(sp.from) ? sp.from! : null;
  const to = isDate(sp.to) ? sp.to! : null;

  const { data, error } = await supabase.rpc("admin_audit", { p_section: tab, p_from: from, p_to: to });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d = (data ?? {}) as any;

  const now = new Date();
  const ago = (n: number) => dateOnly(new Date(now.getTime() - n * 86400000));
  const monthStart = dateOnly(new Date(now.getFullYear(), now.getMonth(), 1));
  const quick = [
    { label: "Today", from: dateOnly(now), to: dateOnly(now) },
    { label: "Last 7 days", from: ago(6), to: dateOnly(now) },
    { label: "Last 30 days", from: ago(29), to: dateOnly(now) },
    { label: "This month", from: monthStart, to: dateOnly(now) },
    { label: "Last month", from: dateOnly(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: dateOnly(new Date(now.getFullYear(), now.getMonth(), 0)) },
    { label: "All time", from: "", to: "" },
  ];

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm font-semibold text-brand-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">Admin: audit</h1>
      <p className="mt-1 max-w-3xl text-slate-600">
        One place to see who is on the app, how much money came in, where the Connect Points are, who changed role and what
        is going on. Everything here is read-only and comes straight from the app&apos;s own records, so you do not need to
        open the database or Paystack. Times are Lagos time.
      </p>

      <div className="mt-5 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/admin/audit?tab=${t.key}`}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${
              tab === t.key ? "bg-brand-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {error && <p className="mt-6 rounded-2xl bg-red-50 p-4 text-red-800">The report could not be loaded. Run the latest migration, then refresh.</p>}

      {/* PEOPLE */}
      {!error && tab === "overview" && (
        <div className="mt-6 space-y-6">
          <form action="/admin/people" method="get" className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4">
            <label className="min-w-[220px] flex-1 text-sm font-semibold text-slate-700">
              Find one person, then open their full audit
              <input name="q" placeholder="Name or email" className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 font-normal" />
            </label>
            <button className="rounded-xl bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-700">Search</button>
          </form>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="People on the app" value={d.total_users ?? 0} tone="brand" />
            <Stat label="Joined in the last 7 days" value={d.new_7d ?? 0} note={`${d.new_30d ?? 0} in the last 30 days`} />
            <Stat label="Active in the last 7 days" value={d.active_7d ?? 0} />
            <Stat label="Accounts deleted (ever)" value={d.left_total ?? 0} />
            <Stat label="ID verified" value={d.id_verified ?? 0} tone="green" />
            <Stat label="Suspended" value={d.suspended ?? 0} tone={Number(d.suspended) > 0 ? "amber" : "slate"} />
            <Stat label="Profile paused" value={d.paused ?? 0} />
            <Stat label="Admins" value={d.admins ?? 0} />
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <CountList title="By role" data={d.by_role} labels={ROLE} />
            <CountList title="By gender" data={d.by_gender} labels={GENDER} />
            <CountList title="Accounts deleted, by role" data={d.left_by_role} labels={ROLE} />
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="font-bold text-slate-900">Role and gender together</p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[320px] text-left text-sm">
                <thead className="text-slate-500">
                  <tr>
                    <th className="py-1.5 pr-4 font-semibold">Role</th>
                    <th className="py-1.5 pr-4 font-semibold">Gender</th>
                    <th className="py-1.5 text-right font-semibold">People</th>
                  </tr>
                </thead>
                <tbody>
                  {(d.role_gender ?? []).map((r: { role: string; gender: string; n: number }, i: number) => (
                    <tr key={i} className="border-t border-slate-100">
                      <td className="py-1.5 pr-4">{ROLE[r.role] ?? r.role}</td>
                      <td className="py-1.5 pr-4">{GENDER[r.gender] ?? r.gender}</td>
                      <td className="py-1.5 text-right font-bold">{r.n}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="font-bold text-slate-900">New people per week (last 8 weeks)</p>
            <ul className="mt-2 space-y-1.5">
              {(d.weekly ?? []).length === 0 && <li className="text-sm text-slate-500">Nobody joined in this time.</li>}
              {(d.weekly ?? []).map((w: { week: string; n: number }) => (
                <li key={w.week} className="flex items-center gap-3 text-sm">
                  <span className="w-16 shrink-0 text-slate-600">{w.week}</span>
                  <span className="h-3 rounded-full bg-brand-500" style={{ width: `${Math.min(100, w.n * 8)}%`, minWidth: 8 }} />
                  <span className="font-bold text-slate-900">{w.n}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* MONEY */}
      {!error && tab === "money" && (
        <div className="mt-6 space-y-6">
          <form method="get" className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4">
            <input type="hidden" name="tab" value="money" />
            <label className="text-sm font-semibold text-slate-700">
              From
              <input type="date" name="from" defaultValue={from ?? ""} className="mt-1 block rounded-xl border border-slate-300 px-3 py-2 font-normal" />
            </label>
            <label className="text-sm font-semibold text-slate-700">
              To
              <input type="date" name="to" defaultValue={to ?? ""} className="mt-1 block rounded-xl border border-slate-300 px-3 py-2 font-normal" />
            </label>
            <button className="rounded-xl bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-700">Show</button>
            <a
              href={`/api/admin/audit/purchases?from=${from ?? ""}&to=${to ?? ""}`}
              className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
            >
              Download CSV
            </a>
            <div className="flex w-full flex-wrap gap-2 pt-1">
              {quick.map((q) => (
                <Link
                  key={q.label}
                  href={`/admin/audit?tab=money${q.from ? `&from=${q.from}&to=${q.to}` : ""}`}
                  className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                >
                  {q.label}
                </Link>
              ))}
            </div>
          </form>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Money in (these dates)" value={naira((d.totals?.amount_kobo ?? 0) / 100)} tone="green" note={`${d.totals?.count ?? 0} successful purchases`} />
            <Stat label="Points sold (these dates)" value={d.totals?.points ?? 0} note={`${d.totals?.buyers ?? 0} buyers`} />
            <Stat label="Money in, all time" value={naira((d.all_time_amount_kobo ?? 0) / 100)} tone="brand" />
            <Stat label="Refunded (these dates)" value={naira((d.refunds_kobo ?? 0) / 100)} tone={Number(d.refunds_kobo) > 0 ? "amber" : "slate"} note={`Net: ${naira(((d.totals?.amount_kobo ?? 0) - (d.refunds_kobo ?? 0)) / 100)}`} />
            <Stat label="Money in, all time, after refunds" value={naira(((d.all_time_amount_kobo ?? 0) - (d.all_time_refunds_kobo ?? 0)) / 100)} tone="green" />
            <Stat label="Started but never paid" value={d.started_not_paid ?? 0} note="Checkouts opened and not completed" tone={Number(d.started_not_paid) > 0 ? "amber" : "slate"} />
          </div>
          {Number(d.totals?.by_hand ?? 0) > 0 && (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              {d.totals.by_hand} of these purchases were added by hand by an admin. Their notes show in the table.
            </p>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="font-bold text-slate-900">By package</p>
              <ul className="mt-2 space-y-1.5 text-sm">
                {(d.by_plan ?? []).length === 0 && <li className="text-slate-500">No purchases in these dates.</li>}
                {(d.by_plan ?? []).map((p: { plan: string; count: number; points: number; amount_kobo: number }) => (
                  <li key={p.plan} className="flex justify-between gap-3">
                    <span className="capitalize text-slate-700">
                      {p.plan} · {p.count} sold · {p.points} points
                    </span>
                    <span className="font-bold text-slate-900">{naira(p.amount_kobo / 100)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="font-bold text-slate-900">By day</p>
              <ul className="mt-2 max-h-56 space-y-1.5 overflow-y-auto text-sm">
                {(d.by_day ?? []).length === 0 && <li className="text-slate-500">No purchases in these dates.</li>}
                {(d.by_day ?? []).map((x: { day: string; count: number; amount_kobo: number }) => (
                  <li key={x.day} className="flex justify-between gap-3">
                    <span className="text-slate-700">
                      {x.day} · {x.count} {x.count === 1 ? "purchase" : "purchases"}
                    </span>
                    <span className="font-bold text-slate-900">{naira(x.amount_kobo / 100)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="font-bold text-slate-900">By month (compare with Paystack&apos;s settlement report)</p>
            <ul className="mt-2 space-y-1.5 text-sm">
              {(d.by_month ?? []).length === 0 && <li className="text-slate-500">No purchases yet.</li>}
              {(d.by_month ?? []).map((m: { month: string; count: number; amount_kobo: number; refunds_kobo: number }) => (
                <li key={m.month} className="flex justify-between gap-3">
                  <span className="text-slate-700">
                    {m.month} · {m.count} {m.count === 1 ? "purchase" : "purchases"}
                    {m.refunds_kobo > 0 ? ` · ${naira(m.refunds_kobo / 100)} refunded` : ""}
                  </span>
                  <span className="font-bold text-slate-900">{naira((m.amount_kobo - m.refunds_kobo) / 100)}</span>
                </li>
              ))}
            </ul>
          </div>
          {(d.refunds ?? []).length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <p className="font-bold text-slate-900">Refunds recorded (these dates)</p>
              <ul className="mt-2 space-y-2 text-sm">
                {(d.refunds ?? []).map((r: { at: string; amount_kobo: number; points_taken: number; reason: string; tx_ref: string; buyer_name: string | null }, i: number) => (
                  <li key={i}>
                    <span className="font-semibold text-slate-900">{naira(r.amount_kobo / 100)}</span> to {r.buyer_name || "a buyer"} on {day(r.at)}
                    {r.points_taken > 0 ? `, ${r.points_taken} points taken back` : ""}
                    <span className="block text-xs text-slate-600">{r.reason}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="font-bold text-slate-900">Every successful purchase</p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="text-slate-500">
                  <tr>
                    <th className="py-1.5 pr-3 font-semibold">Paid</th>
                    <th className="py-1.5 pr-3 font-semibold">Who</th>
                    <th className="py-1.5 pr-3 font-semibold">Package</th>
                    <th className="py-1.5 pr-3 text-right font-semibold">Points</th>
                    <th className="py-1.5 text-right font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {(d.rows ?? []).map(
                    (r: {
                      id: string;
                      paid_at: string;
                      user_id: string | null;
                      buyer_name: string | null;
                      buyer_email: string | null;
                      buyer_type: string | null;
                      account_left: boolean;
                      plan_id: string;
                      points: number;
                      amount_kobo: number;
                      by_hand: boolean;
                      tx_ref: string;
                      refunded_kobo: number;
                    }) => (
                      <tr key={r.id} className="border-t border-slate-100 align-top">
                        <td className="py-2 pr-3 whitespace-nowrap text-slate-600">{day(r.paid_at)}</td>
                        <td className="py-2 pr-3">
                          {r.user_id ? (
                            <Link href={`/admin/people/${r.user_id}?from=${encodeURIComponent("/admin/audit?tab=money")}`} className="font-semibold text-brand-700">
                              {r.buyer_name || "Unknown"}
                            </Link>
                          ) : (
                            <span className="font-semibold text-slate-900">{r.buyer_name || "Unknown"}</span>
                          )}
                          {r.account_left && <Pill tone="slate" className="ml-2">Left the app</Pill>}
                          {r.by_hand && <Pill tone="brand" className="ml-2">By hand</Pill>}
                          <div className="text-xs text-slate-500">
                            {r.buyer_email}
                            {r.buyer_type ? ` · ${ROLE[r.buyer_type] ?? r.buyer_type}` : ""}
                          </div>
                          <div className="break-all text-xs text-slate-400">{r.tx_ref}</div>
                        </td>
                        <td className="py-2 pr-3 capitalize text-slate-700">{r.plan_id}</td>
                        <td className="py-2 pr-3 text-right">{r.points}</td>
                        <td className="py-2 text-right font-bold text-slate-900">
                          {naira(r.amount_kobo / 100)}
                          {r.refunded_kobo > 0 && <div className="text-xs font-semibold text-amber-700">{naira(r.refunded_kobo / 100)} refunded</div>}
                          <RefundButton paymentId={r.id} maxKobo={r.amount_kobo - r.refunded_kobo} />
                        </td>
                      </tr>
                    )
                  )}
                  {(d.rows ?? []).length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-500">
                        No successful purchases in these dates.
                      </td>
                    </tr>
                  )}
                </tbody>
                {(d.rows ?? []).length > 0 && (
                  <tfoot>
                    <tr className="border-t-2 border-slate-300 font-extrabold text-slate-900">
                      <td className="pt-3" colSpan={3}>
                        Total ({d.totals?.count} purchases)
                      </td>
                      <td className="pt-3 text-right">{d.totals?.points}</td>
                      <td className="pt-3 text-right">{naira((d.totals?.amount_kobo ?? 0) / 100)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              These records stay here even after a person deletes their account. The name and email shown are the ones they
              had when they paid.
            </p>
          </div>
        </div>
      )}

      {/* POINTS */}
      {!error && tab === "points" && (
        <div className="mt-6 space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Points in circulation now" value={(d.in_circulation ?? 0).toLocaleString("en-NG")} tone="brand" note={`held by ${d.holders ?? 0} people`} />
            <Stat label="Held by seekers" value={d.by_role?.seeker ?? 0} />
            <Stat label="Held by owners" value={d.by_role?.owner ?? 0} />
            <Stat label="Held by agents" value={d.by_role?.agent ?? 0} />
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="font-bold text-slate-900">Where points came from and where they went</p>
            <p className="mt-1 text-xs text-slate-500">
              {d.ledger_since ? `Recorded since ${day(d.ledger_since)}. Before that, only each person's balance is known.` : "Nothing recorded yet."}
            </p>
            <ul className="mt-3 divide-y divide-slate-100 text-sm">
              {(d.by_reason ?? []).map((r: { reason: string; count: number; points: number }) => (
                <li key={r.reason} className="flex items-start justify-between gap-3 py-2">
                  <span>
                    <span className="font-semibold text-slate-900">{REASON[r.reason]?.label ?? r.reason}</span>
                    <span className="block text-xs text-slate-500">
                      {REASON[r.reason]?.note ?? ""} ({r.count} {r.count === 1 ? "entry" : "entries"})
                    </span>
                  </span>
                  <span className={`shrink-0 font-extrabold ${r.points < 0 ? "text-red-700" : "text-green-700"}`}>
                    {r.points > 0 ? "+" : ""}
                    {r.points}
                  </span>
                </li>
              ))}
            </ul>
            <div
              className={`mt-3 rounded-xl p-3 text-sm ${
                Number(d.ledger_total) === Number(d.in_circulation) ? "bg-green-50 text-green-900" : "bg-red-50 text-red-900"
              }`}
            >
              {Number(d.ledger_total) === Number(d.in_circulation)
                ? `The record adds up: ${d.ledger_total} points recorded and ${d.in_circulation} held by people.`
                : `The record does not add up: ${d.ledger_total} points recorded but ${d.in_circulation} held. Points were changed outside the app, or this page was set up after changes. Tell Claude.`}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="font-bold text-slate-900">Biggest holders</p>
            <ul className="mt-2 space-y-1.5 text-sm">
              {(d.top_holders ?? []).length === 0 && <li className="text-slate-500">Nobody holds points.</li>}
              {(d.top_holders ?? []).map((h: { id: string; name: string; role: string | null; points: number }) => (
                <li key={h.id} className="flex justify-between gap-3">
                  <Link href={`/admin/people/${h.id}?from=${encodeURIComponent("/admin/audit?tab=points")}`} className="font-semibold text-brand-700">
                    {h.name} <span className="font-normal text-slate-500">· {ROLE[h.role ?? "not_set"] ?? h.role}</span>
                  </Link>
                  <span className="font-bold text-slate-900">{h.points}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* ROLE CHANGES */}
      {!error && tab === "roles" && (
        <div className="mt-6 space-y-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Role switches (ever)" value={d.total_switches ?? 0} tone="brand" />
            <Stat label="People who switched" value={d.people_switched ?? 0} />
            <Stat label="Switched more than once" value={d.switched_more_than_once ?? 0} tone={Number(d.switched_more_than_once) > 0 ? "amber" : "slate"} note="A person can switch once every 7 days" />
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="font-bold text-slate-900">Direction</p>
            <ul className="mt-2 space-y-1.5 text-sm">
              {(d.by_direction ?? []).length === 0 && <li className="text-slate-500">Nobody has switched yet.</li>}
              {(d.by_direction ?? []).map((x: { from: string; to: string; n: number }, i: number) => (
                <li key={i} className="flex justify-between">
                  <span className="text-slate-700">
                    {ROLE[x.from] ?? x.from} → {ROLE[x.to] ?? x.to}
                  </span>
                  <span className="font-bold text-slate-900">{x.n}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="font-bold text-slate-900">Every switch, newest first</p>
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {(d.rows ?? []).map((r: { at: string; user_id: string; name: string | null; from_type: string | null; to_type: string | null; times: number }, i: number) => (
                <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    {r.name ? (
                      <Link href={`/admin/people/${r.user_id}?from=${encodeURIComponent("/admin/audit?tab=roles")}`} className="font-semibold text-brand-700">
                        {r.name}
                      </Link>
                    ) : (
                      <span className="font-semibold text-slate-900">Person who left</span>
                    )}{" "}
                    <span className="text-slate-700">
                      went from {ROLE[r.from_type ?? "not_set"] ?? r.from_type} to {ROLE[r.to_type ?? "not_set"] ?? r.to_type}
                    </span>
                    {r.times > 1 && <Pill tone="amber" className="ml-2">{r.times} switches in total</Pill>}
                  </span>
                  <span className="text-xs text-slate-500">{day(r.at)}</span>
                </li>
              ))}
              {(d.rows ?? []).length === 0 && <li className="py-4 text-center text-slate-500">No role switches yet.</li>}
            </ul>
          </div>
        </div>
      )}

      {/* ACTIVITY */}
      {!error && tab === "activity" && (
        <div className="mt-6 space-y-6">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <CountList title="Connection requests, by state" data={d.requests} />
            <CountList title="Looking-together groups, by state" data={d.groups} />
            <CountList title="Agent apartments, by state" data={d.apartments} />
            <CountList title="Owner listings, by state" data={d.listings} />
            <CountList title="ID checks, by state" data={d.id_checks} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Stat label="People currently in groups" value={d.group_members ?? 0} />
            <Stat label="Apartment contacts made by groups" value={d.vacant_contacts ?? 0} />
          </div>
        </div>
      )}

      {/* BUSINESS */}
      {!error && tab === "business" && (
        <div className="mt-6 space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="font-bold text-slate-900">From joining to paying</p>
            <ul className="mt-3 space-y-2">
              {(d.funnel ?? []).map((f: { step: string; n: number }, i: number, arr: { n: number }[]) => {
                const top = Math.max(Number(arr[0]?.n ?? 0), 1);
                return (
                  <li key={f.step} className="text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-700">{f.step}</span>
                      <span className="font-bold text-slate-900">
                        {f.n} <span className="text-xs font-semibold text-slate-500">{Math.round((Number(f.n) / top) * 100)}%</span>
                      </span>
                    </div>
                    <div className="mt-1 h-2.5 rounded-full bg-slate-100">
                      <div className="h-2.5 rounded-full bg-brand-500" style={{ width: `${Math.max(2, Math.round((Number(f.n) / top) * 100))}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="People who paid" value={d.payers ?? 0} />
            <Stat label="Bought more than once" value={d.repeat_buyers ?? 0} note="A sign the points are worth it" />
            <Stat label="Average per paying person" value={Number(d.payers) > 0 ? naira(Math.round(d.revenue_kobo / 100 / d.payers)) : "—"} />
            <Stat label="Money in, all time" value={naira((d.revenue_kobo ?? 0) / 100)} tone="green" />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <CountList title="Connection requests that were answered or are waiting" data={d.requests} />
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="font-bold text-slate-900">Money in per week (last 12 weeks)</p>
              <ul className="mt-2 space-y-1.5 text-sm">
                {(d.weekly_money ?? []).length === 0 && <li className="text-slate-500">No purchases yet.</li>}
                {(d.weekly_money ?? []).map((w: { week: string; amount_kobo: number }) => (
                  <li key={w.week} className="flex justify-between gap-3">
                    <span className="text-slate-700">Week of {w.week}</span>
                    <span className="font-bold text-slate-900">{naira(w.amount_kobo / 100)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="font-bold text-slate-900">Points sold and spent per week (last 8 weeks)</p>
            <p className="mt-1 text-xs text-slate-500">If spending stays below selling for long, people are stocking up. If spending is higher, they come back to buy.</p>
            <ul className="mt-2 space-y-1.5 text-sm">
              {(d.weekly_points ?? []).length === 0 && <li className="text-slate-500">Nothing recorded yet.</li>}
              {(d.weekly_points ?? []).map((w: { week: string; spent: number; sold: number }) => (
                <li key={w.week} className="flex justify-between gap-3">
                  <span className="text-slate-700">Week of {w.week}</span>
                  <span className="text-slate-900">
                    <b>{w.sold}</b> sold · <b>{w.spent}</b> spent
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-xs text-slate-500">
            Note: a request nobody answers is removed after 3 days and the point is returned, so these counts show requests that
            are waiting, accepted or declined, not every request ever sent.
          </p>
        </div>
      )}

      {/* WARNING FLAGS */}
      {!error && tab === "flags" && (
        <div className="mt-6 space-y-4">
          <p className="max-w-3xl text-sm text-slate-600">
            Patterns worth a look. A flag is not proof of anything: open the person, read what they did, then decide. These lists
            are also counted in your daily audit email.
          </p>
          {(d.flags ?? []).map((f: { key: string; title: string; help: string; people: { id: string; name: string; detail: string }[] }) => (
            <div key={f.key} className={`rounded-2xl border p-4 ${f.people.length > 0 ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-white"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone={f.people.length > 0 ? "amber" : "live"}>{f.people.length > 0 ? `${f.people.length} to look at` : "All clear"}</Pill>
                <p className="font-bold text-slate-900">{f.title}</p>
              </div>
              <p className="mt-1 text-xs text-slate-600">{f.help}</p>
              {f.people.length > 0 && (
                <ul className="mt-2 divide-y divide-amber-100 text-sm">
                  {f.people.map((p, i) => (
                    <li key={`${p.id}-${i}`} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                      <Link href={`/admin/audit/person/${p.id}`} className="font-semibold text-brand-700">
                        {p.name}
                      </Link>
                      <span className="text-slate-700">{p.detail}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}

      {/* DOCUMENTS VIEWED */}
      {!error && tab === "documents" && (
        <div className="mt-6 space-y-6">
          <p className="max-w-3xl text-sm text-slate-600">
            Every time an admin opens someone&apos;s ID document, it is written down here with who looked, whose document and when. If
            anyone ever asks who saw their ID, this is the answer. The same admin opening the same document again within 10 minutes
            counts once.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Documents opened in the last 30 days" value={d.views_30d ?? 0} tone="brand" />
            {(d.by_admin ?? []).map((a: { admin: string; n: number }) => (
              <Stat key={a.admin} label={`Opened by ${a.admin} (30 days)`} value={a.n} />
            ))}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <ul className="divide-y divide-slate-100 text-sm">
              {(d.rows ?? []).length === 0 && <li className="py-4 text-center text-slate-500">Nobody has opened a document since this log began.</li>}
              {(d.rows ?? []).map((r: { at: string; doc_kind: string; person_id: string | null; admin_name: string | null; person_name: string | null }, i: number) => (
                <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-semibold text-slate-900">{r.admin_name ?? "A removed admin"}</span> opened the ID of{" "}
                    {r.person_id && r.person_name ? (
                      <Link href={`/admin/audit/person/${r.person_id}`} className="font-semibold text-brand-700">
                        {r.person_name}
                      </Link>
                    ) : (
                      <span className="font-semibold text-slate-900">a person who left</span>
                    )}
                  </span>
                  <span className="text-xs text-slate-500">{day(r.at)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* CHECKS */}
      {!error && tab === "checks" && (
        <div className="mt-6 space-y-4">
          {[
            {
              ok: Number(d.ledger_total) === Number(d.in_circulation),
              title: "Points record adds up",
              text: `${d.ledger_total} points recorded, ${d.in_circulation} held by people.`,
            },
            {
              ok: Number(d.ledger_purchase_points) <= Number(d.paid_points),
              title: "Points sold match purchases",
              text: `Paid purchases total ${d.paid_points} points. The ledger shows ${d.ledger_purchase_points} points added by purchase or by hand since it began (earlier purchases are not in it).`,
            },
            {
              ok: Number(d.paid_without_date) === 0,
              title: "Every paid purchase has a date",
              text: `${d.paid_without_date} paid purchases are missing a paid date.`,
            },
            {
              ok: Number(d.waiting_over_hour) === 0,
              title: "No checkout stuck for over an hour",
              text: `${d.waiting_over_hour} started over an hour ago and never confirmed. See Admin: payments.`,
            },
            {
              ok: (d.mismatches ?? []).length === 0,
              title: "Paystack amounts matched what we asked for",
              text: `${(d.mismatches ?? []).length} payment(s) where Paystack reported a different amount.`,
            },
          ].map((c) => (
            <div key={c.title} className={`rounded-2xl border p-4 ${c.ok ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50"}`}>
              <div className="flex items-center gap-2">
                <Pill tone={c.ok ? "live" : "red"}>{c.ok ? "OK" : "Look at this"}</Pill>
                <p className="font-bold text-slate-900">{c.title}</p>
              </div>
              <p className="mt-1 text-sm text-slate-700">{c.text}</p>
            </div>
          ))}
          {(d.mismatches ?? []).length > 0 && (
            <div className="rounded-2xl border border-red-200 bg-white p-4">
              <p className="font-bold text-slate-900">Amount mismatches</p>
              <ul className="mt-2 space-y-2 text-sm">
                {(d.mismatches ?? []).map((m: { at: string; tx_ref: string; expected_kobo: number; squad_amount: number; note: string }, i: number) => (
                  <li key={i}>
                    <span className="break-all font-semibold text-slate-900">{m.tx_ref}</span> · we asked {naira(m.expected_kobo / 100)}, Paystack said {naira(m.squad_amount / 100)} · {day(m.at)}
                    <span className="block text-xs text-slate-600">{m.note} Check it in the Paystack dashboard.</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-xs text-slate-500">Money handed back so far, all time: {naira((d.refunded_kobo ?? 0) / 100)}.</p>
        </div>
      )}
    </main>
  );
}
