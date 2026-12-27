import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Pill } from "@/components/ui";
import { naira } from "@/lib/groups";
import PaymentActions from "./PaymentActions";
import DismissAll from "./DismissAll";
import RpcButton from "@/components/RpcButton";

type Row = {
  id: string;
  tx_ref: string;
  user_id: string | null;
  account_left?: boolean;
  person_name: string | null;
  person_email: string | null;
  plan_id: string;
  points: number;
  amount_kobo: number;
  status: string;
  created_at: string;
  paid_at: string | null;
  credited_by_hand: boolean;
  credit_note: string | null;
  stuck: boolean;
  dismissed?: boolean;
  dismissed_at?: string | null;
  dismissed_note?: string | null;
};

const TABS = [
  { key: "stuck", label: "Needs a look" },
  { key: "paid", label: "Successful" },
  { key: "dismissed", label: "Never paid" },
  { key: "all", label: "All" },
] as const;

const day = (d: string) =>
  new Date(d).toLocaleString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

export default async function AdminPaymentsPage({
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

  const tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as string) : "stuck";
  const [{ data }, { data: countData }] = await Promise.all([
    supabase.rpc("admin_list_payments", { p_filter: tab }),
    supabase.rpc("admin_payment_counts"),
  ]);
  const rows = (Array.isArray(data) ? data : []) as Row[];
  const counts = (countData ?? {}) as Record<string, number>;

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm font-semibold text-brand-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">Admin: payments</h1>
      <p className="mt-1 max-w-3xl text-slate-600">
        Every Connect Points purchase. When someone taps Buy, a payment is created here as &quot;started&quot;. It turns
        &quot;Successful&quot; by itself when Paystack confirms it. &quot;Needs a look&quot; lists payments started more than 15
        minutes ago that were never confirmed. Most are people who closed the page without paying. A few may be people who
        paid and got nothing: if someone writes to you, find their payment here. Press <b>Check with Paystack</b>{" "}
        first: it asks Paystack directly and adds the points if the payment really went through. If Paystack says the
        person never paid, press <b>Dismiss</b>: the card moves to <b>Never paid</b>, where you can put it back if you
        change your mind. <b>All</b> shows everything.
      </p>

      <div className="mt-5 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/admin/payments?tab=${t.key}`}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${
              tab === t.key ? "bg-brand-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"
            }`}
          >
            {t.label}
            <span
              className={`ml-1.5 rounded-full px-1.5 py-0.5 text-xs font-bold ${
                tab === t.key
                  ? "bg-white/25 text-white"
                  : t.key === "stuck" && (counts.stuck ?? 0) > 0
                    ? "bg-amber-100 text-amber-800"
                    : "bg-slate-100 text-slate-600"
              }`}
            >
              {counts[t.key] ?? 0}
            </span>
          </Link>
        ))}
      </div>

      {tab === "stuck" && rows.length > 0 && <DismissAll />}

      <div className="mt-6 grid items-start gap-4 lg:grid-cols-2">
        {rows.length === 0 && (
          <p className="rounded-2xl bg-slate-50 p-6 text-center text-slate-600">
            {tab === "stuck"
              ? "Nothing needs a look. Every started payment was confirmed."
              : tab === "dismissed"
                ? "No payment has been dismissed yet."
                : "Nothing here."}
          </p>
        )}
        {rows.map((r) => (
          <article key={r.id} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-card">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={r.status === "paid" ? "live" : r.dismissed ? "slate" : r.stuck ? "amber" : "slate"}>
                {r.status === "paid" ? "Successful" : r.dismissed ? "Dismissed (never paid)" : r.stuck ? "Not confirmed" : "Just started"}
              </Pill>
              {r.credited_by_hand && <Pill tone="brand">Added by hand</Pill>}
              <span className="text-xs text-slate-500">{day(r.created_at)}</span>
            </div>
            <p className="mt-2 text-lg font-extrabold text-slate-900">
              {naira(r.amount_kobo / 100)} <span className="text-sm font-semibold text-slate-500">for {r.points} points · {r.plan_id}</span>
            </p>
            <p className="mt-1 text-sm text-slate-700">
              {r.user_id ? (
                <Link href={`/admin/people/${r.user_id}?from=${encodeURIComponent(`/admin/payments?tab=${tab}`)}`} className="font-semibold text-brand-700">
                  {r.person_name || "Unknown person"}
                </Link>
              ) : (
                <span className="font-semibold text-slate-900">{r.person_name || "Unknown person"} (left the app)</span>
              )}
              {r.person_email ? ` · ${r.person_email}` : ""}
            </p>
            <p className="mt-1 break-all text-xs text-slate-500">Reference: {r.tx_ref}</p>
            {r.paid_at && <p className="text-xs text-slate-500">Paid: {day(r.paid_at)}</p>}
            {r.credit_note && <p className="mt-2 rounded-lg bg-slate-50 p-2.5 text-sm text-slate-700">Your note: {r.credit_note}</p>}
            {r.dismissed && r.dismissed_at && <p className="text-xs text-slate-500">Dismissed: {day(r.dismissed_at)}</p>}
            {r.dismissed && r.dismissed_note && (
              <p className="mt-1 text-xs text-slate-500">Reason: {r.dismissed_note}</p>
            )}
            {r.status !== "paid" && !r.dismissed && <PaymentActions id={r.id} txRef={r.tx_ref} />}
            {r.status !== "paid" && r.dismissed && (
              <div className="mt-3">
                <RpcButton
                  fn="admin_restore_payment"
                  args={{ p_id: r.id }}
                  tone="soft"
                  confirm="Put this payment back under Needs a look? Use this if the person says they did pay."
                  confirmTitle="Put it back?"
                  confirmLabel="Yes, put it back"
                >
                  Put back
                </RpcButton>
              </div>
            )}
          </article>
        ))}
      </div>
    </main>
  );
}
