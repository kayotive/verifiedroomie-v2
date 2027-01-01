import Link from "next/link";
import type { ComponentType, SVGProps } from "react";
import { createClient } from "@/lib/supabase/server";
import {
  CameraIcon,
  FlagIcon,
  HomeIcon,
  MapPinIcon,
  SearchIcon,
  ShieldCheckIcon,
  UsersIcon,
} from "@/components/icons";

function CopyIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h9" />
    </svg>
  );
}

function ClockIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}
function WalletIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M3 7a2 2 0 0 1 2-2h12v4" />
      <path d="M3 7v11a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1V10a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2z" />
      <circle cx="16" cy="14.5" r="1" />
    </svg>
  );
}
function HeartbeatIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M3 12h4l2-6 4 12 2-6h6" />
    </svg>
  );
}
function InboxIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M3 13l3-8h12l3 8v6H3z" />
      <path d="M3 13h5l1 3h6l1-3h5" />
    </svg>
  );
}
function MegaphoneIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M3 11v2a1 1 0 0 0 1 1h3l8 4V6L7 10H4a1 1 0 0 0-1 1z" />
      <path d="M19 9a4 4 0 0 1 0 6" />
    </svg>
  );
}
function ListIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
    </svg>
  );
}

type Tool = {
  group: string;
  href: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  title: string;
  job: string;
  how: string;
  badge?: number;
};

/**
 * Every admin tool, each with what it is for and what you do with it.
 * Shown on the dashboard and on /admin. A number on a tile means work is waiting.
 */
const GROUP_STYLE: Record<string, { heading: string; dot: string; card: string; icon: string }> = {
  "People and trust": {
    heading: "text-brand-700",
    dot: "bg-brand-600",
    card: "border-brand-100 border-l-brand-600 bg-brand-50/60 hover:border-brand-300 hover:border-l-brand-600",
    icon: "bg-brand-100 text-brand-700 group-hover:bg-brand-600 group-hover:text-white",
  },
  Apartments: {
    heading: "text-amber-700",
    dot: "bg-amber-500",
    card: "border-amber-100 border-l-amber-500 bg-amber-50/70 hover:border-amber-300 hover:border-l-amber-500",
    icon: "bg-amber-100 text-amber-700 group-hover:bg-amber-500 group-hover:text-white",
  },
  System: {
    heading: "text-slate-700",
    dot: "bg-slate-500",
    card: "border-slate-200 border-l-slate-500 bg-slate-50 hover:border-slate-300 hover:border-l-slate-500",
    icon: "bg-slate-200 text-slate-700 group-hover:bg-slate-600 group-hover:text-white",
  },
  "Money and records": {
    heading: "text-green-700",
    dot: "bg-green-600",
    card: "border-green-100 border-l-green-600 bg-green-50/60 hover:border-green-300 hover:border-l-green-600",
    icon: "bg-green-100 text-green-700 group-hover:bg-green-600 group-hover:text-white",
  },
};

