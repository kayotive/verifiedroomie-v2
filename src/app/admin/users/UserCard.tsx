import Link from "next/link";
import { Avatar, Pill, ActivityBadge, isNew } from "@/components/ui";
import { HomeIcon, MapPinIcon, ShieldCheckIcon } from "@/components/icons";
import { lookingText } from "@/lib/locations";
import { joinedLabel, lastSeenLabel } from "@/lib/ageLabel";
import { type AdminUser, GENDER, OCCUPATION, SMOKING, PREF, APT_TYPE } from "./types";

const ROLE_BADGE: Record<string, string> = {
  owner: "bg-amber-100 text-amber-900",
  seeker: "bg-emerald-100 text-emerald-800",
  agent: "bg-violet-100 text-violet-800",
};
const ROLE_NAME: Record<string, string> = { owner: "Owner", seeker: "Seeker", agent: "Agent" };

/** The same card owners and seekers see in the app, plus a small admin strip underneath. */
export default function UserCard({
  u,
  coverUrl,
  backTo,
}: {
  u: AdminUser;
  coverUrl: string | null;
  backTo: string;
}) {
  const year = new Date().getFullYear();
  const age = u.birth_year ? year - u.birth_year : null;
  const name = u.name || "New member";
  const first = name.split(" ")[0] || "New member";
  const from = encodeURIComponent(backTo);
  const l = u.listing;
  const seen = lastSeenLabel(u.last_active_at, u.joined_at);

  return (
    <li className="flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white">
      <Link href={`/admin/users/${u.id}?from=${from}`} className="group flex flex-1 flex-col hover:bg-slate-50/60">
        {u.user_type === "owner" && (
          <div className="relative aspect-[4/3] overflow-hidden bg-slate-100">
            {coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={coverUrl} alt="Apartment" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center bg-linear-to-br from-brand-50 to-brand-100 text-brand-300">
                <HomeIcon className="h-12 w-12" />
              </div>
            )}
            {l && (
              <span className="absolute right-3 top-3 rounded-md bg-brand-600 px-2.5 py-1 text-xs font-bold text-white shadow-md">
                {APT_TYPE[l.apartment_type ?? "other"]}
              </span>
            )}
            {!l && (
              <span className="absolute left-3 top-3 rounded-md bg-white px-2.5 py-1 text-xs font-bold text-slate-700 shadow-md">
                No apartment yet
              </span>
            )}
          </div>
        )}

        <div className="flex flex-1 flex-col p-5">
          {u.user_type === "owner" && l && (
            <>
              <p className="text-xl font-extrabold text-slate-900">
                ₦{l.amount?.toLocaleString("en-NG")}
                <span className="ml-1 text-sm font-medium text-slate-500">/ year</span>
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-slate-700">
                <MapPinIcon className="h-4 w-4 shrink-0 text-brand-600" />
                <span className="truncate">{l.area}</span>
              </p>
            </>
          )}

          <div className={`flex items-start gap-3 ${u.user_type === "owner" && l ? "mt-4 border-t border-slate-100 pt-4" : ""}`}>
            <Avatar src={u.photo} name={name} size={u.user_type === "owner" ? 44 : 64} zoom={false} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="break-words text-lg font-bold leading-tight text-slate-900">{first}</p>
                {isNew(u.joined_at) && <Pill tone="solid">New member</Pill>}
              </div>
              <span className={`mt-1 inline-flex items-center rounded-md px-2.5 py-0.5 text-xs font-bold ${ROLE_BADGE[u.user_type]}`}>
                {ROLE_NAME[u.user_type]}
              </span>
              <p className="mt-1 text-sm text-slate-600">
                {[age ? `${age} yrs` : null, u.gender ? GENDER[u.gender] : null, u.occupation ? OCCUPATION[u.occupation] : null]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p className="mt-1 text-xs font-medium text-slate-500">{joinedLabel(u.joined_at)}</p>
              <ActivityBadge iso={u.last_active_at} className="mt-1 text-xs text-slate-500" />
              {seen && (
                <p className={`mt-1 text-xs font-semibold ${seen.stale ? "text-amber-700" : "text-slate-500"}`}>{seen.text}</p>
              )}
            </div>
          </div>

          {(u.religion || u.smoking) && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {u.religion && <Pill>{u.religion}</Pill>}
              {u.smoking && <Pill>{SMOKING[u.smoking]}</Pill>}
            </div>
          )}

          {u.user_type === "seeker" && (
            <>
              {u.looking_state && (
                <p className="mt-3 text-xs font-semibold text-brand-700">
                  📍 Looking in: {lookingText(u.looking_state, u.looking_area)}
                </p>
              )}
              <p className="mt-1 text-xs font-semibold text-brand-700">Looking for: {PREF[u.pref ?? "any"]}</p>
            </>
          )}
          {u.user_type === "owner" && (
            <p className="mt-3 text-xs font-semibold text-brand-700">Accepting: {PREF[u.pref ?? "any"]}</p>
          )}
          {u.user_type === "agent" && (
            <p className="mt-3 text-sm font-semibold text-violet-800">
              {u.apartments} apartment{u.apartments === 1 ? "" : "s"} posted · {u.apartments_live} live
            </p>
          )}

          {u.bio && <p className="mt-3 line-clamp-3 whitespace-pre-line text-sm text-slate-600">{u.bio}</p>}

          <div className="mt-3 flex flex-wrap gap-1.5">
            {u.id_verified && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700">
                <ShieldCheckIcon className="h-3.5 w-3.5" /> ID verified
              </span>
            )}
            {l?.apartment_verified && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700">
                <HomeIcon className="h-3.5 w-3.5" /> Apartment verified
              </span>
            )}
            {u.photo_status === "approved" && (
              <span className="rounded-full bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700">Photo verified</span>
            )}
            {u.phone_verified && (
              <span className="rounded-full bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700">Phone verified</span>
            )}
            {l?.owner_photo && (
              <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-800">🤳 Owner in apartment</span>
            )}
            {l && l.live_photos > 0 && (
              <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-800">
                📷 {l.live_photos}/{l.photos} photos taken in app
              </span>
            )}
          </div>
        </div>
      </Link>

      <div className="border-t border-slate-100 bg-slate-50 p-4 text-sm">
        <p className="truncate font-semibold text-slate-900">{name}</p>
        <p className="truncate text-slate-600">{u.email}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {u.is_admin && <Pill tone="solid">Admin</Pill>}
          {u.is_suspended && <Pill tone="red">Suspended</Pill>}
          {u.is_paused && <Pill tone="amber">Profile hidden</Pill>}
          {u.emails_stopped && <Pill tone="amber">Emails stopped</Pill>}
          {u.photo_status === "flagged" && <Pill tone="red">Photo flagged</Pill>}
          {u.photo_status === "unreviewed" && u.photo && <Pill tone="amber">Photo not reviewed</Pill>}
          <Pill>{u.points} point{u.points === 1 ? "" : "s"}</Pill>
          {l && l.status !== "published" && <Pill tone="amber">Apartment {l.status}</Pill>}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-semibold text-brand-700">
          <Link href={`/admin/users/${u.id}?from=${from}`}>Open profile & actions</Link>
          {l && <Link href={`/listings/${l.id}?from=users`}>Open apartment</Link>}
          <Link href={`/admin/people/${u.id}?from=${from}`}>Full file</Link>
        </div>
      </div>
    </li>
  );
}
