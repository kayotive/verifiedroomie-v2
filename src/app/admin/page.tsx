import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import AdminTools from "@/components/AdminTools";

// All admin tools in one place, for admins whose dashboard is not their home page.
export default async function AdminHomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");

  return (
    <main className="mx-auto max-w-7xl px-5 pb-12 pt-8 sm:px-8">
      <Link href="/dashboard" className="text-sm font-semibold text-brand-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">Admin tools</h1>
      <p className="mt-1 text-slate-600">Each tool does one job. Open one to get started.</p>
      <AdminTools />
    </main>
  );
}
