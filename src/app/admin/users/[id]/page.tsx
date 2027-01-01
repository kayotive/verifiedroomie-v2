import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Avatar, Pill, ActivityBadge } from "@/components/ui";
import PhotoVerifiedBadge from "@/components/PhotoVerifiedBadge";
import { lookingText } from "@/lib/locations";
import { dayTime } from "@/lib/adminHistory";
import { ageWords, lastSeenLabel } from "@/lib/ageLabel";
import { PhotoReviewActions } from "@/app/admin/photos/PhotoActions";
import AdminListingActions from "@/app/admin/duplicates/AdminListingActions";
import UserActions from "../UserActions";
import EnlargeImage from "@/app/admin/identity/EnlargeImage";
import StopEmails from "../StopEmails";
import { heardFromLabel } from "@/lib/heardFrom";
import { type AdminUser, GENDER, OCCUPATION, SMOKING, PREF, APT_TYPE } from "../types";

function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5">
      <h2 className="font-extrabold text-slate-900">{title}</h2>
      <div className="mt-2 text-sm text-slate-700">{children}</div>
    </section>
  );
}

export default async function AdminUserProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const back =
    sp.from && /^\/admin\/users[A-Za-z0-9/_\-?=&%.]*$/.test(sp.from) && !sp.from.startsWith("//")
      ? sp.from
      : "/admin/users";
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");

  const { data } = await supabase.rpc("admin_list_users", { p_role: "any", p_q: id, p_limit: 1, p_offset: 0 });
  const u = ((data as { rows?: AdminUser[] } | null)?.rows ?? [])[0];
  if (!u) notFound();

  const { data: src } = await supabase.rpc("admin_signup_source", { p_user: id });
  const heard = heardFromLabel(typeof src === "string" ? src : null);
  const year = new Date().getFullYear();
  const age = u.birth_year ? year - u.birth_year : null;
  const name = u.name || "New member";
  const l = u.listing;
  const cover = l?.cover ? supabase.storage.from("listing-media").getPublicUrl(l.cover).data.publicUrl : null;
  const seen = lastSeenLabel(u.last_active_at, u.joined_at);
  const roleName = u.user_type === "owner" ? "Apartment owner" : u.user_type === "agent" ? "Agent" : "Seeker";

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:px-8">
      <Link href={back} className="text-sm font-semibold text-brand-700">
        ← Back to all users
      </Link>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_22rem]">
        {/* The profile, the way members see it */}
        <div className="flex flex-col gap-5">
          <section className="flex flex-col items-center rounded-3xl border border-slate-200 bg-white p-6 text-center">
            <Avatar src={u.photo} name={name} size={128} />
            <div className="mt-2">
              <PhotoVerifiedBadge show={u.photo_status === "approved"} />
            </div>
            <h1 className="mt-3 text-2xl font-extrabold text-slate-900">
              {name}
              {age ? `, ${age}` : ""}
            </h1>
            <span className="mt-1 inline-flex rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-800">{roleName}</span>
            <p className="mt-1 text-slate-600">
              {[u.gender ? GENDER[u.gender] : null, u.occupation ? OCCUPATION[u.occupation] : null].filter(Boolean).join(" · ")}
            </p>
            <p className="text-slate-600">
              {[u.religion, u.smoking ? SMOKING[u.smoking] : null].filter(Boolean).join(" · ")}
            </p>
            <ActivityBadge iso={u.last_active_at} className="mt-2 text-sm text-slate-600" />
            {seen && (
              <p className={`mt-2 text-sm font-semibold ${seen.stale ? "text-amber-700" : "text-slate-600"}`}>{seen.text}</p>
            )}

            {u.user_type === "seeker" && (
              <div className="mt-3 text-sm font-medium text-slate-800">
                <p>🏠 Looking for: {PREF[u.pref ?? "any"]}</p>
                {u.looking_state && <p className="mt-1">📍 Looking in: {lookingText(u.looking_state, u.looking_area)}</p>}
              </div>
            )}
            {u.user_type === "owner" && <p className="mt-3 text-sm font-medium text-slate-800">🏠 Accepting: {PREF[u.pref ?? "any"]}</p>}

            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              <Pill tone="green">📧 Email verified</Pill>
              {u.phone_verified && <Pill tone="green">📱 Phone verified</Pill>}
              {u.id_verified && <Pill tone="green">🪪 ID verified</Pill>}
              {l?.apartment_verified && <Pill tone="green">🏠 Apartment verified</Pill>}
            </div>

            {u.bio && (
              <div className="mt-4 w-full rounded-2xl bg-slate-50 p-4 text-left">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">About {name.split(" ")[0]}</p>
                <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{u.bio}</p>
              </div>
            )}
          </section>

          {u.user_type === "owner" && (
            <Box title="Apartment">
              {!l ? (
                "This owner has not posted an apartment yet."
              ) : (
                <>
                  {cover && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cover} alt="Apartment" className="mb-3 aspect-[4/3] w-full rounded-2xl object-cover" />
                  )}
                  <p className="text-lg font-extrabold text-slate-900">
                    ₦{l.amount?.toLocaleString("en-NG")} <span className="text-sm font-medium text-slate-500">/ year</span>
                  </p>
                  <p className="mt-1">
                    {APT_TYPE[l.apartment_type ?? "other"]} · 📍 {l.area} · {l.status} · posted {dayTime(l.created_at)}
                  </p>
                  {l.owner_photo ? (
                    <div className="mt-3 flex items-center gap-3 rounded-2xl bg-emerald-50 p-2">
                      <EnlargeImage
                        src={supabase.storage.from("listing-media").getPublicUrl(l.owner_photo).data.publicUrl}
                        alt="Owner in the apartment"
                        className="h-24 w-24 rounded-xl object-cover"
                      />
                      <p className="font-semibold text-emerald-800">
                        🤳 The owner added a photo of themselves in the apartment. Compare the face with the profile photo above.
                      </p>
                    </div>
                  ) : (
                    <p className="mt-3 text-slate-600">No photo of the owner in the apartment.</p>
                  )}
                  <p className="mt-2 font-semibold text-emerald-800">
                    {l.live_photos > 0
                      ? `📷 ${l.live_photos} of ${l.photos} photos were taken with the in-app camera`
                      : `No photos taken with the in-app camera (${l.photos} chosen from files)`}
                  </p>
                  <Link href={`/listings/${l.id}?from=users`} className="mt-3 inline-block font-semibold text-brand-700">
                    Open the full apartment →
                  </Link>
                  <AdminListingActions
                    listingId={l.id}
                    redirectTo={back}
                    verified={l.apartment_verified}
                  />
                </>
              )}
            </Box>
          )}

          {u.user_type === "agent" && (
            <Box title="Vacant apartments">
              <p>
                {u.apartments} posted · {u.apartments_live} live.
              </p>
              <Link href="/admin/vacant?tab=all" className="mt-2 inline-block font-semibold text-brand-700">
                Open the vacant apartments tool →
              </Link>
            </Box>
          )}
        </div>

        {/* Admin side */}
        <aside className="flex flex-col gap-5">
          <Box title="Account">
            <p className="break-all font-semibold text-slate-900">{u.email}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {u.is_admin && <Pill tone="solid">Admin</Pill>}
              {u.is_suspended && <Pill tone="red">Suspended</Pill>}
              {u.is_paused && <Pill tone="amber">Profile hidden</Pill>}
              {u.emails_stopped && <Pill tone="amber">Emails stopped</Pill>}
              <Pill>{u.points} Connect Point{u.points === 1 ? "" : "s"}</Pill>
              {u.id_verified ? <Pill tone="live">ID verified</Pill> : <Pill>ID not verified</Pill>}
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Joined {dayTime(u.joined_at)} ({ageWords(u.joined_at)})
            </p>
            <p className="text-xs text-slate-500">Heard about us: {heard}</p>
            {u.last_active_at && (
              <p className="text-xs text-slate-500">
                Last active {dayTime(u.last_active_at)} ({ageWords(u.last_active_at)})
              </p>
            )}
            <div className="mt-3 flex flex-col gap-1 font-semibold text-brand-700">
              <Link href={`/admin/people/${u.id}?from=${encodeURIComponent(`/admin/users/${u.id}`)}`}>Full admin file (reports, payments, history) →</Link>
              <Link href={`/admin/audit/person/${u.id}`}>Audit of this person →</Link>
            </div>
          </Box>

          {!u.is_admin && (
            <Box title="Emails">
              <StopEmails userId={u.id} stopped={!!u.emails_stopped} />
            </Box>
          )}

          {u.photo && (
            <Box title="Profile photo">
              <p>
                Status: <b>{u.photo_status === "approved" ? "Approved" : u.photo_status === "flagged" ? "Flagged" : "Not reviewed yet"}</b>
              </p>
              <PhotoReviewActions userId={u.id} />
            </Box>
          )}

          {!u.is_admin && (
            <Box title={u.is_suspended ? "Suspended account" : "Suspend"}>
              <UserActions userId={u.id} suspended={u.is_suspended} />
              <p className="mt-2 text-xs text-slate-500">Reports about this person are handled in Admin: reports.</p>
            </Box>
          )}
        </aside>
      </div>
    </main>
  );
}
