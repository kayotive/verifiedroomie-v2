import { createClient } from "@/lib/supabase/server";
import { Avatar, timeAgo } from "@/components/ui";
import RpcButton from "@/components/RpcButton";
import { genderWord } from "@/lib/groups";

const occupationLabels: Record<string, string> = {
  student: "Student",
  nysc_corper: "NYSC Corper",
  professional: "Professional",
  other: "Other",
};
const smokingLabels: Record<string, string> = { non_smoker: "Non-smoker", smoker: "Smoker" };

type Candidate = {
  user_id: string;
  first_name: string;
  age: number | null;
  gender: string | null;
  occupation: string | null;
  smoking: string | null;
  avatar_url: string | null;
  bio: string | null;
  same_area: boolean;
};
type Sent = { invite_id: string; user_id: string; first_name: string; avatar_url: string | null; age: number | null; created_at: string };

function daysLeft(createdAt: string) {
  const left = new Date(createdAt).getTime() + 7 * 86400000 - Date.now();
  if (left <= 0) return "Ending soon";
  if (left < 86400000) return "Ends in less than a day";
  const d = Math.ceil(left / 86400000);
  return `Ends in ${d} ${d === 1 ? "day" : "days"}`;
}

/** The group leader's invite section: people who chose to be invited, and the invitations already sent. */
export default async function InvitePanel({ groupId, points }: { groupId: string; points: number }) {
  const supabase = await createClient();
  const [{ data: cand }, { data: sent }] = await Promise.all([
    supabase.rpc("list_invitable_seekers", { p_group: groupId }),
    supabase.rpc("group_sent_invites", { p_group: groupId }),
  ]);
  const people = (Array.isArray(cand) ? cand : []) as Candidate[];
  const waiting = (Array.isArray(sent) ? sent : []) as Sent[];

  return (
    <section className="mt-8 rounded-3xl border border-slate-200 bg-white p-5 shadow-card">
      <h2 className="text-lg font-bold text-slate-900">Invite people</h2>
      <p className="mt-1 text-sm text-slate-600">
        These people chose to be invited. They look in your city or town and are of your gender. An invitation costs
        1 Connect Point (you have {points}). If they do not answer in 7 days, your point comes back. Accepting is free
        for them.{points < 1 ? " You have none left: tap Invite and you can buy more." : ""}
      </p>

      {waiting.length > 0 && (
        <div className="mt-4">
          <p className="text-sm font-semibold text-slate-900">Invitations waiting for an answer ({waiting.length})</p>
          <ul className="mt-2 flex flex-col gap-2">
            {waiting.map((w) => (
              <li key={w.invite_id} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
                <Avatar src={w.avatar_url} name={w.first_name} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-slate-900">
                    {w.first_name}
                    {w.age ? `, ${w.age}` : ""}
                  </p>
                  <p className="text-xs text-slate-500">
                    Invited {timeAgo(w.created_at)} · {daysLeft(w.created_at)}
                  </p>
                </div>
                <RpcButton
                  fn="cancel_group_invite"
                  args={{ p_invite: w.invite_id }}
                  tone="soft"
                  confirm={`Cancel your invitation to ${w.first_name}? Your Connect Point is not returned if you cancel it yourself.`}
                  className="shrink-0"
                >
                  Cancel
                </RpcButton>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4">
        {people.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
            Nobody is open to invitations right now. People turn this on from the Looking Together page, so check
            again later. Meanwhile, people can still ask to join your group.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {people.map((p) => {
              const bits = [
                p.gender ? genderWord[p.gender] : null,
                p.occupation ? occupationLabels[p.occupation] : null,
                p.smoking ? smokingLabels[p.smoking] : null,
              ].filter(Boolean);
              return (
                <li key={p.user_id} className="rounded-2xl border border-slate-200 p-4">
                  <div className="flex items-start gap-3">
                    <Avatar src={p.avatar_url} name={p.first_name} size={48} />
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900">
                        {p.first_name}
                        {p.age ? `, ${p.age}` : ""}
                        {p.same_area && (
                          <span className="ml-2 rounded-full bg-brand-600 px-2 py-0.5 text-xs font-bold text-white">
                            Same area
                          </span>
                        )}
                      </p>
                      {bits.length > 0 && <p className="text-xs text-slate-500">{bits.join(" · ")}</p>}
                      {p.bio && <p className="mt-1 line-clamp-3 text-sm text-slate-600">{p.bio}</p>}
                    </div>
                  </div>
                  <RpcButton
                    fn="invite_to_group"
                    args={{ p_group: groupId, p_user: p.user_id }}
                    spendsPoint
                    confirm={`Invite ${p.first_name} to your group? It costs 1 Connect Point. It is returned if they do not answer in 7 days.`}
                    className="mt-3"
                  >
                    Invite for 1 Connect Point
                  </RpcButton>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
