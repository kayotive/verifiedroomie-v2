import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/ui";
import { UsersIcon } from "@/components/icons";
import UserCard from "./UserCard";
import type { AdminUser } from "./types";

const PAGE_SIZE = 12;
const TABS = [
  { key: "all", role: "any", label: "All users" },
  { key: "owners", role: "owner_listed", label: "Owners with apartments" },
  { key: "owners-no-listing", role: "owner_unlisted", label: "Owners without apartments" },
  { key: "seekers", role: "seeker", label: "Seekers" },
  { key: "agents", role: "agent", label: "Agents" },
  { key: "inactive", role: "inactive", label: "Inactive 2+ weeks" },
] as const;

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const tab = TABS.find((t) => t.key === sp.tab) ?? TABS[0];
  const q = (sp.q ?? "").trim().slice(0, 80);
  const page = Math.max(1, parseInt(sp.page ?? "1") || 1);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");

  const { data, error } = await supabase.rpc("admin_list_users", {
    p_role: tab.role,
    p_q: q,
    p_limit: PAGE_SIZE,
    p_offset: (page - 1) * PAGE_SIZE,
  });
  const res = (data ?? { total: 0, rows: [] }) as { total: number; rows: AdminUser[] };
  const rows = res.rows ?? [];
  const total = Number(res.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // Counts for the tab labels
  const counts = await Promise.all(
    TABS.map(async (t) => {
      const { data: c } = await supabase.rpc("admin_list_users", { p_role: t.role, p_q: "", p_limit: 1, p_offset: 0 });
      return Number((c as { total?: number } | null)?.total ?? 0);
    })
  );

  function href(over: { tab?: string; page?: number }) {
    const params = new URLSearchParams();
    params.set("tab", over.tab ?? tab.key);
    if (q && !over.tab) params.set("q", q);
    if (over.page && over.page > 1) params.set("page", String(over.page));
    return `/admin/users?${params.toString()}`;
  }
  const backTo = href({ page });

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm font-semibold text-brand-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">Admin: view all users</h1>
      <p className="mt-1 max-w-3xl text-slate-600">
        Every owner, seeker and agent on the app, as cards the way members see each other. Open a card to see the full
        profile, the apartment, and to take action (suspend, reinstate, review the photo, verify or remove an apartment).
      </p>

      <nav className="mt-6 flex flex-wrap gap-2" aria-label="Groups">
        {TABS.map((t, i) => (
          <Link
            key={t.key}
            href={href({ tab: t.key })}
            className={`rounded-full px-5 py-2 text-sm font-semibold ${
              t.key === tab.key ? "bg-brand-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-brand-50"
            }`}
          >
            {t.label} ({counts[i]})
          </Link>
        ))}
      </nav>

      <form action="/admin/users" className="mt-4 flex gap-2">
        <input type="hidden" name="tab" value={tab.key} />
        <input
          name="q"
          defaultValue={q}
          placeholder={`Search ${tab.label.toLowerCase()} by name or email`}
          className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3 text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
        />
        <button className="rounded-xl bg-brand-600 px-5 py-3 font-semibold text-white hover:bg-brand-700">Search</button>
      </form>

      {error ? (
        <p className="mt-6 rounded-2xl bg-red-50 p-4 text-sm text-red-700">Could not load users: {error.message}</p>
      ) : rows.length === 0 ? (
        <div className="mt-6">
          <EmptyState icon={UsersIcon} title="Nobody here">
            {q ? "No one matches that search." : `No ${tab.label.toLowerCase()} yet.`}
          </EmptyState>
        </div>
      ) : (
        <>
          <p className="mt-5 text-sm font-medium text-slate-600">
            {total} {tab.label.toLowerCase()}
            {q ? ` match “${q}”` : ""} · {tab.key === "inactive" ? "longest away first" : "newest first"}
          </p>
          <ul className="mt-3 grid items-start gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {rows.map((u) => {
              const cover = u.listing?.cover
                ? supabase.storage.from("listing-media").getPublicUrl(u.listing.cover).data.publicUrl
                : null;
              return <UserCard key={u.id} u={u} coverUrl={cover} backTo={backTo} />;
            })}
          </ul>
          {totalPages > 1 && (
            <div className="mt-8 flex items-center justify-center gap-3 text-sm font-semibold">
              {page > 1 && (
                <Link href={href({ page: page - 1 })} className="rounded-xl border border-slate-300 px-4 py-2 text-slate-700 hover:bg-slate-50">
                  ← Previous
                </Link>
              )}
              <span className="text-slate-600">
                Page {page} of {totalPages}
              </span>
              {page < totalPages && (
                <Link href={href({ page: page + 1 })} className="rounded-xl border border-slate-300 px-4 py-2 text-slate-700 hover:bg-slate-50">
                  Next →
                </Link>
              )}
            </div>
          )}
        </>
      )}
    </main>
  );
}
