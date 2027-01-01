import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { whatsappLink } from "@/lib/phone";
import { Avatar, EmptyState, Pill } from "@/components/ui";
import { SearchIcon, UsersIcon } from "@/components/icons";
import RequestActions from "./RequestActions";
import CancelRequest from "./CancelRequest";
import RemoveConnection from "./RemoveConnection";
import CancelledNotes, { type CancelNote } from "./CancelledNotes";
import { RoommateIncoming, RoommateConnected, RoommateSent, type RoommateItem } from "@/components/RoommateCards";
import { lookingText } from "@/lib/locations";
import { SEEKER_NO_APARTMENT } from "@/lib/seekerText";
import { TYPE_OPTIONS } from "@/lib/apartmentTypes";
import { MEET_SAFETY_TITLE, meetSafetyLines } from "@/lib/meetSafety";

const genderLabels: Record<string, string> = { male: "Male", female: "Female", other: "Other" };
const occupationLabels: Record<string, string> = {
  student: "Student",
  nysc_corper: "NYSC Corper",
  professional: "Professional",
  other: "Other",
};
const prefLabels: Record<string, string> = { male: "Male roomie", female: "Female roomie", any: "Any gender" };
const smokingLabels: Record<string, string> = { non_smoker: "Non-smoker", smoker: "Smoker" };

// Must match the 3 days in the database function public.expire_requests()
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
  full_name: string;
  avatar_url: string | null;
  gender: string | null;
  birth_year: number | null;
  occupation: string | null;
  religion: string | null;
  smoking: string | null;
  bio: string | null;
  roomie_gender_preference: string | null;
  looking_state: string | null;
  looking_area: string | null;
  looking_types: string[] | null;
  user_type: string | null;
};
type ListingInfo = { apartment_type: string | null; area: string | null; place_name: string | null; contribution_amount: number | null };
type Row = {
  id: string;
  status: string;
  created_at: string;
  requester_id: string;
  receiver_id: string;
  listing_id: string | null;
  hidden_by_requester: boolean;
  hidden_by_receiver: boolean;
  decline_reason: string | null;
  requester: Person;
  receiver: Person;
};

function PersonLine({ p, size = 56, listing }: { p: Person; size?: number; listing?: ListingInfo | null }) {
  const age = p.birth_year ? new Date().getFullYear() - p.birth_year : null;
  const details = [
    p.gender ? genderLabels[p.gender] : null,
    p.occupation ? occupationLabels[p.occupation] : null,
    p.religion,
    p.smoking ? smokingLabels[p.smoking] : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const isOwner = p.user_type === "owner";

  return (
    <div className="flex min-w-0 items-start gap-3">
      <Avatar src={p.avatar_url} name={p.full_name} size={size} />
      <div className="min-w-0">
        <p className="break-words font-bold text-slate-900">
          {p.full_name || "New user"}
          {age ? `, ${age}` : ""}
        </p>
        {details && <p className="text-sm text-slate-600">{details}</p>}
        <p className="mt-1 text-xs font-semibold text-brand-700">
          {isOwner ? "Accepting" : "Looking for"}: {prefLabels[p.roomie_gender_preference ?? "any"]}
        </p>
        <p className="text-xs font-semibold text-slate-700">
          {isOwner ? "I already have an apartment" : SEEKER_NO_APARTMENT}
        </p>
        {!isOwner && p.looking_state && (
          <p className="text-xs font-semibold text-brand-700">
            📍 Looking in: {lookingText(p.looking_state, p.looking_area)}
          </p>
        )}
        {isOwner && listing && (
          <p className="text-xs font-semibold text-slate-700">
            🏢 {TYPE_OPTIONS.find((o) => o.value === listing.apartment_type)?.label ?? "Apartment"}
          </p>
        )}
        {isOwner && listing && (
          <p className="text-xs font-semibold text-brand-700">
            📍 {[listing.place_name, listing.area].filter(Boolean).join(", ")}
            {listing.contribution_amount ? ` · ₦${listing.contribution_amount.toLocaleString("en-NG")}` : ""}
          </p>
        )}
      </div>
    </div>
  );
}

function SectionTitle({ children, count }: { children: string; count: number }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <h2 className="text-lg font-extrabold tracking-tight text-slate-900">{children}</h2>
      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600">
        {count}
      </span>
    </div>
  );
}