export default async function AdminTools() {
  const supabase = await createClient();
  const { data: todayData } = await supabase.rpc("admin_today_counts");
  const today = (todayData ?? null) as { joined_today: number; joined_yesterday: number; active_today: number } | null;

  const [{ count: idWaiting }, { count: aptWaiting }, { data: vacantCounts }, { data: payCounts }, { data: proofs }] = await Promise.all([
    supabase.from("id_verifications").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase
      .from("listings")
      .select("id", { count: "exact", head: true })
      .eq("status", "published")
      .eq("apartment_verified", false),
    supabase.rpc("admin_vacant_counts"),
    supabase.rpc("admin_payment_counts"),
    supabase.rpc("admin_open_proofs"),
  ]);
  const { count: photosWaiting } = await supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("photo_status", "unreviewed")
    .eq("is_suspended", false)
    .eq("is_admin", false)
    .not("avatar_url", "is", null);
  const { data: myFactors } = await supabase.auth.mfa.listFactors();
  const twoStepMissing = (myFactors?.totp ?? []).length === 0 ? 1 : 0;
  const { data: health } = await supabase.rpc("admin_job_health");
  const hj = (health ?? {}) as { jobs?: { state: string }[]; emails_unsent?: number; payments_stuck?: number };
  const healthProblems =
    (hj.jobs ?? []).filter((j) => !["ok", "new"].includes(j.state)).length + (Number(hj.emails_unsent ?? 0) > 0 ? 1 : 0);
  const { data: inboxCounts } = await supabase.rpc("admin_inbox_counts");
  const inboxOpen = Number((inboxCounts as { open?: number } | null)?.open ?? 0);
  const stuckPayments = Number((payCounts as { stuck?: number } | null)?.stuck ?? 0);
  const overdueProofs = (Array.isArray(proofs) ? (proofs as { overdue?: boolean }[]) : []).filter((x) => x.overdue).length;
  const vacantWaiting = Number((vacantCounts as { pending?: number } | null)?.pending ?? 0);

  const tools: Tool[] = [
    {
      group: "People and trust",
      href: "/admin/identity",
      icon: ShieldCheckIcon,
      title: "Admin: identity verification",
      job: "Check the ID documents people upload.",
      how: "Match the name and face to the profile, then approve (ID verified badge) or reject with a reason.",
      badge: idWaiting ?? 0,
    },
    {
      group: "Apartments",
      href: "/admin/apartments",
      icon: MapPinIcon,
      title: "Admin: owner apartment verification",
      job: "Check the rooms that owners list.",
      how: "Look at the photos and location, then mark the apartment verified.",
      badge: aptWaiting ?? 0,
    },
    {
      group: "Apartments",
      href: "/admin/vacant",
      icon: HomeIcon,
      title: "Admin: agents' vacant apartments",
      job: "Approve what agents post before it goes live.",
      how: "Approve or reject new posts, spot stale ones, and mark an apartment rented when the agent goes quiet.",
      badge: vacantWaiting,
    },
    {
      group: "Apartments",
      href: "/admin/duplicates",
      icon: CopyIcon,
      title: "Admin: duplicate apartments",
      job: "Find apartments copied between different accounts.",
      how: "See who posted first, ask for proof, remove an apartment with a reason, or mark a pair as fine.",
    },
    {
      group: "People and trust",
      href: "/admin/users",
      icon: UsersIcon,
      title: "Admin: view all users",
      job: "See every owner, seeker and agent.",
      how: "Browse them as cards in three tabs, open a profile or apartment, and suspend, review a photo or verify an apartment.",
    },
    {
      group: "People and trust",
      href: "/admin/reports",
      icon: FlagIcon,
      title: "Admin: reports",
      job: "Handle reports made about people.",
      how: "Read the reports, suspend an account as the last step, and answer appeals.",
    },
    {
      group: "People and trust",
      href: "/admin/inbox",
      icon: InboxIcon,
      title: "Admin: messages and appeals",
      job: "Answer what people write to you.",
      how: "Contact messages, feedback and suspension appeals, each with a status: new, in progress or done.",
      badge: inboxOpen,
    },
    {
      group: "People and trust",
      href: "/admin/leavers",
      icon: UsersIcon,
      title: "Admin: who left a group",
      job: "Check complaints about leaving or removal.",
      how: "See who left or was removed, when, from which group, and who led it.",
    },
    {
      group: "People and trust",
      href: "/admin/photos",
      icon: CameraIcon,
      title: "Admin: profile photos",
      job: "Review profile photos.",
      how: "Flag photos that break the rules so the person has to change them.",
      badge: photosWaiting ?? 0,
    },
    {
      group: "Apartments",
      href: "/admin/groups",
      icon: UsersIcon,
      title: "Admin: groups",
      job: "Keep an eye on seekers' groups.",
      how: "See every group, hide one, or close it for good.",
    },
    {
      group: "People and trust",
      href: "/admin/connections",
      icon: UsersIcon,
      title: "Admin: connections",
      job: "See who is reaching out to whom.",
      how: "Requests per day and per kind (seeker to owner, owner to seeker, seeker to seeker, groups), how many were accepted, and the latest ones.",
    },
    {
      group: "People and trust",
      href: "/admin/people",
      icon: SearchIcon,
      title: "Admin: find a person",
      job: "Look up anyone by name or email.",
      how: "See their role, points, ID status, apartments, reports, payments and everything admins did about them.",
    },
    {
      group: "Apartments",
      href: "/admin/proof",
      icon: ClockIcon,
      title: "Admin: proof overdue",
      job: "Follow up on people you asked for proof.",
      how: "Close a request when proof arrives, ask again, or take the apartment down after 3 days of silence.",
      badge: overdueProofs,
    },
    {
      group: "Money and records",
      href: "/admin/payments",
      icon: WalletIcon,
      title: "Admin: payments",
      job: "Solve \"I paid and got nothing\".",
      how: "See every purchase, re-check a payment with Paystack, or add the points by hand with a written reason.",
      badge: stuckPayments,
    },
    {
      group: "System",
      href: "/admin/security",
      icon: ShieldCheckIcon,
      title: "Admin: two-step login",
      job: "Protect your admin account with a code from your phone.",
      how: "Scan a QR code once with an authenticator app. After that, every login asks for a 6-digit code.",
      badge: twoStepMissing,
    },
    {
      group: "System",
      href: "/admin/watermark",
      icon: CameraIcon,
      title: "Admin: mark old apartment photos",
      job: "Add the faint VerifiedRoomie mark to photos uploaded before it existed.",
      how: "Test with one photo, then mark the rest. Originals are backed up first and can be put back.",
    },
    {
      group: "System",
      href: "/admin/health",
      icon: HeartbeatIcon,
      title: "Admin: system health",
      job: "Check that the automatic jobs ran.",
      how: "Reminders, expiries and emails run by themselves. This shows if any of them failed or went quiet.",
      badge: healthProblems,
    },
    {
      group: "Money and records",
      href: "/admin/broadcast",
      icon: MegaphoneIcon,
      title: "Admin: announcements",
      job: "Tell everyone about a change.",
      how: "Send a notice to everyone, seekers, owners or agents: new pricing, downtime, new rules.",
    },
    {
      group: "Money and records",
      href: "/admin/audit",
      icon: ListIcon,
      title: "Admin: audit",
      job: "See people, money, points and role changes.",
      how: "Totals by role and gender, every successful purchase with a grand total and CSV, where all the Connect Points are, and who switched role.",
    },
    {
      group: "Money and records",
      href: "/admin/history",
      icon: ListIcon,
      title: "Admin: action history",
      job: "See what admins did, and why.",
      how: "A log of removals, proof requests, rejections, rented marks and manual payments.",
    },
  ];

  return (
    <section className="mt-10" aria-labelledby="admin-tools-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="admin-tools-heading" className="text-xl font-extrabold text-slate-900">
          Admin tools
        </h2>
        <p className="text-sm text-slate-500">A number on a tool means something is waiting for you.</p>
      </div>
      {today && (
        <Link
          href="/admin/audit?tab=overview"
          className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-2 rounded-3xl border border-brand-100 bg-brand-50/60 p-5 transition hover:border-brand-300"
        >
          <span>
            <span className="block text-sm font-semibold text-slate-600">New people today</span>
            <span className="block text-3xl font-extrabold text-slate-900">{Number(today.joined_today).toLocaleString("en-NG")}</span>
          </span>
          <span className="text-sm text-slate-600">
            <b className="text-slate-900">{Number(today.joined_yesterday).toLocaleString("en-NG")}</b> yesterday ·{" "}
            <b className="text-slate-900">{Number(today.active_today).toLocaleString("en-NG")}</b> active today
          </span>
          <span className="ml-auto text-sm font-semibold text-brand-700">Open the audit →</span>
        </Link>
      )}
      {["People and trust", "Apartments", "Money and records", "System"].map((g) => {
        const c = GROUP_STYLE[g];
        return (
        <div key={g} className="mt-6">
          <h3 className={`flex items-center gap-2 text-sm font-bold uppercase tracking-wide ${c.heading}`}>
            <span className={`h-2.5 w-2.5 rounded-full ${c.dot}`} aria-hidden="true" />
            {g}
          </h3>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {tools
              .filter((t) => t.group === g)
              .map((t) => (
                <Link
                  key={t.href}
                  href={t.href}
                  className={`group relative flex items-start gap-4 rounded-3xl border border-l-[6px] p-5 transition duration-200 hover:-translate-y-1 hover:shadow-card ${c.card}`}
                >
                  <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition ${c.icon}`}>
                    <t.icon className="h-6 w-6" />
                  </span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2 font-bold text-slate-900">
                      {t.title}
                      {!!t.badge && (
                        <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white shadow-sm">
                          {t.badge} waiting
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block text-sm font-semibold text-slate-700">{t.job}</span>
                    <span className="mt-0.5 block text-sm text-slate-600">{t.how}</span>
                  </span>
                </Link>
              ))}
          </div>
        </div>
        );
      })}
    </section>
  );
}
