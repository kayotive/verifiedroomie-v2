import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, Pill, timeAgo } from "@/components/ui";
import { HomeIcon } from "@/components/icons";
import DeleteApartment from "./DeleteApartment";
import RpcButton from "@/components/RpcButton";
import { Avatar } from "@/components/ui";
import { GROUP_TYPE_LABELS, groupPlace, naira } from "@/lib/groups";
import { VACANT_STATUS_LABELS, vacantTone } from "@/lib/vacant";

type Apt = {
  id: string;
  apartment_type: string;
  state: string;
  area: string;
  yearly_rent: number;
  status: string;
  admin_note: string | null;
  approved: boolean;
  stale: boolean;
  cover_path: string | null;
  contact_count: number;
  created_at: string;
};

type Ask = {
  id: string;
  apartment_id: string;
  area: string;
  state: string;
  group_size: number;
  group_gender: string;
  solo: boolean;
  group_total_rent: number;
  group_hub: string;
  group_area: string | null;
  group_type: string;
  asker_first_name: string;
  asker_photo: string | null;
  created_at: string;
  replied_at: string | null;
  refunded: boolean;
};

export default async function AgentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: me } = await supabase
    .from("profiles")
    .select("user_type, id_verified, full_name, founding_agent")
    .eq("id", user.id)
    .single();
  if (!me?.user_type) redirect("/onboarding");
  if (me.user_type !== "agent") redirect(me.user_type === "owner" ? "/dashboard" : "/feed");

  const { data: idReq } = await supabase
    .from("id_verifications")
    .select("status, admin_note")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const [{ data: aptData }, { data: askData }, { data: statData }] = await Promise.all([
    supabase.rpc("my_vacant"),
    supabase.rpc("agent_contacts"),
    supabase.rpc("agent_contact_stats"),
  ]);
  const stats = (statData ?? null) as {
    received: number;
    replied: number;
    waiting: number;
    taken_back: number;
    rented: number;
  } | null;
  const apts = (aptData ?? []) as Apt[];
  const asks = (askData ?? []) as Ask[];

  const photoUrl = (path: string | null) =>
    path ? supabase.storage.from("listing-media").getPublicUrl(path).data.publicUrl : null;

  const idOk = !!me.id_verified;
  const idPending = !idOk && idReq?.status === "pending";
  const firstName = (me.full_name ?? "").split(" ")[0];

  return (
    <main>
      <section className="border-b border-slate-100 bg-linear-to-b from-brand-50 to-white">
        <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                {firstName ? `Hi ${firstName}, your apartments` : "Your apartments"}
              </h1>
              <p className="mt-1 text-slate-600">
                Post vacant apartments. Groups of people who are looking together can contact you on WhatsApp.
                Posting is free.
              </p>
              {me.founding_agent && (
                <p className="mt-2 inline-flex items-center rounded-full bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-800 ring-1 ring-amber-200">
                  ⭐ Founding agent: thank you for joining us at the start. This label shows on your apartments.
                </p>
              )}
            </div>
            {idOk && (
              <Link
                href="/agent/new"
                className="inline-flex items-center rounded-full bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
              >
                Post an apartment
              </Link>
            )}
          </div>

          {sp.posted === "pending" && (
            <p className="mt-5 rounded-xl bg-green-50 p-3 text-sm font-medium text-green-900">
              Thank you. Our team checks every apartment before it goes live. You will get a notice as soon as
              it is approved.
            </p>
          )}
          {sp.edited === "pending" && (
            <p className="mt-5 rounded-xl bg-green-50 p-3 text-sm font-medium text-green-900">
              Your changes are saved. Our team checks the apartment again, and it goes back live as soon as it is
              approved.
            </p>
          )}
          {sp.posted === "published" && (
            <p className="mt-5 rounded-xl bg-green-50 p-3 text-sm font-medium text-green-900">
              Your apartment is live. Groups that are complete can see it now.
            </p>
          )}

          {!idOk && (
            <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <p className="font-bold text-amber-900">
                {idPending ? "Your ID is being checked" : "Verify your ID to start posting"}
              </p>
              <p className="mt-1 text-sm text-amber-900">
                {idPending
                  ? "We will tell you as soon as it is approved. Then you can post apartments."
                  : idReq?.status === "rejected"
                    ? `Your last ID was not approved${idReq.admin_note ? `: ${idReq.admin_note}` : ""}. Please upload it again.`
                    : "People trust agents who are verified. Upload your ID once and our team will check it. Only our admin team can see it."}
              </p>
              {!idPending && (
                <Link
                  href="/verify"
                  className="mt-3 inline-block rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
                >
                  Verify my ID
                </Link>
              )}
            </div>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        {stats && stats.received > 0 && (
          <div className="mb-8">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { n: stats.received, label: "Groups contacted you", tone: "bg-brand-50 text-brand-900" },
                { n: stats.replied, label: "You replied to", tone: "bg-green-50 text-green-900" },
                { n: stats.waiting, label: "Waiting for your reply", tone: "bg-amber-50 text-amber-900" },
                { n: stats.taken_back, label: "Points taken back (no reply)", tone: "bg-red-50 text-red-900" },
              ].map((s) => (
                <div key={s.label} className={`rounded-2xl p-4 ${s.tone}`}>
                  <p className="text-3xl font-extrabold">{s.n}</p>
                  <p className="mt-1 text-sm font-medium">{s.label}</p>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Replying quickly keeps groups happy. A group leader can take the point back if you do not reply in 3 days.
            </p>
          </div>
        )}
        {apts.length === 0 ? (
          <EmptyState
            icon={HomeIcon}
            title="No apartments yet"
            action={
              idOk ? (
                <Link
                  href="/agent/new"
                  className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
                >
                  Post your first apartment
                </Link>
              ) : undefined
            }
          >
            {idOk
              ? "Add photos and the details of a vacant apartment. It takes a few minutes."
              : "Once your ID is approved you can post your first apartment here."}
          </EmptyState>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {apts.map((a) => {
              const cover = photoUrl(a.cover_path);
              const live = a.status === "published";
              return (
                <article key={a.id} className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-card">
                  {cover && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cover} alt="" className="h-44 w-full object-cover" />
                  )}
                  <div className="p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Pill tone={vacantTone(a.status, a.stale)}>
                        {a.stale ? "Please confirm it is still available" : (VACANT_STATUS_LABELS[a.status] ?? a.status)}
                      </Pill>
                      <Pill tone="brand">{GROUP_TYPE_LABELS[a.apartment_type] ?? a.apartment_type}</Pill>
                      <Pill>📍 {groupPlace(a.state, a.area)}</Pill>
                    </div>
                    <p className="mt-3 text-2xl font-extrabold text-slate-900">
                      {naira(a.yearly_rent)}
                      <span className="text-base font-semibold text-slate-500"> / year</span>
                    </p>
                    <p className="mt-1 text-sm text-slate-600">
                      {a.contact_count} {a.contact_count === 1 ? "group has" : "groups have"} contacted you about this.
                    </p>
                    {a.status === "rejected" && a.admin_note && (
                      <p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-sm text-amber-900">
                        Reason: {a.admin_note}. Please fix it and send it again, or delete it.
                      </p>
                    )}
                    {a.status === "pending" && (
                      <p className="mt-2 text-sm text-slate-600">
                        Our team is checking this apartment. It goes live as soon as it is approved.
                      </p>
                    )}
                    <div className="mt-4 grid gap-2 sm:grid-cols-2">
                      {a.approved && (live || a.status === "paused" || a.status === "rented") && (
                        <>
                          {a.stale && (
                            <RpcButton fn="set_vacant_status" args={{ p_id: a.id, p_status: "published" }} tone="green">
                              Still available
                            </RpcButton>
                          )}
                          {live && !a.stale && (
                            <RpcButton fn="set_vacant_status" args={{ p_id: a.id, p_status: "paused" }} tone="soft">
                              Pause
                            </RpcButton>
                          )}
                          {a.status !== "published" && (
                            <RpcButton fn="set_vacant_status" args={{ p_id: a.id, p_status: "published" }} tone="soft">
                              Show it again
                            </RpcButton>
                          )}
                          {a.status !== "rented" && (
                            <RpcButton
                              fn="set_vacant_status"
                              args={{ p_id: a.id, p_status: "rented" }}
                              tone="soft"
                              confirm="Mark this apartment as rented? Groups will no longer see it."
                            >
                              It is rented
                            </RpcButton>
                          )}
                        </>
                      )}
                      {a.status !== "rented" && (
                        <Link
                          href={`/agent/${a.id}/edit`}
                          className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Edit
                        </Link>
                      )}
                      <DeleteApartment id={a.id} />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {asks.length > 0 && (
          <div className="mt-10">
            <h2 className="text-xl font-extrabold text-slate-900">People and groups that asked about your apartments</h2>
            <p className="mt-1 text-sm text-slate-600">
              Only the person who contacts you pays and gets your WhatsApp number: a seeker on their own, or the leader of a group, who may share it with the group. Expect a
              message from the leader on WhatsApp, and decide there or by call whether you want to take them as clients. Tap a face to
              enlarge it.
            </p>
            <div className="mt-4 flex flex-col gap-3">
              {asks.map((k) => (
                <div key={k.id} className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-card">
                  <Avatar src={k.asker_photo} name={k.asker_first_name} size={56} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900">
                      {k.solo ? (
                        <>{k.asker_first_name}, looking to rent on their own</>
                      ) : (
                        <>
                          {k.asker_first_name}, leader of a {k.group_gender === "other" ? "mixed" : k.group_gender} group of{" "}
                          {k.group_size}
                        </>
                      )}
                    </p>
                    <p className="mt-0.5 text-sm text-slate-600">
                      Asked about your apartment in {groupPlace(k.state, k.area)} · {timeAgo(k.created_at)}
                    </p>
                    {!k.solo && (
                      <p className="mt-0.5 text-sm text-slate-600">
                        The group is looking for a {GROUP_TYPE_LABELS[k.group_type] ?? k.group_type} in{" "}
                        {groupPlace(k.group_hub, k.group_area)} · budget {naira(k.group_total_rent)} a year in total
                      </p>
                    )}
                    {k.refunded ? (
                      <p className="mt-2 text-sm font-medium text-red-700">
                        They took the point back because there was no reply.
                      </p>
                    ) : k.replied_at ? (
                      <p className="mt-2 text-sm font-medium text-green-800">You marked this as replied. Thank you.</p>
                    ) : (
                      <div className="mt-2 max-w-xs">
                        <p className="mb-1.5 text-sm text-slate-600">
                          They have your WhatsApp number and will message you. When you have replied to them, tap
                          below. If nobody replies in 3 days, the leader can ask for the point back.
                        </p>
                        <RpcButton fn="mark_contact_replied" args={{ p_contact: k.id }} tone="soft">
                          I replied to them
                        </RpcButton>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
