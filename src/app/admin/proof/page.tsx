import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Pill } from "@/components/ui";
import { dayTime } from "@/lib/adminHistory";
import ProofActions from "./ProofActions";

type Open = {
  kind: "listing" | "apartment";
  item_id: string;
  person_id: string;
  person_name: string | null;
  area: string;
  requested_at: string;
  note: string | null;
  days_waiting: number;
  overdue: boolean;
};

export default async function AdminProofPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");

  const { data } = await supabase.rpc("admin_open_proofs");
  const rows = (Array.isArray(data) ? data : []) as Open[];
  const overdue = rows.filter((r) => r.overdue);
  const waiting = rows.filter((r) => !r.overdue);

  const card = (r: Open) => (
    <article key={r.kind + r.item_id} className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-5 pl-7 shadow-card">
      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-2 ${r.overdue ? "bg-red-500" : "bg-amber-400"}`} />
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={r.overdue ? "red" : "amber"}>
          {r.overdue ? `Overdue · ${r.days_waiting} days` : `Waiting · ${r.days_waiting} day${r.days_waiting === 1 ? "" : "s"}`}
        </Pill>
        <Pill tone="brand">{r.kind === "listing" ? "Roommate apartment" : "Agent apartment"}</Pill>
        <Pill>📍 {r.area}</Pill>
      </div>
      <p className="mt-2 text-sm text-slate-700">
        <Link href={`/admin/people/${r.person_id}?from=%2Fadmin%2Fproof`} className="font-semibold text-brand-700">
          {r.person_name || "Unknown person"}
        </Link>{" "}
        was asked for proof on {dayTime(r.requested_at)}.
      </p>
      {r.note && <p className="mt-1 text-sm text-slate-600">Your note: {r.note}</p>}
      <p className="mt-2 text-sm">
        {r.kind === "listing" ? (
          <Link href={`/listings/${r.item_id}?from=duplicates`} className="font-semibold text-brand-700">
            Open the apartment →
          </Link>
        ) : (
          <Link href="/admin/vacant?tab=all" className="font-semibold text-brand-700">
            Open the vacant apartments tool →
          </Link>
        )}
      </p>
      <ProofActions kind={r.kind} id={r.item_id} />
    </article>
  );

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm font-semibold text-brand-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">Admin: proof overdue</h1>
      <p className="mt-1 max-w-3xl text-slate-600">
        Owners and agents you asked for proof. People have 3 days to email it to the support address. When it arrives,
        press <b>Proof received</b>. When 3 days pass with no answer it moves to Overdue and you get a notice each
        morning. Then ask again, or take the apartment down.
      </p>

      <h2 className="mt-8 text-xl font-extrabold text-slate-900">Overdue ({overdue.length})</h2>
      <div className="mt-3 grid items-start gap-4 lg:grid-cols-2">
        {overdue.length === 0 && <p className="rounded-2xl bg-slate-50 p-6 text-center text-slate-600">Nothing overdue.</p>}
        {overdue.map(card)}
      </div>

      <h2 className="mt-8 text-xl font-extrabold text-slate-900">Still within 3 days ({waiting.length})</h2>
      <div className="mt-3 grid items-start gap-4 lg:grid-cols-2">
        {waiting.length === 0 && <p className="rounded-2xl bg-slate-50 p-6 text-center text-slate-600">Nothing waiting.</p>}
        {waiting.map(card)}
      </div>
    </main>
  );
}
