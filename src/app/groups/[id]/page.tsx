import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Avatar, Pill, timeAgo } from "@/components/ui";
import RpcButton from "@/components/RpcButton";
import HousedPicker from "./HousedPicker";
import {
  GROUP_STATUS_LABELS,
  GROUP_TYPE_LABELS,
  genderWord,
  groupPlace,
  naira,
} from "@/lib/groups";
import EditGroup from "./EditGroup";
import GroupReport from "./GroupReport";
import InvitePanel from "./InvitePanel";

const occupationLabels: Record<string, string> = {
  student: "Student",
  nysc_corper: "NYSC Corper",
  professional: "Professional",
  other: "Other",
};
const smokingLabels: Record<string, string> = { non_smoker: "Non-smoker", smoker: "Smoker" };

const REQUEST_DAYS = 3;
function expiryText(createdAt: string) {
  const left = new Date(createdAt).getTime() + REQUEST_DAYS * 86400000 - Date.now();
  if (left <= 0) return "Expiring soon";
  // Count down in whole days and hours, rounding down, so it visibly changes every hour
  const days = Math.floor(left / 86400000);
  const hours = Math.floor((left % 86400000) / 3600000);
  if (days >= 1) {
    const d = `${days} ${days === 1 ? "day" : "days"}`;
    return hours > 0 ? `Expires in ${d} ${hours} ${hours === 1 ? "hour" : "hours"}` : `Expires in ${d}`;
  }
  if (hours >= 1) return `Expires in ${hours} ${hours === 1 ? "hour" : "hours"}`;
  return "Expires in less than an hour";
}

type Person = {
  user_id: string;
  first_name: string;
  age: number | null;
  gender: string | null;
  occupation: string | null;
  religion: string | null;
  smoking: string | null;
  avatar_url: string | null;
  bio: string | null;
};
type Member = Person & { role: "owner" | "member"; whatsapp?: string | null };
type Request = Person & { request_id: string; created_at: string };
type Detail = {
  id: string;
  owner_id: string;
  state: string;
  area: string | null;
  apartment_type: string;
  total_rent: number;
  per_person: number;
  people_needed: number;
  member_count: number;
  slots_left: number;
  gender: string;
  about: string;
  status: "open" | "full" | "paused" | "housed" | "closed";
  admin_hidden: boolean;
  created_at: string;
  my_role: "owner" | "member" | null;
  my_request: "pending" | "accepted" | "rejected" | null;
  members: Member[];
  requests: Request[] | null;
  link: string | null;
  has_link?: boolean;
  share_leader_number?: boolean | null;
  leader_whatsapp?: string | null;
  viewer_is_admin: boolean;
};

function PersonLine({ p }: { p: Person }) {
  const bits = [
    p.gender ? genderWord[p.gender] : null,
    p.occupation ? occupationLabels[p.occupation] : null,
    p.smoking ? smokingLabels[p.smoking] : null,
  ].filter(Boolean);
  return (
    <div className="flex min-w-0 items-start gap-3">
      <Avatar src={p.avatar_url} name={p.first_name} size={48} />
      <div className="min-w-0">
        <p className="font-bold text-slate-900">
          {p.first_name}
          {p.age ? `, ${p.age}` : ""}
        </p>
        {bits.length > 0 && <p className="text-xs text-slate-500">{bits.join(" · ")}</p>}
        {p.bio && <p className="mt-1 line-clamp-3 text-sm text-slate-600">{p.bio}</p>}
      </div>
    </div>
  );
}

