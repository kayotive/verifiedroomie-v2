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
        <div className="mt-6 rounded-2xl border border-green-200 bg-green-50 p-4 sm:p-5">
          <p className="font-bold text-green-900">Before you start: make your WhatsApp group (one minute)</p>
          <p className="mt-1 text-sm text-green-900">
            When you accept people, they join one WhatsApp group where you all talk. So create it first and copy its
            link. You will paste the link at the bottom of this page.
          </p>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-green-900">
            <li>
              Open WhatsApp and tap <b>New group</b>. WhatsApp needs one other person to make a group, so pick a friend
              (you can remove them later). Name it, for example, &quot;Yaba roommates&quot;.
            </li>
            <li>
              Open the group, tap its name at the top, then tap <b>Invite to group via link</b> and tap{" "}
              <b>Copy link</b>.
            </li>
            <li>Come back to this page and paste the link in the last box. It starts with https://chat.whatsapp.com/</li>
          </ol>
          <p className="mt-3 text-xs text-green-800">
            Why a group and not your phone number? Your number stays private, everyone you accept lands in the same
            chat, and you can remove anyone from it.
          </p>
        </div>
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