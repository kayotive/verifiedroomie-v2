import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// First-time setup is only for people who have not chosen "owner" or "seeker" yet.
// Anyone who already finished it is sent to their own home page.
export default async function OnboardingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: p } = await supabase
    .from("profiles")
    .select("user_type")
    .eq("id", user.id)
    .single();

  if (p?.user_type) {
    redirect(p.user_type === "owner" ? "/dashboard" : p.user_type === "agent" ? "/agent" : "/feed");
  }

  return <>{children}</>;
}