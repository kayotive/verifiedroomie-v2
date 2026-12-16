import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import TwoStepManager from "./TwoStepManager";

// Where an admin sets up (or changes) two-step login with an authenticator app.
export default async function AdminSecurityPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");

  const { data: f } = await supabase.auth.mfa.listFactors();
  const devices = (f?.totp ?? []).map((d) => ({
    id: d.id,
    name: d.friendly_name || "Authenticator",
    added: d.created_at,
  }));
  const { data: required } = await supabase.rpc("admin_mfa_required");

  return (
    <main className="mx-auto max-w-xl px-5 pb-12 pt-8">
      <Link href="/admin" className="text-sm font-semibold text-brand-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">Two-step login</h1>
      <p className="mt-1 text-slate-600">
        After your email and password, the app asks for a 6-digit code from an authenticator app on your phone. Only
        you have the phone, so a stolen password alone cannot open the admin tools.
      </p>
      <TwoStepManager devices={devices} required={required === true} />
    </main>
  );
}
