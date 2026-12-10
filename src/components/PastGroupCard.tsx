import { Avatar, Pill } from "@/components/ui";
import RpcButton from "@/components/RpcButton";
import { genderWord, groupLabel, naira } from "@/lib/groups";

export type PastGroup = {
  id: string;
  state: string;
  area: string | null;
  apartment_type: string;
  gender: string;
  people_needed: number;
  total_rent: number;
  per_person: number;
  status: "housed" | "closed";
  closed_by_admin: boolean;
  ended_at: string;
  days_left: number;
  my_role: "owner" | "member";
  link: string | null;
  members: {
    user_id: string;
    role: "owner" | "member";
    first_name: string;
    age: number | null;
    gender: string | null;
    occupation: string | null;
    avatar_url: string | null;
  }[];
};

const occupationLabels: Record<string, string> = {
  student: "Student",
  nysc_corper: "NYSC Corper",
  professional: "Professional",
  other: "Other",
};

/** Shown on the Groups page for 7 days after a group ends: housemates and the WhatsApp chat. */
export default function PastGroupCard({ g }: { g: PastGroup }) {
  const housed = g.status === "housed";
  return (
    <div
      className={`rounded-3xl border p-5 shadow-card sm:p-6 ${
        housed ? "border-green-200 bg-green-50" : "border-slate-200 bg-white"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-lg font-extrabold text-slate-900">
            {housed ? "🎉 Congratulations, your group found a place" : "Your past group"}
          </p>
          <p className="mt-0.5 text-sm text-slate-600">{groupLabel(g)}</p>
        </div>
        <Pill tone={housed ? "green" : "slate"}>
          {g.days_left > 0 ? `Visible for ${g.days_left} more ${g.days_left === 1 ? "day" : "days"}` : "Last day"}
        </Pill>
      </div>

      <p className="mt-3 text-sm text-slate-700">
        Rent was {naira(g.total_rent)} a year, about {naira(g.per_person)} each.
      </p>

      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {g.members.map((m) => {
          const bits = [
            m.gender ? genderWord[m.gender] : null,
            m.occupation ? occupationLabels[m.occupation] : null,
          ].filter(Boolean);
          return (
            <li key={m.user_id} className="flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-slate-200">
              <Avatar src={m.avatar_url} name={m.first_name} size={40} zoom={false} />
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-900">
                  {m.first_name}
                  {m.age ? `, ${m.age}` : ""}
                  {m.role === "owner" && (
                    <span className="ml-2 rounded-full bg-brand-600 px-2 py-0.5 text-xs font-bold text-white">
                      Started it
                    </span>
                  )}
                </p>
                {bits.length > 0 && <p className="text-xs text-slate-500">{bits.join(" · ")}</p>}
              </div>
            </li>
          );
        })}
      </ul>

      {housed && g.my_role === "member" && (
        <div className="mt-4 max-w-xs">
          <p className="mb-1.5 text-xs text-slate-600">
            Your leader says the group found a place. If that is not true, tell us and our team will look into it.
          </p>
          <RpcButton
            fn="report_group_not_housed"
            args={{ p_group: g.id }}
            tone="soft"
            confirm="Tell our team that your group has NOT found a place?"
            successText="Thank you. Our team will look into it."
          >
            This is not true
          </RpcButton>
        </div>
      )}

      {g.link ? (
        <div className="mt-4">
          <a
            href={g.link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block rounded-xl bg-green-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-green-700"
          >
            Open your WhatsApp chat
          </a>
          <p className="mt-2 text-xs text-slate-600">
            Make sure you have joined the chat on your phone. This link and your housemates stay here for{" "}
            {g.days_left} more {g.days_left === 1 ? "day" : "days"}.
          </p>
        </div>
      ) : (
        g.closed_by_admin && (
          <p className="mt-4 text-xs text-slate-600">
            This group was closed by our team, so its WhatsApp link is no longer shown.
          </p>
        )
      )}
    </div>
  );
}