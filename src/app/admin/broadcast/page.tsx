import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { dayTime } from "@/lib/adminHistory";
import BroadcastForm from "./BroadcastForm";

type Sent = {
  id: string;
  at: string;
  audience: string;
  message: string;
  link: string | null;
  recipients: number;
  also_email: boolean;
  admin_name: string | null;
};

export default async function AdminBroadcastPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");

  const { data } = await supabase.rpc("admin_list_broadcasts");
  const sent = (Array.isArray(data) ? data : []) as Sent[];

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm font-semibold text-brand-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">Admin: announcements</h1>
      <p className="mt-1 max-w-3xl text-slate-600">
        Tell people about a change: new pricing, planned downtime, new rules. It appears in their notification bell.
        You can send 3 a day, so people are not flooded. Every announcement is saved in the action history.
      </p>

      <div className="mt-6 grid items-start gap-8 lg:grid-cols-2">
      <BroadcastForm />
      <div>

      <h2 className="text-xl font-extrabold text-slate-900">Sent so far</h2>
      <ul className="mt-3 flex flex-col gap-3">
        {sent.length === 0 && <li className="rounded-2xl bg-slate-50 p-6 text-center text-slate-600">Nothing sent yet.</li>}
        {sent.map((s) => (
          <li key={s.id} className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="whitespace-pre-line text-sm text-slate-800">{s.message}</p>
            <p className="mt-1 text-xs text-slate-500">
              To {s.audience} ({s.recipients} people){s.also_email ? " · also emailed" : ""} · by{" "}
              {s.admin_name || "an admin"} · {dayTime(s.at)}
            </p>
          </li>
        ))}
      </ul>
      </div>
      </div>
    </main>
  );
}
