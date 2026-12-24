"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Avatar, Pill } from "@/components/ui";
import RpcButton from "@/components/RpcButton";
import { GROUP_STATUS_LABELS, genderWord, groupLabel, naira } from "@/lib/groups";

type Person = {
  user_id: string;
  role?: "owner" | "member";
  first_name: string;
  age: number | null;
  gender: string | null;
  occupation: string | null;
  smoking: string | null;
  avatar_url: string | null;
  bio: string | null;
};
type Detail = {
  id: string;
  state: string;
  area: string | null;
  apartment_type: string;
  total_rent: number;
  per_person: number;
  people_needed: number;
  member_count: number;
  gender: string;
  about: string;
  status: string;
  admin_hidden: boolean;
  members: Person[];
  requests: Person[] | null;
  link: string | null;
};

const occupationLabels: Record<string, string> = {
  student: "Student",
  nysc_corper: "NYSC Corper",
  professional: "Professional",
  other: "Other",
};

/** Inside a report: a button that opens the reported group in a pop-up. Close it and you are back on the report. */
export default function ReportedGroup({ groupId }: { groupId: string }) {
  const [open, setOpen] = useState(false);
  const [d, setD] = useState<Detail | null>(null);
  const [past, setPast] = useState<Person[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error } = await createClient().rpc("get_group_detail", { p_group: groupId });
    setLoading(false);
    if (error) return setError(error.message);
    if (!data) return setError("This group could not be found. It may have been deleted.");
    const detail = data as Detail;
    setD(detail);
    if (detail.status === "closed" || detail.status === "housed") {
      const { data: hist } = await createClient().rpc("admin_group_history", { p_group: groupId });
      setPast(Array.isArray(hist) ? (hist as Person[]) : []);
    }
  }, [groupId]);

  useEffect(() => {
    if (open && !d) load();
  }, [open, d, load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const ended = d?.status === "closed" || d?.status === "housed";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 w-full rounded-xl bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-700"
      >
        👥 View the reported group
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Reported group"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-lg font-extrabold text-slate-900">
                {d ? groupLabel(d) : "Reported group"}
              </h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="rounded-full p-2 text-xl leading-none text-slate-500 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            {loading && !d && <p className="mt-4 text-sm text-slate-500">Loading...</p>}
            {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

            {d && (
              <div className="mt-3 flex flex-col gap-4 text-sm">
                <div className="flex flex-wrap gap-2">
                  <Pill tone={d.status === "open" ? "green" : d.status === "paused" ? "amber" : "slate"}>
                    {GROUP_STATUS_LABELS[d.status] ?? d.status}
                  </Pill>
                  {d.admin_hidden && <Pill tone="amber">Hidden by admin</Pill>}
                  <Pill>
                    {d.member_count} of {d.people_needed} joined
                  </Pill>
                </div>

                <div>
                  <p className="font-semibold text-slate-900">Why it was started</p>
                  <p className="mt-1 whitespace-pre-line text-slate-700">{d.about}</p>
                </div>

                <p className="text-slate-700">
                  <span className="font-semibold text-slate-900">Rent:</span> {naira(d.total_rent)} a year,
                  about {naira(d.per_person)} each.
                </p>

                <div>
                  <p className="font-semibold text-slate-900">
                    {ended ? "People who were in the group when it ended" : "People in the group"}
                  </p>
                  <ul className="mt-2 flex flex-col gap-2">
                    {(d.members.length > 0 ? d.members : past).map((m) => {
                      const bits = [
                        m.gender ? genderWord[m.gender] : null,
                        m.occupation ? occupationLabels[m.occupation] : null,
                      ].filter(Boolean);
                      return (
                        <li key={m.user_id} className="flex items-start gap-3 rounded-xl bg-slate-50 p-3">
                          <Avatar src={m.avatar_url} name={m.first_name} size={40} zoom={false} />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900">
                              {m.first_name}
                              {m.age ? `, ${m.age}` : ""}
                              {m.role === "owner" && (
                                <span className="ml-2 rounded-full bg-brand-600 px-2 py-0.5 text-xs font-bold text-white">
                                  Started it
                                </span>
                              )}
                            </p>
                            {bits.length > 0 && <p className="text-xs text-slate-500">{bits.join(" · ")}</p>}
                            {m.bio && <p className="mt-1 text-slate-600">{m.bio}</p>}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <p className="text-slate-700">
                  <span className="font-semibold text-slate-900">Waiting to join:</span>{" "}
                  {(d.requests ?? []).length}
                </p>

                {d.link && (
                  <a
                    href={d.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-brand-700 hover:text-brand-800"
                  >
                    Open their WhatsApp group →
                  </a>
                )}

                <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
                  Suspending the person (on the report card) does not close the group. Hide the group to take
                  it off the list for now, or close it for good to free its members and return waiting points.
                </p>

                {!ended && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <RpcButton
                      fn="admin_hide_group"
                      args={{ p_group: d.id, p_hide: !d.admin_hidden }}
                      tone="soft"
                      onDone={load}
                    >
                      {d.admin_hidden ? "Show the group again" : "Hide the group"}
                    </RpcButton>
                    <RpcButton
                      fn="admin_close_group"
                      args={{ p_group: d.id }}
                      tone="danger"
                      confirm="Close this group for good? Its members are freed and waiting requests are refunded."
                      onDone={load}
                    >
                      Close for good
                    </RpcButton>
                  </div>
                )}
                {ended && <p className="text-slate-500">This group has ended.</p>}

                <Link
                  href={`/groups/${d.id}?from=reports`}
                  className="text-center text-xs font-semibold text-brand-700 underline decoration-brand-300 underline-offset-4 hover:decoration-brand-600"
                >
                  Open the full group page
                </Link>
              </div>
            )}

            <button
              type="button"
              onClick={() => setOpen(false)}
              className="mt-5 w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Close and go back to the report
            </button>
          </div>
        </div>
      )}
    </>
  );
}