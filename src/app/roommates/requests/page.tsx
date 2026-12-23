import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import RpcButton from "@/components/RpcButton";
import ReportBlock from "@/components/ReportBlock";
import { Avatar, EmptyState, Pill } from "@/components/ui";
import { UsersIcon } from "@/components/icons";
import { lookingText } from "@/lib/locations";
import { whatsappLink } from "@/lib/phone";

const occupationLabels: Record<string, string> = {
  student: "Student",
  nysc_corper: "NYSC Corper",
  professional: "Professional",
  other: "Other",
};

type Item = {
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
  phone: string | null;
};

function expiryText(iso: string) {
  const left = new Date(iso).getTime() + 7 * 86400000 - Date.now();
  if (left <= 0) return "Ending soon";
  if (left < 86400000) return "Ends in less than a day";
  const d = Math.ceil(left / 86400000);
  return `Ends in ${d} ${d === 1 ? "day" : "days"}`;
}

function Person({ p }: { p: Item }) {
  return (
    <div className="flex items-start gap-3">
      <Avatar src={p.avatar_url} name={p.first_name} size={56} />
      <div className="min-w-0">
        <p className="font-bold text-slate-900">{p.first_name || "Member"}</p>
        <p className="text-sm text-slate-600">
          {[p.age ? `${p.age} yrs` : null, p.occupation ? occupationLabels[p.occupation] : null].filter(Boolean).join(" · ")}
        </p>
        {p.looking_state && (
          <p className="mt-1 text-xs font-semibold text-brand-700">📍 {lookingText(p.looking_state, p.looking_area)}</p>
        )}
      </div>
    </div>
  );
}

function Title({ count, children }: { count: number; children: React.ReactNode }) {
  return (
    <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-slate-900">
      {children}
      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">{count}</span>
    </h2>
  );
}

export default async function RoommateRequestsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: me } = await supabase.from("profiles").select("user_type").eq("id", user.id).single();
  if (!me?.user_type) redirect("/onboarding");
  if (me.user_type !== "seeker") redirect("/dashboard");

  const { data } = await supabase.rpc("my_roommate_requests");
  const items = (Array.isArray(data) ? data : []) as Item[];
  const incoming = items.filter((i) => i.box === "incoming");
  const sent = items.filter((i) => i.box === "sent");
  const declined = items.filter((i) => i.box === "declined");
  const connected = items.filter((i) => i.box === "connected");

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:px-8">
      <Link href="/roommates" className="text-sm font-semibold text-brand-700 hover:underline">
        ← Back to seekers
      </Link>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">Roommate requests</h1>
      <p className="mt-1 text-slate-600">Seekers who want to connect with you, and the ones you reached out to.</p>

      <section className="mt-8">
        <Title count={incoming.length}>Waiting for you</Title>
        {incoming.length === 0 ? (
          <EmptyState icon={UsersIcon} title="No new requests">
            When another seeker wants to connect, it shows up here.
          </EmptyState>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {incoming.map((r) => (
              <li key={r.id} className="rounded-3xl border border-slate-200 bg-white p-5">
                <Person p={r} />
                <p className="mt-3 line-clamp-3 text-sm text-slate-600">{r.bio || "No bio yet."}</p>
                <p className="mt-2 text-xs font-semibold text-amber-700">{expiryText(r.created_at)}</p>
                <p className="mt-1 text-xs text-slate-500">If you accept, you both see each other&apos;s phone number.</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <RpcButton fn="respond_roommate_request" args={{ p_id: r.id, p_accept: true }} tone="green">
                    Accept
                  </RpcButton>
                  <RpcButton
                    fn="respond_roommate_request"
                    args={{ p_id: r.id, p_accept: false }}
                    tone="soft"
                    confirm="Decline this request? You will not see each other in the list again."
                  >
                    Decline
                  </RpcButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <Title count={connected.length}>Connected</Title>
        {connected.length === 0 ? (
          <p className="text-sm text-slate-600">People who accept your request, or whose request you accept, appear here with their phone number.</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {connected.map((r) => (
              <li key={r.id} className="rounded-3xl border border-green-200 bg-white p-5">
                <div className="flex items-start justify-between gap-2">
                  <Person p={r} />
                  <Pill tone="green">Connected</Pill>
                </div>
                {r.phone ? (
                  <div className="mt-4">
                    <p className="text-sm font-semibold text-slate-900">{r.phone}</p>
                    <div className="mt-2 flex gap-2">
                      <a
                        href={`tel:${r.phone}`}
                        className="flex-1 rounded-xl bg-brand-600 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-brand-700"
                      >
                        Call
                      </a>
                      <a
                        href={whatsappLink(r.phone)}
                        target="_blank"
                        rel="noreferrer"
                        className="flex-1 rounded-xl border border-brand-200 px-4 py-2.5 text-center text-sm font-semibold text-brand-700 hover:bg-brand-50"
                      >
                        WhatsApp
                      </a>
                    </div>
                  </div>
                ) : (
                  <p className="mt-4 text-sm text-slate-600">No phone number on file.</p>
                )}
                <div className="mt-3">
                  <ReportBlock userId={r.user_id} afterBlockHref="/roommates" />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {sent.length > 0 && (
        <section className="mt-10">
          <Title count={sent.length}>Requests you sent</Title>
          <ul className="grid gap-4 md:grid-cols-2">
            {sent.map((r) => (
              <li key={r.id} className="rounded-3xl border border-slate-200 bg-white p-5">
                <Person p={r} />
                <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
                  <Pill tone="amber">Waiting</Pill>
                  <p className="text-xs font-semibold text-amber-700">{expiryText(r.created_at)}</p>
                  <div className="sm:ml-auto">
                    <RpcButton
                      fn="cancel_roommate_request"
                      args={{ p_id: r.id }}
                      tone="soft"
                      confirm="Cancel this request? Your Connect Point will not be returned."
                    >
                      Cancel
                    </RpcButton>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {declined.length > 0 && (
        <section className="mt-10">
          <Title count={declined.length}>Declined</Title>
          <ul className="grid gap-4 md:grid-cols-2">
            {declined.map((r) => (
              <li key={r.id} className="rounded-3xl border border-slate-200 bg-white p-5">
                <Person p={r} />
                <p className="mt-3 text-sm text-slate-600">Declined your request.</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
