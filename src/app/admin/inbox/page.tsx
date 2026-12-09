import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Pill } from "@/components/ui";
import { dayTime } from "@/lib/adminHistory";
import InboxActions from "./InboxActions";

type Msg = {
  id: string;
  kind: string | null;
  topic: string | null;
  name: string | null;
  email: string | null;
  message: string | null;
  page: string | null;
  created_at: string;
  status: "new" | "in_progress" | "done";
  admin_note: string | null;
  handled_at: string | null;
  handled_by_name: string | null;
  user_id: string | null;
  user_name: string | null;
  user_suspended: boolean;
  is_appeal: boolean;
};

const TABS = [
  { key: "open", label: "To do" },
  { key: "done", label: "Done" },
] as const;
const KINDS = [
  { key: "all", label: "Everything" },
  { key: "appeal", label: "Appeals" },
  { key: "contact", label: "Contact messages" },
  { key: "feedback", label: "Feedback" },
] as const;
const TOPIC_LABELS: Record<string, string> = {
  account: "Account",
  verification: "Verification",
  appeal: "Appeal a suspension",
  report: "Report a problem",
  other: "Other",
  idea: "Idea",
  problem: "Problem",
  praise: "Praise",
};

export default async function AdminInboxPage({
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
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) redirect("/dashboard");

  const tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as string) : "open";
  const kind = KINDS.some((k) => k.key === sp.kind) ? (sp.kind as string) : "all";

  const [{ data }, { data: counts }] = await Promise.all([
    supabase.rpc("admin_inbox", { p_status: tab, p_kind: kind, p_limit: 100 }),
    supabase.rpc("admin_inbox_counts"),
  ]);
  const rows = (Array.isArray(data) ? data : []) as Msg[];
  const c = (counts ?? {}) as { new?: number; in_progress?: number; open?: number; appeals?: number };

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm font-semibold text-brand-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold text-slate-900">Admin: messages and appeals</h1>
      <p className="mt-1 max-w-3xl text-slate-600">
        Everything people write to you through the Contact and Feedback forms, including suspension appeals. Every
        message has a status so nothing is forgotten. Reply by email from here, then mark it done. Reinstating a
        person closes their appeal by itself.
      </p>
      <p className="mt-2 text-sm text-slate-600">
        {c.new ?? 0} new · {c.in_progress ?? 0} in progress · {c.appeals ?? 0} appeals waiting
      </p>

      <div className="mt-5 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/admin/inbox?tab=${t.key}&kind=${kind}`}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${
              tab === t.key ? "bg-brand-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {KINDS.map((k) => (
          <Link
            key={k.key}
            href={`/admin/inbox?tab=${tab}&kind=${k.key}`}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
              kind === k.key ? "bg-slate-800 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"
            }`}
          >
            {k.label}
          </Link>
        ))}
      </div>

      <ul className="mt-6 grid items-start gap-4 lg:grid-cols-2">
        {rows.length === 0 && (
          <li className="rounded-2xl bg-slate-50 p-6 text-center text-slate-600">
            {tab === "open" ? "Nothing is waiting. Well done." : "Nothing here yet."}
          </li>
        )}
        {rows.map((m) => (
          <li key={m.id} className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={m.status === "new" ? "amber" : m.status === "in_progress" ? "brand" : "slate"}>
                {m.status === "new" ? "New" : m.status === "in_progress" ? "In progress" : "Done"}
              </Pill>
              {m.is_appeal && <Pill tone="red">Appeal</Pill>}
              <span className="text-sm font-semibold text-slate-900">
                {m.kind === "feedback" ? "Feedback" : "Contact"}: {TOPIC_LABELS[m.topic ?? "other"] ?? m.topic}
              </span>
              <span className="text-xs text-slate-500">{dayTime(m.created_at)}</span>
            </div>

            <p className="mt-2 text-sm text-slate-700">
              From <b>{m.name || "Unknown"}</b>
              {m.email && (
                <>
                  {" "}
                  ·{" "}
                  <a
                    href={`mailto:${m.email}?subject=${encodeURIComponent("Re: your message to VerifiedRoomie")}`}
                    className="font-semibold text-brand-700"
                  >
                    {m.email}
                  </a>
                </>
              )}
              {m.user_id && (
                <>
                  {" "}
                  ·{" "}
                  <Link href={`/admin/people/${m.user_id}?from=${encodeURIComponent(`/admin/inbox?tab=${tab}&kind=${kind}`)}`} className="font-semibold text-brand-700">
                    See account
                  </Link>
                  {m.user_suspended && <span className="font-semibold text-red-700"> (suspended)</span>}
                </>
              )}
            </p>
            <p className="mt-2 whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-sm text-slate-800">{m.message}</p>
            {m.page && <p className="mt-1 text-xs text-slate-500">Sent from {m.page}</p>}

            {m.is_appeal && m.status !== "done" && (
              <p className="mt-2 text-sm text-slate-600">
                To reinstate or reject this appeal, open{" "}
                <Link href="/admin/reports" className="font-semibold text-brand-700">
                  Admin: reports
                </Link>
                . The appeal closes by itself.
              </p>
            )}
            {m.status === "done" && (
              <p className="mt-2 text-xs text-slate-500">
                Closed{m.handled_by_name ? ` by ${m.handled_by_name}` : ""}
                {m.handled_at ? ` · ${dayTime(m.handled_at)}` : ""}
              </p>
            )}
            <InboxActions id={m.id} status={m.status} note={m.admin_note} />
          </li>
        ))}
      </ul>
    </main>
  );
}
