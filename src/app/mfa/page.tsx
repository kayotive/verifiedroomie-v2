import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { safeReturnPath } from "@/lib/returnTo";
import MfaForm from "./MfaForm";

// The second step of login: the 6-digit code from the authenticator app.
export default async function MfaPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const target = safeReturnPath(next) ?? "/dashboard";
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  // Nothing to confirm (no authenticator set up, or the code was already given)
  if (!aal || aal.nextLevel !== "aal2" || aal.currentLevel === "aal2") redirect(target);

  return <MfaForm next={target} />;
}
