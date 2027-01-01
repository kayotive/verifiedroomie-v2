import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import AdminTools from "@/components/AdminTools";
import { HEARD_FROM, heardFromLabel } from "@/lib/heardFrom";

// All admin tools in one place, for admins whose dashboard is not their home page.
export default async function AdminHomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");

  const { data: srcData } = await supabase.rpc("admin_signup_sources");
  const counts = (srcData ?? {}) as Record<string, number>;
  const total = Object.values(counts).reduce((a, b) => a + Number(b), 0);
  const order = [...HEARD_FROM.map((h) => h.value), "not_said"];
  const rows = order
    .map((k) => ({ k, n: Number(counts[k] ?? 0) }))
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n);

  return (
    <main className="mx-auto max-w-7xl px-5 pb-12 pt-8 sm:px-8">
      <Link href="/dashboard" className="text-sm font-semibold text-brand-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">Admin tools</h1>
      <p className="mt-1 text-slate-600">Each tool does one job. Open one to get started.</p>
      <AdminTools />
      {total > 0 && (
        <section className="mt-8 rounded-3xl border border-slate-200 bg-white p-5">
          <h2 className="font-extrabold text-slate-900">How people found us</h2>
          <p className="mt-1 text-xs text-slate-500">
            From the sign-up question, all members so far ({total}). Members who joined before the question was added show as &quot;Did not say&quot;.
          </p>
          <ul className="mt-3 flex flex-col gap-2">
            {rows.map((r) => (
              <li key={r.k} className="flex items-center gap-3 text-sm">
                <span className="w-36 shrink-0 font-semibold text-slate-800">{heardFromLabel(r.k)}</span>
                <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <span className="block h-full rounded-full bg-brand-600" style={{ width: `${Math.max(3, Math.round((r.n / total) * 100))}%` }} />
                </span>
                <span className="w-16 shrink-0 text-right text-slate-600">{r.n} ({Math.round((r.n / total) * 100)}%)</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
