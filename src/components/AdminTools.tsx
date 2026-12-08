import Link from "next/link";
import type { ComponentType, SVGProps } from "react";
import { createClient } from "@/lib/supabase/server";
import {
  CameraIcon,
  FlagIcon,
  HomeIcon,
  MapPinIcon,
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

type Tool = {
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
export default async function AdminTools() {
  const supabase = await createClient();

  const [{ count: idWaiting }, { count: aptWaiting }, { data: vacantCounts }] = await Promise.all([
    supabase.from("id_verifications").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase
      .from("listings")
      .select("id", { count: "exact", head: true })
      .eq("status", "published")
      .eq("apartment_verified", false),
    supabase.rpc("admin_vacant_counts"),
  ]);
  const vacantWaiting = Number((vacantCounts as { pending?: number } | null)?.pending ?? 0);

  const tools: Tool[] = [
    {
      href: "/admin/identity",
      icon: ShieldCheckIcon,
      title: "Admin: identity verification",
      job: "Check the ID documents people upload.",
      how: "Match the name and face to the profile, then approve (ID verified badge) or reject with a reason.",
      badge: idWaiting ?? 0,
    },
    {
      href: "/admin/apartments",
      icon: MapPinIcon,
      title: "Admin: owner apartment verification",
      job: "Check the rooms that owners list.",
      how: "Look at the photos, video and location, then mark the apartment verified.",
      badge: aptWaiting ?? 0,
    },
    {
      href: "/admin/vacant",
      icon: HomeIcon,
      title: "Admin: agents' vacant apartments",
      job: "Approve what agents post before it goes live.",
      how: "Approve or reject new posts, spot stale ones, and mark an apartment rented when the agent goes quiet.",
      badge: vacantWaiting,
    },
    {
      href: "/admin/duplicates",
      icon: CopyIcon,
      title: "Admin: duplicate listings",
      job: "Find copied listings and apartments.",
      how: "See who posted first, ask for proof, remove a listing with a reason, or mark a pair as fine.",
    },
    {
      href: "/admin/reports",
      icon: FlagIcon,
      title: "Admin: reports",
      job: "Handle reports made about people.",
      how: "Read the reports, suspend an account as the last step, and answer appeals.",
    },
    {
      href: "/admin/photos",
      icon: CameraIcon,
      title: "Admin: profile photos",
      job: "Review profile photos.",
      how: "Flag photos that break the rules so the person has to change them.",
    },
    {
      href: "/admin/groups",
      icon: UsersIcon,
      title: "Admin: groups",
      job: "Keep an eye on seekers' groups.",
      how: "See every group, hide one, or close it for good.",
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
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tools.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className="group relative flex items-start gap-4 rounded-3xl border border-slate-200 bg-white p-5 transition duration-200 hover:-translate-y-1 hover:border-brand-200 hover:shadow-card"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 transition group-hover:bg-brand-600 group-hover:text-white">
              <t.icon className="h-6 w-6" />
            </span>
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-2 font-bold text-slate-900">
                {t.title}
                {!!t.badge && (
                  <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xs font-bold text-white">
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
    </section>
  );
}
