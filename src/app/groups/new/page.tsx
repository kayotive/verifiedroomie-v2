import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { GROUP_LOCATIONS } from "@/lib/groups";
import NewGroupForm from "./NewGroupForm";

export default async function NewGroupPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: me } = await supabase
    .from("profiles")
    .select("user_type, gender, photo_status, looking_state, looking_area")
    .eq("id", user.id)
    .single();
  if (!me?.user_type) redirect("/onboarding");
  if (me.user_type === "owner") redirect("/dashboard");

  const { data: myGroupId } = await supabase.rpc("my_group_id");
  if (myGroupId) redirect(`/groups/${myGroupId}`);

  const blocked =
    me.photo_status !== "approved"
      ? "Your profile photo must be approved before you can start a group. Please check back once it has been reviewed."
      : !me.gender
        ? "Please add your gender to your profile first, so we can match you with people of the same gender."
        : "";

  const inHub = GROUP_LOCATIONS.some((l) => l.state === me.looking_state);

  return (
    <main className="mx-auto max-w-2xl px-5 py-8 sm:px-8">
      <Link href="/groups" className="text-sm font-semibold text-brand-700 hover:text-brand-800">
        ← All groups
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900">Start a group</h1>
      <p className="mt-1 text-slate-600">
        Tell people what you are looking for. Others of your gender can ask to join, and you choose who comes
        in. Starting a group is free.
      </p>

      {!blocked && (
        <p className="mt-6 rounded-2xl border border-green-200 bg-green-50 p-4 text-sm text-green-900">
          <b>You do not need a WhatsApp group to start.</b> Start your group now. When people join, you can make a
          WhatsApp group for everyone and paste its link on your group page. Your number stays private unless you
          choose to let accepted people message you.
        </p>
      )}

      {blocked ? (
        <p className="mt-6 rounded-2xl bg-amber-50 p-4 text-sm font-medium text-amber-900">{blocked}</p>
      ) : (
        <NewGroupForm
          defaultState={inHub ? (me.looking_state as string) : ""}
          defaultArea={inHub ? ((me.looking_area as string | null) ?? "") : ""}
        />
      )}
    </main>
  );
}