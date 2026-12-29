import RpcButton from "@/components/RpcButton";
import RequestAnswer from "@/components/RequestAnswer";
import ReportBlock from "@/components/ReportBlock";
import { Avatar, Pill } from "@/components/ui";
import { lookingText } from "@/lib/locations";
import { typesText } from "@/lib/apartmentTypes";
import { whatsappLink } from "@/lib/phone";

// Must match the 3 days in public.expire_roommate_requests()
const ROOMMATE_DAYS = 3;

const occupationLabels: Record<string, string> = {
  student: "Student",
  nysc_corper: "NYSC Corper",
  professional: "Professional",
  other: "Other",
};

export type RoommateItem = {
  id: string;
  box: "incoming" | "sent" | "connected" | "declined";
  created_at: string;
  user_id: string;
  first_name: string;
  age: number | null;
  occupation: string | null;
  avatar_url: string | null;
  bio: string | null;
  looking_state: string | null;
  looking_area: string | null;
  /** Only sent once the request is accepted; null before that. */
  looking_types?: string[] | null;
  phone: string | null;
  /** Only filled for the person who sent a declined request. */
  decline_reason?: string | null;
};

export function roommateExpiryText(iso: string) {
  const left = new Date(iso).getTime() + ROOMMATE_DAYS * 86400000 - Date.now();
  if (left <= 0) return "Expiring soon";
  const days = Math.floor(left / 86400000);
  const hours = Math.floor((left % 86400000) / 3600000);
  if (days >= 1) {
    const d = `${days} ${days === 1 ? "day" : "days"}`;
    return hours > 0 ? `Expires in ${d} ${hours} ${hours === 1 ? "hour" : "hours"}` : `Expires in ${d}`;
  }
  if (hours >= 1) return `Expires in ${hours} ${hours === 1 ? "hour" : "hours"}`;
  return "Expires in less than an hour";
}

function Person({ p }: { p: RoommateItem }) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <Avatar src={p.avatar_url} name={p.first_name} size={64} />
      <div className="min-w-0">
        <p className="break-words font-bold text-slate-900">
          {p.first_name || "Member"}
          {p.age ? `, ${p.age}` : ""}
        </p>
        <p className="text-sm text-slate-600">{p.occupation ? occupationLabels[p.occupation] : ""}</p>
        <p className="mt-1 text-xs font-semibold text-slate-700">Seeker · roommate request</p>
        {p.looking_state && (
          <p className="text-xs font-semibold text-brand-700">📍 Looking in: {lookingText(p.looking_state, p.looking_area)}</p>
        )}
        {Array.isArray(p.looking_types) && (
          <p className="text-xs font-semibold text-slate-700">🏢 Apartment type: {typesText(p.looking_types)}</p>
        )}
      </div>
    </div>
  );
}

/** A roommate request waiting for me to answer. */
export function RoommateIncoming({ r }: { r: RoommateItem }) {
  return (
    <li className="min-w-0 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <Person p={r} />
      {r.bio && (
        <div className="mt-4 rounded-2xl bg-slate-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">About</p>
          <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{r.bio}</p>
        </div>
      )}
      <p className="mt-4 text-xs font-semibold text-amber-700">
        {roommateExpiryText(r.created_at)}. Answer before then, or the request is removed.
      </p>
      <p className="mt-1 text-xs text-slate-500">If you accept, you both see each other&apos;s phone number.</p>
      <RequestAnswer kind="roommate" id={r.id} isOwner={false} />
    </li>
  );
}

/** A seeker I am connected with (phone number shown). */
export function RoommateConnected({ r }: { r: RoommateItem }) {
  return (
    <li className="min-w-0 rounded-3xl border border-brand-200 bg-brand-50/60 p-5">
      <div className="flex items-start justify-between gap-2">
        <Person p={r} />
        <Pill tone="green">Connected</Pill>
      </div>
      {r.phone ? (
        <div className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-brand-100">
          <p className="text-xs font-medium text-slate-500">Phone number</p>
          <p className="text-lg font-bold text-slate-900">{r.phone}</p>
          <div className="mt-3 flex gap-2">
            <a
              href={`tel:${r.phone}`}
              className="flex-1 rounded-xl bg-brand-600 px-4 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-brand-700"
            >
              Call
            </a>
            <a
              href={whatsappLink(r.phone)}
              target="_blank"
              rel="noreferrer"
              className="flex-1 rounded-xl border border-brand-200 px-4 py-2.5 text-center text-sm font-semibold text-brand-700 transition hover:bg-brand-50"
            >
              WhatsApp
            </a>
          </div>
        </div>
      ) : (
        <p className="mt-4 text-sm text-slate-600">No phone number on file.</p>
      )}
      <div className="mt-3">
        <ReportBlock userId={r.user_id} afterBlockHref="/requests" />
      </div>
    </li>
  );
}

/** A roommate request I sent that is still waiting, or was declined. */
export function RoommateSent({ r }: { r: RoommateItem }) {
  return (
    <li className="min-w-0 rounded-3xl border border-slate-200 bg-white p-5">
      <Person p={r} />
      {r.box === "declined" ? (
        <div className="mt-4">
          <Pill>Declined</Pill>
          {r.decline_reason && (
            <p className="mt-3 rounded-2xl bg-slate-50 p-3 text-sm text-slate-700">
              <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Their reason</span>
              {r.decline_reason}
            </p>
          )}
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          <Pill tone="amber">Waiting</Pill>
          <p className="text-xs font-semibold text-amber-700">{roommateExpiryText(r.created_at)}</p>
          <div className="sm:ml-auto">
            <RpcButton
              fn="cancel_roommate_request"
              args={{ p_id: r.id }}
              tone="soft"
              confirmTitle="Cancel this request?"
              confirm="Your Connect Point will not be returned."
              confirmLabel="Cancel request"
            >
              Cancel
            </RpcButton>
          </div>
        </div>
      )}
    </li>
  );
}
