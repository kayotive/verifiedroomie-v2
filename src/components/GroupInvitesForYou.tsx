import { Avatar, Pill, timeAgo } from "@/components/ui";
import RpcButton from "@/components/RpcButton";
import { GROUP_TYPE_LABELS, groupPlace, naira } from "@/lib/groups";

export type GroupInvite = {
  invite_id: string;
  created_at: string;
  group_id: string;
  state: string;
  area: string | null;
  apartment_type: string;
  total_rent: number;
  per_person: number;
  people_needed: number;
  about: string;
  leader_name: string;
  leader_age: number | null;
  leader_photo: string | null;
  members: { first_name: string; avatar_url: string | null; role: string }[];
};

function daysLeft(createdAt: string) {
  const left = new Date(createdAt).getTime() + 7 * 86400000 - Date.now();
  if (left <= 0) return "Ending soon";
  if (left < 86400000) return "Ends in less than a day";
  const d = Math.ceil(left / 86400000);
  return `Ends in ${d} ${d === 1 ? "day" : "days"}`;
}

/** Invitations a seeker received from group leaders. Accepting is free. */
export default function GroupInvitesForYou({ invites }: { invites: GroupInvite[] }) {
  if (invites.length === 0) return null;
  return (
    <section className="mx-auto max-w-7xl px-5 pt-8 sm:px-8">
      <h2 className="text-xl font-extrabold text-slate-900">Invitations for you ({invites.length})</h2>
      <p className="mt-1 text-sm text-slate-600">
        These group leaders chose you. Accepting is free and puts you in their group. When you accept, you join their
        WhatsApp group, and the people in it can see your phone number.
      </p>
      <ul className="mt-4 grid gap-4 md:grid-cols-2">
        {invites.map((i) => (
          <li key={i.invite_id} className="rounded-3xl border border-brand-200 bg-brand-50/40 p-5">
            <div className="flex items-center gap-3">
              <Avatar src={i.leader_photo} name={i.leader_name} size={52} />
              <div className="min-w-0">
                <p className="font-bold text-slate-900">
                  {i.leader_name}
                  {i.leader_age ? `, ${i.leader_age}` : ""}
                  <span className="ml-2 rounded-full bg-brand-600 px-2 py-0.5 text-xs font-bold text-white">Leader</span>
                </p>
                <p className="text-xs text-slate-500">
                  Invited you {timeAgo(i.created_at)} · {daysLeft(i.created_at)}
                </p>
              </div>
            </div>
            <p className="mt-3 text-xl font-extrabold text-slate-900">
              {naira(i.per_person)}
              <span className="text-sm font-semibold text-slate-500"> / year each</span>
            </p>
            <p className="text-xs text-slate-500">
              {naira(i.total_rent)} a year, shared by {i.people_needed} people
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Pill tone="brand">{GROUP_TYPE_LABELS[i.apartment_type] ?? i.apartment_type}</Pill>
              <Pill>📍 {groupPlace(i.state, i.area)}</Pill>
            </div>
            <p className="mt-3 line-clamp-3 text-sm text-slate-700">{i.about}</p>
            <div className="mt-3 flex items-center gap-2">
              <div className="flex -space-x-2">
                {i.members.slice(0, 5).map((m, idx) => (
                  <span key={idx} className="rounded-full ring-2 ring-white">
                    <Avatar src={m.avatar_url} name={m.first_name} size={32} zoom={false} />
                  </span>
                ))}
              </div>
              <span className="text-xs text-slate-600">
                {i.members.length} of {i.people_needed} in the group
              </span>
            </div>
            <div className="mt-4 flex gap-2">
              <RpcButton
                fn="respond_group_invite"
                args={{ p_invite: i.invite_id, p_accept: true }}
                redirectTo={`/groups/${i.group_id}`}
                tone="green"
                className="flex-1"
              >
                Accept and join
              </RpcButton>
              <RpcButton
                fn="respond_group_invite"
                args={{ p_invite: i.invite_id, p_accept: false }}
                tone="soft"
                confirm={`Decline ${i.leader_name}'s invitation?`}
                className="flex-1"
              >
                Decline
              </RpcButton>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