export default async function RequestsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: me } = await supabase
    .from("profiles")
    .select("user_type")
    .eq("id", user.id)
    .single();
  const browseHref = me?.user_type === "owner" ? "/people" : "/feed";

  const personFields = "full_name, avatar_url, gender, birth_year, occupation, religion, smoking, bio, roomie_gender_preference, looking_state, looking_area, looking_types, user_type";
  const { data } = await supabase
    .from("connections")
    .select(
      `id, status, created_at, requester_id, receiver_id, listing_id, hidden_by_requester, hidden_by_receiver, decline_reason,
       requester:profiles!connections_requester_id_fkey(${personFields}),
       receiver:profiles!connections_receiver_id_fkey(${personFields})`
    )
    .order("created_at", { ascending: false });

  // Skip rows where the other person is no longer visible (for example suspended)
  const rows = ((data ?? []) as unknown as Row[]).filter((r) => r.requester && r.receiver);
  const incoming = rows.filter((r) => r.receiver_id === user.id && r.status === "pending");
  // Accepted connections the person has removed from their own list stay hidden
  const accepted = rows.filter(
    (r) =>
      r.status === "accepted" &&
      !(r.requester_id === user.id ? r.hidden_by_requester : r.hidden_by_receiver)
  );
  const sent = rows.filter((r) => r.requester_id === user.id && r.status !== "accepted");

  const listingIds = [...new Set(rows.map((r) => r.listing_id).filter(Boolean))] as string[];
  const listingMap = new Map<string, ListingInfo>();
  if (listingIds.length) {
    const { data: ls } = await supabase
      .from("listings")
      .select("id, apartment_type, area, place_name, contribution_amount")
      .in("id", listingIds);
    (ls ?? []).forEach((l) => listingMap.set(l.id as string, l as unknown as ListingInfo));
  }
  const listingOf = (r: Row) => (r.listing_id ? listingMap.get(r.listing_id) ?? null : null);

  // Small notes that a sender cancelled a request (no details about the sender are stored)
  const { data: cancelData } = await supabase
    .from("request_cancel_notes")
    .select("id, created_at")
    .gte("created_at", new Date(Date.now() - 7 * 86400000).toISOString())
    .order("created_at", { ascending: false })
    .limit(5);
  const cancelNotes = (cancelData ?? []) as CancelNote[];

  // Seeker to seeker roommate requests (only seekers have them)
  let roommate: RoommateItem[] = [];
  if (me?.user_type === "seeker") {
    const { data: rm } = await supabase.rpc("my_roommate_requests");
    roommate = (Array.isArray(rm) ? rm : []) as RoommateItem[];
  }
  const rmIncoming = roommate.filter((r) => r.box === "incoming");
  const rmConnected = roommate.filter((r) => r.box === "connected");
  const rmSent = roommate.filter((r) => r.box === "sent" || r.box === "declined");

  const phones = new Map<string, string | null>();
  await Promise.all(
    accepted.map(async (r) => {
      const otherId = r.requester_id === user.id ? r.receiver_id : r.requester_id;
      const { data: num } = await supabase.rpc("get_contact_phone", { p_user: otherId });
      phones.set(r.id, (num as string | null) ?? null);
    })
  );

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:px-8">
      <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">Requests</h1>
      <p className="mt-1 text-slate-600">
        Who wants to connect with you, the people you&apos;ve reached out to, and the people you are connected with.
      </p>

      {/* Waiting for you */}
      <section className="mt-8">
        <SectionTitle count={incoming.length + rmIncoming.length}>Waiting for you</SectionTitle>
        <CancelledNotes notes={cancelNotes} />
        {incoming.length + rmIncoming.length === 0 ? (
          <EmptyState icon={UsersIcon} title="No new requests">
            When someone wants to connect, they&apos;ll show up here.
          </EmptyState>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {incoming.map((r) => (
              <li key={r.id} className="min-w-0 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <PersonLine p={r.requester} size={64} listing={listingOf(r)} />
                {r.requester.bio && (
                  <div className="mt-4 rounded-2xl bg-slate-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">About</p>
                    <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{r.requester.bio}</p>
                  </div>
                )}
                <p className="mt-4 text-xs font-semibold text-amber-700">
                  {expiryText(r.created_at)}. Answer before then, or the request is removed.
                </p>
                <RequestActions id={r.id} isOwner={me?.user_type === "owner"} listingId={r.listing_id} />
              </li>
            ))}
            {rmIncoming.map((r) => (
              <RoommateIncoming key={r.id} r={r} />
            ))}
          </ul>
        )}
      </section>

      {/* Connections */}
      <section className="mt-10">
        <SectionTitle count={accepted.length + rmConnected.length}>Your connections</SectionTitle>
        {accepted.length + rmConnected.length > 0 && (
          <p className="mb-3 rounded-xl border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-900">
            Found your place? You can delete your account any time from your{" "}
            <Link href="/profile" className="font-semibold underline decoration-brand-300 underline-offset-4 hover:decoration-brand-600">
              profile
            </Link>
            .
          </p>
        )}
        {accepted.length + rmConnected.length === 0 ? (
          <EmptyState
            icon={SearchIcon}
            title="No connections yet"
            action={
              <Link
                href={browseHref}
                className="rounded-xl bg-brand-600 px-5 py-3 font-semibold text-white transition hover:bg-brand-700"
              >
                {me?.user_type === "owner" ? "Browse people seeking" : "Browse apartments"}
              </Link>
            }
          >
            Once a request is accepted, you&apos;ll see each other&apos;s phone number here.
          </EmptyState>
        ) : (
          <>
          <div className="mb-4 rounded-2xl border-2 border-red-600 bg-orange-50 p-4 text-sm text-red-900">
            <p className="font-extrabold text-red-700">⚠️ {MEET_SAFETY_TITLE}</p>
            {meetSafetyLines("general").map((l, i) => (
              <p key={i} className={`mt-2 ${i === 0 ? "font-semibold" : ""}`}>
                {l}
              </p>
            ))}
          </div>
          <ul className="grid gap-4 md:grid-cols-2">
            {accepted.map((r) => {
              const other = r.requester_id === user.id ? r.receiver : r.requester;
              const phone = phones.get(r.id);
              return (
                <li
                  key={r.id}
                  className="min-w-0 rounded-3xl border border-brand-200 bg-brand-50/60 p-5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <PersonLine p={other} size={64} listing={listingOf(r)} />
                    <RemoveConnection id={r.id} kind="connection" />
                  </div>
                  {phone ? (
                    <div className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-brand-100">
                      <p className="text-xs font-medium text-slate-500">Phone number</p>
                      <p className="text-lg font-bold text-slate-900">{phone}</p>
                      <div className="mt-3 flex gap-2">
                        <a
                          href={`tel:${phone}`}
                          className="flex-1 rounded-xl bg-brand-600 px-4 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-brand-700"
                        >
                          Call
                        </a>
                        <a
                          href={whatsappLink(phone)}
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
                </li>
              );
            })}
            {rmConnected.map((r) => (
              <RoommateConnected key={r.id} r={r} />
            ))}
          </ul>
          </>
        )}
      </section>

      {/* Sent */}
      {sent.length + rmSent.length > 0 && (
        <section className="mt-10">
          <SectionTitle count={sent.length + rmSent.length}>Requests you sent</SectionTitle>
          <ul className="grid gap-4 md:grid-cols-2">
            {sent.map((r) => (
              <li
                key={r.id}
                className="min-w-0 rounded-3xl border border-slate-200 bg-white p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <PersonLine p={r.receiver} listing={listingOf(r)} />
                  {r.status !== "pending" && <RemoveConnection id={r.id} kind="declined" />}
                </div>
                {r.status === "pending" ? (
                  <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
                    <Pill tone="amber">Waiting</Pill>
                    <p className="text-xs font-semibold text-amber-700">{expiryText(r.created_at)}</p>
                    <div className="sm:ml-auto">
                      <CancelRequest id={r.id} />
                    </div>
                  </div>
                ) : (
                  <div className="mt-4">
                    <Pill>Declined</Pill>
                    {r.decline_reason && (
                      <p className="mt-3 rounded-2xl bg-slate-50 p-3 text-sm text-slate-700">
                        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Their reason
                        </span>
                        {r.decline_reason}
                      </p>
                    )}
                  </div>
                )}
              </li>
            ))}
            {rmSent.map((r) => (
              <RoommateSent key={r.id} r={r} />
            ))}
          </ul>
        </section>
      )}

      <div className="mt-12 flex flex-wrap items-center justify-center gap-3">
        <Link href="/blocked" className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700 transition hover:border-brand-300 hover:bg-brand-100">
          Blocked users <span aria-hidden="true">→</span>
        </Link>
        <Link href="/safety" className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700 transition hover:border-brand-300 hover:bg-brand-100">
          Safety tips <span aria-hidden="true">→</span>
        </Link>
      </div>
    </main>
  );
}