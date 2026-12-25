import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Avatar, Pill } from "@/components/ui";
import { ROLE_LABELS } from "@/lib/roles";

type Found = {
  id: string;
  name: string | null;
  email: string | null;
  user_type: string | null;
  photo: string | null;
  is_suspended: boolean;
  id_verified: boolean;
  joined_at: string;
};

export default async function AdminPeoplePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");

  const { data } = q.length >= 2 ? await supabase.rpc("admin_find_people", { p_q: q }) : { data: [] };
  const people = (Array.isArray(data) ? data : []) as Found[];

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm font-semibold text-brand-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">Admin: find a person</h1>
      <p className="mt-1 max-w-3xl text-slate-600">
        Type a name or an email address. Open the person to see their role, points, ID status, apartments, reports,
        payments and everything admins have done about them, all in one place.
      </p>

      <form action="/admin/people" className="mt-5 flex gap-2">
        <input
          name="q"
          defaultValue={q}
          autoFocus
          placeholder="Name or email"
          className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3 text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
        />
        <button className="rounded-xl bg-brand-600 px-5 py-3 font-semibold text-white hover:bg-brand-700">Search</button>
      </form>

      {q.length > 0 && q.length < 2 && <p className="mt-4 text-sm text-slate-600">Type at least 2 letters.</p>}
      {q.length >= 2 && (
        <ul className="mt-6 grid items-start gap-4 lg:grid-cols-2">
          {people.length === 0 && <li className="rounded-2xl bg-slate-50 p-6 text-center text-slate-600">Nobody found.</li>}
          {people.map((p) => (
            <li key={p.id}>
              <Link
                href={`/admin/people/${p.id}`}
                className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 hover:border-brand-200 hover:shadow-card"
              >
                <Avatar src={p.photo} name={p.name ?? "?"} size={48} />
                <span className="min-w-0">
                  <span className="block truncate font-bold text-slate-900">{p.name || "No name yet"}</span>
                  <span className="block truncate text-sm text-slate-600">{p.email}</span>
                  <span className="mt-1 flex flex-wrap gap-1.5">
                    <Pill tone="brand">{ROLE_LABELS[p.user_type ?? ""] ?? "Not set up"}</Pill>
                    {p.id_verified && <Pill tone="live">ID verified</Pill>}
                    {p.is_suspended && <Pill tone="red">Suspended</Pill>}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