export default async function GroupPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: me } = await supabase
    .from("profiles")
    .select("user_type, connect_points, photo_status")
    .eq("id", user.id)
    .single();
  if (!me?.user_type) redirect("/onboarding");

  const { data } = await supabase.rpc("get_group_detail", { p_group: id });
  const g = (data ?? null) as Detail | null;

  if (!g) {
    return (
      <main className="mx-auto max-w-xl px-5 py-16 text-center sm:px-8">
        <h1 className="text-2xl font-extrabold text-slate-900">This group is not available</h1>
        <p className="mt-2 text-slate-600">
          It may be full, closed, or no longer open to you. There are more groups waiting.
        </p>
        <Link
          href="/groups"
          className="mt-6 inline-block rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
        >
          See all groups
        </Link>
      </main>
    );
  }

  // Where "Back" and the X lead. Only admins who came from the admin screens get this.
  const tab = ["live", "full", "ended"].includes(sp.tab ?? "") ? (sp.tab as string) : "live";
  const backHref = !g.viewer_is_admin
    ? null
    : sp.from === "admin"
      ? `/admin/groups?tab=${tab}`
      : sp.from === "reports"
        ? "/admin/reports"
        : null;
  const backText = sp.from === "reports" ? "← Back to the report" : "← Back to groups admin";
  const ended = g.status === "closed" || g.status === "housed";
  type Past = {
    user_id: string;
    role: "owner" | "member";
    full_name: string;
    age: number | null;
    gender: string | null;
    occupation: string | null;
    avatar_url: string | null;
  };
  let pastPeople: Past[] = [];
  if (g.viewer_is_admin && ended) {
    const { data: hist } = await supabase.rpc("admin_group_history", { p_group: g.id });
    pastPeople = (Array.isArray(hist) ? hist : []) as Past[];
  }

  const isOwner = g.my_role === "owner";
  const isMember = g.my_role === "member";
  const inside = isOwner || isMember;
  const requests = g.requests ?? [];
  const live = g.status === "open" || g.status === "full" || g.status === "paused";
  const owner = g.members.find((m) => m.role === "owner");
  const canAsk = !inside && g.status === "open" && !g.my_request && me.user_type === "seeker";

  return (
    <main className="mx-auto max-w-3xl px-5 py-8 sm:px-8">
      <div className="flex items-center justify-between gap-3">
        <Link
          href={backHref ?? "/groups"}
          className="text-sm font-semibold text-brand-700 hover:text-brand-800"
        >
          {backHref ? backText : "← All groups"}
        </Link>
        {backHref && (
          <Link
            href={backHref}
            aria-label="Close and go back"
            className="rounded-full p-2 text-xl leading-none text-slate-500 hover:bg-slate-100"
          >
            ✕
          </Link>
        )}
      </div>

      {g.viewer_is_admin && (
        <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-900">
          Admin view. {g.admin_hidden ? "This group is hidden from members. " : ""}
          {ended ? "This group has ended. " : ""}
          <Link href={backHref ?? "/admin/groups"} className="font-bold underline">
            {backHref ? "Back to where you came from" : "Open the groups admin"}
          </Link>
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Pill tone={g.status === "open" ? "green" : g.status === "paused" ? "amber" : "slate"}>
          {GROUP_STATUS_LABELS[g.status] ?? g.status}
        </Pill>
        <Pill tone="brand">{GROUP_TYPE_LABELS[g.apartment_type] ?? g.apartment_type}</Pill>
        <Pill>📍 {groupPlace(g.state, g.area)}</Pill>
        <Pill>{g.gender === "other" ? "Other" : g.gender === "male" ? "Men only" : "Women only"}</Pill>
      </div>

      <div className="mt-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-card sm:p-6">
        <p className="text-3xl font-extrabold text-slate-900">
          {naira(g.per_person)}
          <span className="text-base font-semibold text-slate-500"> / year each</span>
        </p>
        <p className="mt-1 text-sm text-slate-600">
          {naira(g.total_rent)} a year, shared by {g.people_needed} people.
        </p>

        <div className="mt-4">
          <p className="text-sm font-semibold text-slate-700">
            {g.member_count} of {g.people_needed} places taken
            {g.slots_left > 0 && (
              <span className="font-normal text-slate-500">
                {" "}
                · {g.slots_left} {g.slots_left === 1 ? "place" : "places"} left
              </span>
            )}
          </p>
          <div className="mt-2 flex gap-1.5" aria-hidden="true">
            {Array.from({ length: g.people_needed }).map((_, i) => (
              <span
                key={i}
                className={`h-2 flex-1 rounded-full ${i < g.member_count ? "bg-brand-600" : "bg-slate-200"}`}
              />
            ))}
          </div>
        </div>

        <p className="mt-5 whitespace-pre-line text-slate-800">{g.about}</p>
        <p className="mt-3 text-xs text-slate-500">Started {timeAgo(g.created_at)}</p>
      </div>

      {/* WhatsApp: only people inside the group (and admins) ever receive the link */}
      {g.link && (
        <div className="mt-5 rounded-3xl border border-green-200 bg-green-50 p-5">
          <p className="font-bold text-green-900">
            {inside ? "Your group's WhatsApp chat" : "The group's WhatsApp chat"}
          </p>
          <p className="mt-1 text-sm text-green-900">
            {inside
              ? "Use it to get to know each other and plan together. Only people in this group can see this link."
              : "Only people in this group and admins can see this link."}
          </p>
          <a
            href={g.link}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-block rounded-xl bg-green-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-green-700"
          >
            Open the WhatsApp group
          </a>
        </div>
      )}

      {/* No group chat yet: the leader is told what to do, members are told how to reach the leader */}
      {isOwner && !g.link && live && (
        <div className="mt-5 rounded-3xl border border-green-200 bg-green-50 p-5">
          <p className="font-bold text-green-900">Make your group chat on WhatsApp</p>
          <p className="mt-1 text-sm text-green-900">
            Once people join, put everyone in one WhatsApp group and paste its invite link on this page. It takes a
            minute:
          </p>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-green-900">
            <li>
              In WhatsApp tap <b>New group</b>, pick one person (you can remove them later) and name it.
            </li>
            <li>
              Open the group, tap its name, then <b>Invite to group via link</b> and <b>Copy link</b>.
            </li>
            <li>
              Come back here, tap <b>Change the details of my group</b> below and paste the link.
            </li>
          </ol>
          <p className="mt-3 text-xs text-green-800">
            {g.share_leader_number === false
              ? "People you accept cannot message you, but you can message them from the list below. You can let them reach you by ticking the WhatsApp box in the group details."
              : "People you accept can message you on WhatsApp, and you can message them from the list below. They never see each other's numbers."}
          </p>
        </div>
      )}
      {isMember && g.leader_whatsapp && (
        <div className="mt-5 rounded-3xl border border-green-200 bg-green-50 p-5">
          <p className="font-bold text-green-900">{g.link ? "Your group leader" : "The group chat is not ready yet"}</p>
          <p className="mt-1 text-sm text-green-900">
            {g.link
              ? "You can also message your group leader directly on WhatsApp."
              : "Your group leader will add the WhatsApp group soon. Meanwhile you can message the leader on WhatsApp."}{" "}
            Only the leader&apos;s number is shown. You never see other members&apos; numbers.
          </p>
          <a
            href={`https://wa.me/${g.leader_whatsapp}?text=${encodeURIComponent("Hi, I am in your VerifiedRoomie group.")}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-block rounded-xl bg-green-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-green-700"
          >
            Message the leader on WhatsApp
          </a>
        </div>
      )}
      {isMember && !g.link && !g.leader_whatsapp && (
        <div className="mt-5 rounded-3xl border border-green-200 bg-green-50 p-5">
          <p className="font-bold text-green-900">The group chat is not ready yet</p>
          <p className="mt-1 text-sm text-green-900">
            Your group leader will add the WhatsApp group soon, and the link will appear here.
          </p>
        </div>
      )}

      {/* Someone who is not in the group yet */}
      {!inside && !g.viewer_is_admin && (
        <div className="mt-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-card">
          {g.my_request === "pending" ? (
            <>
              <p className="font-bold text-slate-900">Request sent</p>
              <p className="mt-1 text-sm text-slate-600">
                The group owner will accept or decline. If nobody answers, the request ends after{" "}
                {REQUEST_DAYS} days and your Connect Point comes back.
              </p>
              <RpcButton
                fn="cancel_join_request"
                args={{ p_group: g.id }}
                tone="soft"
                confirm="Cancel your request? Your Connect Point will not be returned."
                className="mt-3 max-w-xs"
              >
                Cancel my request
              </RpcButton>
            </>
          ) : canAsk ? (
            <>
              <p className="font-bold text-slate-900">Want to join this group?</p>
              <p className="mt-1 text-sm text-slate-600">
                Asking to join costs 1 Connect Point. You have {me.connect_points}.
                {me.connect_points < 1 && " Tap the button to see the packages."}
                {me.photo_status !== "approved" && " Your profile photo must be approved first."}
              </p>
              <p className="mt-2 text-xs text-slate-500">
                If the leader accepts you, the leader will see your WhatsApp number so they can reach you. Other members
                never will.
              </p>
              <RpcButton fn="request_join" args={{ p_group: g.id }} spendsPoint className="mt-3 max-w-xs">
                Ask to join
              </RpcButton>
            </>
          ) : (
            <p className="text-sm text-slate-600">
              {g.status === "open"
                ? "Only people looking for an apartment can join a group."
                : "This group is not taking new people right now."}
            </p>
          )}
        </div>
      )}

      <section className="mt-6">
        <h2 className="text-lg font-bold text-slate-900">
          {ended && g.viewer_is_admin
            ? `People who were in this group (${pastPeople.length})`
            : `People in this group (${g.member_count})`}
        </h2>
        {g.members.length === 0 && pastPeople.length === 0 && (
          <p className="mt-3 rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
            {ended
              ? "This group has ended, so its members were released and are no longer listed."
              : "Nobody has joined yet."}
          </p>
        )}
        {g.members.length === 0 && pastPeople.length > 0 && (
          <div className="mt-3">
            <p className="rounded-2xl bg-amber-50 p-3 text-sm font-medium text-amber-900">
              Record for admins: these people were in the group when it ended.
            </p>
            <ul className="mt-3 flex flex-col gap-3">
              {pastPeople.map((p) => (
                <li key={p.user_id} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
                  <Avatar src={p.avatar_url} name={p.full_name} size={48} />
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900">
                      {p.full_name}
                      {p.age ? `, ${p.age}` : ""}
                      {p.role === "owner" && (
                        <span className="ml-2 rounded-full bg-brand-600 px-2 py-0.5 text-xs font-bold text-white">
                          Started it
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500">
                      {[p.gender ? genderWord[p.gender] : null, p.occupation ? occupationLabels[p.occupation] : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
        <ul className="mt-3 flex flex-col gap-3">
          {g.members.map((m) => (
            <li key={m.user_id} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <PersonLine p={m} />
                <div className="flex shrink-0 flex-col items-end gap-2">
                  {m.role === "owner" && <Pill tone="solid">Started it</Pill>}
                  {isOwner && m.role === "member" && m.whatsapp && (
                    <a
                      href={`https://wa.me/${m.whatsapp}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-xl bg-green-600 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-green-700"
                    >
                      Message on WhatsApp
                    </a>
                  )}
                  {isOwner && m.role === "member" && live && (
                    <RpcButton
                      fn="transfer_group_leadership"
                      args={{ p_group: g.id, p_user: m.user_id }}
                      tone="soft"
                      confirm={`Make ${m.first_name} the leader? You become a normal member, and ${m.first_name} will manage the group.`}
                    >
                      Make leader
                    </RpcButton>
                  )}
                  {isOwner && m.role === "member" && (
                    <RpcButton
                      fn="remove_member"
                      args={{ p_group: g.id, p_user: m.user_id }}
                      tone="danger"
                      confirm={`Remove ${m.first_name} from the group? They cannot ask to join again.`}
                    >
                      Remove
                    </RpcButton>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Waiting requests: only the owner (and admins) ever see this */}
      {(isOwner || g.viewer_is_admin) && requests.length > 0 && (
        <section className="mt-6">
          <h2 className="text-lg font-bold text-slate-900">Waiting to join ({requests.length})</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {requests.map((r) => (
              <li key={r.request_id} className="rounded-2xl border border-brand-200 bg-brand-50/40 p-4">
                <PersonLine p={r} />
                <p className="mt-2 text-xs text-slate-500">
                  Asked {timeAgo(r.created_at)} · {expiryText(r.created_at)}
                </p>
                {isOwner && (
                  <div className="mt-3 flex gap-2">
                    <RpcButton
                      fn="respond_join"
                      args={{ p_request: r.request_id, p_accept: true }}
                      tone="green"
                      className="flex-1"
                    >
                      Accept
                    </RpcButton>
                    <RpcButton
                      fn="respond_join"
                      args={{ p_request: r.request_id, p_accept: false }}
                      tone="soft"
                      confirm={`Decline ${r.first_name}?`}
                      className="flex-1"
                    >
                      Decline
                    </RpcButton>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {isOwner && g.status === "open" && !g.admin_hidden && (
        <InvitePanel groupId={g.id} points={me.connect_points} />
      )}

      {isOwner && g.status === "full" && (
        <section className="mt-8 rounded-3xl border border-green-200 bg-green-50 p-5">
          <h2 className="text-lg font-bold text-green-900">Vacant apartments are open for you</h2>
          <p className="mt-1 text-sm text-green-900">
            Your group is complete. See apartments posted by verified agents and contact them for 1 Connect Point.
          </p>
          <Link
            href="/vacant"
            className="mt-3 inline-block rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-green-700"
          >
            See vacant apartments
          </Link>
        </section>
      )}

      {/* Owner controls */}
      {isOwner && live && (
        <section className="mt-8 rounded-3xl border border-slate-200 bg-white p-5 shadow-card">
          <h2 className="text-lg font-bold text-slate-900">Manage your group</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {g.status === "paused" ? (
              <RpcButton fn="set_group_paused" args={{ p_group: g.id, p_paused: false }}>
                Open my group again
              </RpcButton>
            ) : (
              <RpcButton
                fn="set_group_paused"
                args={{ p_group: g.id, p_paused: true }}
                tone="soft"
                confirm="Pause your group? It will be hidden until you open it again."
              >
                Pause my group
              </RpcButton>
            )}
            <HousedPicker groupId={g.id} />
            {g.member_count <= 1 && (
              <RpcButton
                fn="close_group"
                args={{ p_group: g.id, p_status: "closed" }}
                tone="danger"
                confirm="Close your group? It will be removed from the list, and waiting requests get their Connect Points back."
                className="sm:col-span-2"
              >
                Close my group
              </RpcButton>
            )}
          </div>
          <EditGroup
            groupId={g.id}
            type={g.apartment_type}
            rent={Number(g.total_rent)}
            people={g.people_needed}
            members={g.member_count}
            about={g.about}
            link={g.link ?? ""}
            shareNumber={g.share_leader_number ?? true}
          />
        </section>
      )}

      {isOwner && !live && (
        <p className="mt-8 rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
          This group is {g.status === "housed" ? "housed" : "closed"}. You can start a new group any time.{" "}
          <Link href="/groups/new" className="font-semibold text-brand-700">
            Start a new group
          </Link>
        </p>
      )}

      {isOwner && live && g.member_count > 1 && (
        <p className="mt-8 rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
          You lead this group, so you cannot close it while other people are in it. To step away, tap Make leader on another member above, and then leave. If you are all housed, tap We found a place. If a leader is away for 14 days, leadership passes to the member who has been here longest.
        </p>
      )}

      {isMember && (
        <div className="mt-8 max-w-xs">
          <RpcButton
            fn="leave_group"
            args={{ p_group: g.id }}
            tone="danger"
            confirm="Leave this group? You can look for other groups afterwards."
            redirectTo="/groups"
          >
            Leave this group
          </RpcButton>
        </div>
      )}

      {!isOwner && owner && <GroupReport groupId={g.id} ownerId={owner.user_id} />}
    </main>
  );
}