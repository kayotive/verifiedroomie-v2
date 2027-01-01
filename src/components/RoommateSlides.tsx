"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Avatar, Pill, ActivityBadge } from "@/components/ui";
import RoommateConnectButton from "@/components/RoommateConnectButton";
import CardConnect from "@/components/CardConnect";
import { lookingText } from "@/lib/locations";

export type SlidePerson = {
  user_id: string;
  first_name: string;
  age: number | null;
  gender: string | null;
  occupation: string | null;
  smoking?: string | null;
  bio?: string | null;
  last_active_at?: string | null;
  /** When the person joined (owner view only): used for the "New" tag */
  created_at?: string | null;
  avatar_url: string | null;
  looking_state: string | null;
  looking_area: string | null;
};

const genderLabels: Record<string, string> = { male: "Male", female: "Female", other: "Other" };
const smokingLabels: Record<string, string> = { non_smoker: "Non-smoker", smoker: "Smoker" };
const occupationLabels: Record<string, string> = {
  student: "Student",
  nysc_corper: "NYSC Corper",
  professional: "Professional",
  other: "Other",
};

/** Other seekers, one after another. Slides every 4 seconds; stops while you touch or hover it, and for people who prefer less motion. */
export default function RoommateSlides({
  people,
  points,
  variant = "seeker",
  total = 0,
  needsListing = false,
}: {
  people: SlidePerson[];
  points: number;
  /** "seeker": a seeker looking at other seekers. "owner": an owner looking at seekers. */
  variant?: "seeker" | "owner";
  /** How many people are looking in all; shown only when it is 10 or more */
  total?: number;
  /** Owner without an apartment yet: the Connect button sends them to add one first */
  needsListing?: boolean;
}) {
  const owner = variant === "owner";
  const isNewPerson = (p: SlidePerson) =>
    !!p.created_at && Date.now() - new Date(p.created_at).getTime() < 3 * 24 * 60 * 60 * 1000;
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [still, setStill] = useState(false);
  const [open, setOpen] = useState<SlidePerson | null>(null);
  const resumed = useRef(false);
  const resume = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch {
      setStill(false);
    }
  }, []);

  useEffect(() => {
    if (paused || still || open || people.length < 2) return;
    // After a pause the first move comes quickly (1.5 s), then every 4 s as usual
    let delay = resumed.current ? 1500 : 4000;
    resumed.current = false;
    let t: ReturnType<typeof setTimeout>;
    const tick = () => {
      setI((n) => (n + 1) % people.length);
      delay = 4000;
      t = setTimeout(tick, delay);
    };
    t = setTimeout(tick, delay);
    return () => clearTimeout(t);
  }, [paused, still, open, people.length]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  useEffect(
    () => () => {
      if (resume.current) clearTimeout(resume.current);
    },
    []
  );

  // On a phone, pause while a finger is on the card and carry on 4 seconds after it lifts
  const touchStart = () => {
    if (resume.current) clearTimeout(resume.current);
    setPaused(true);
  };
  const touchEnd = () => {
    if (resume.current) clearTimeout(resume.current);
    resume.current = setTimeout(() => {
      resumed.current = true;
      setPaused(false);
    }, 700);
  };

  return (
    <section className={owner ? "mt-6" : "mx-auto max-w-7xl px-5 pt-6 sm:px-8"}>
      <div
        className="overflow-hidden rounded-3xl border border-brand-100 bg-white shadow-sm"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onTouchStart={touchStart}
        onTouchEnd={touchEnd}
        onTouchCancel={touchEnd}
      >
        <div className="grid gap-0 sm:grid-cols-[1.1fr_1fr]">
          <div className="bg-brand-50/70 p-5 sm:p-6">
            {owner ? (
              <>
                <h2 className="text-lg font-extrabold text-slate-900">
                  {total >= 10 ? `🔎 ${total} seekers are looking for a room` : "🔎 Seekers are looking for a room"}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {needsListing
                    ? "Add your apartment so they can find you, then send a request to someone you would be comfortable living with."
                    : "Choose someone you would be comfortable sharing with and send a request. Your rent is lighter when the room is shared."}
                </p>
                <p className="mt-2 text-sm text-slate-600">
                  A request costs 1 Connect Point, about ₦500 on the Starter pack. If they don&apos;t answer in 3 days, your
                  point comes back.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {needsListing && (
                    <Link
                      href="/listings/new"
                      className="inline-flex rounded-full bg-amber-500 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-amber-600"
                    >
                      Add my apartment
                    </Link>
                  )}
                  <Link
                    href="/people"
                    className="inline-flex rounded-full bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-700"
                  >
                    See everyone →
                  </Link>
                </div>
              </>
            ) : (
              <>
                <h2 className="text-lg font-extrabold text-slate-900">
                  {total >= 10 ? `🤝 ${total} seekers want someone to share with` : "🤝 Rent is lighter when two carry it"}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  These seekers are looking for someone to share with. Good housemates often become close friends, and sometimes
                  business partners.
                </p>
                <p className="mt-2 text-sm text-slate-600">
                  A request costs 1 Connect Point, about ₦500 on the Starter pack. If they don&apos;t answer in 3 days, your point
                  comes back.
                </p>
                <Link
                  href="/roommates"
                  className="mt-3 inline-flex rounded-full bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-700"
                >
                  See everyone and say hello →
                </Link>
              </>
            )}
          </div>

          <div className="relative p-5 sm:p-6">
            <div className="relative h-36 overflow-hidden" aria-live={paused ? "polite" : "off"}>
              {people.map((p, idx) => {
                const place = lookingText(p.looking_state, p.looking_area);
                const bits = [
                  p.age ? `${p.age} yrs` : null,
                  p.gender ? genderLabels[p.gender] ?? null : null,
                  p.occupation ? occupationLabels[p.occupation] ?? null : null,
                ].filter(Boolean);
                return (
                  <button
                    key={p.user_id}
                    type="button"
                    onClick={() => setOpen(p)}
                    aria-label={`Open ${p.first_name}'s card`}
                    aria-hidden={idx !== i}
                    tabIndex={idx === i ? 0 : -1}
                    className={`absolute inset-0 flex w-full items-center gap-4 text-left transition-all duration-700 ease-out ${
                      idx === i
                        ? "pointer-events-auto translate-x-0 opacity-100"
                        : `pointer-events-none ${idx < i ? "-translate-x-8" : "translate-x-8"} opacity-0`
                    }`}
                  >
                    <Avatar src={p.avatar_url} name={p.first_name} size={96} zoom={false} />
                    <div className="min-w-0">
                      <p className="truncate text-xl font-extrabold text-slate-900">
                        {p.first_name}
                        {isNewPerson(p) && <span className="ml-2 rounded-full bg-brand-600 px-2 py-0.5 align-middle text-[11px] font-bold text-white">New</span>}
                      </p>
                      {bits.length > 0 && <p className="mt-0.5 text-sm text-slate-600">{bits.join(" · ")}</p>}
                      {place && <p className="mt-1 text-sm font-medium text-brand-700">📍 Looking in {place}</p>}
                    </div>
                  </button>
                );
              })}
            </div>
            {people.length > 1 && (
              <div className="mt-3 flex items-center justify-center gap-1.5">
                {people.map((p, idx) => (
                  <button
                    key={p.user_id}
                    type="button"
                    aria-label={`Show person ${idx + 1}`}
                    onClick={() => setI(idx)}
                    className={`h-2 rounded-full transition-all ${idx === i ? "w-5 bg-brand-600" : "w-2 bg-slate-300"}`}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 p-4 sm:items-center"
            role="dialog"
            aria-modal="true"
            aria-label={`${open.first_name}'s card`}
            onClick={() => setOpen(null)}
          >
            <div
              className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl bg-white p-6 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setOpen(null)}
                aria-label="Close"
                className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-lg font-bold text-slate-600 hover:bg-slate-200"
              >
                ✕
              </button>
              <div className="flex items-start gap-4 pr-8">
                <div className="flex w-[88px] shrink-0 flex-col items-center gap-2">
                  <Avatar src={open.avatar_url} name={open.first_name} size={72} className="ring-4 ring-brand-50" />
                  {open.last_active_at && <ActivityBadge iso={open.last_active_at} stacked className="text-sm text-slate-500" />}
                </div>
                <div className="min-w-0">
                  <p className="break-words text-lg font-bold leading-tight text-slate-900">
                    {open.first_name || "Member"}
                    {isNewPerson(open) && <span className="ml-2 rounded-full bg-brand-600 px-2 py-0.5 align-middle text-[11px] font-bold text-white">New</span>}
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    {[
                      open.age ? `${open.age} yrs` : null,
                      open.gender ? genderLabels[open.gender] ?? null : null,
                      open.occupation ? occupationLabels[open.occupation] ?? null : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {open.smoking && smokingLabels[open.smoking] && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Pill>{smokingLabels[open.smoking]}</Pill>
                    </div>
                  )}
                </div>
              </div>
              {open.looking_state && (
                <p className="mt-3 text-xs font-semibold text-brand-700">
                  📍 Looking in: {lookingText(open.looking_state, open.looking_area)}
                </p>
              )}
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-600">
                {open.bio || "This member hasn't written a bio yet."}
              </p>
              <div className="mt-5">
                {owner ? (
                  <CardConnect
                    receiverId={open.user_id}
                    points={points}
                    name={open.first_name || "this person"}
                    avatarUrl={open.avatar_url}
                    summary={[open.age ? `${open.age} years old` : null, open.occupation ? occupationLabels[open.occupation] ?? null : null]
                      .filter(Boolean)
                      .join(" · ") || undefined}
                    needsListing={needsListing}
                  />
                ) : (
                  <RoommateConnectButton
                    receiverId={open.user_id}
                    points={points}
                    name={open.first_name || "this person"}
                    summary={[open.age ? `${open.age} yrs` : null, open.occupation ? occupationLabels[open.occupation] ?? null : null]
                      .filter(Boolean)
                      .join(" · ")}
                    avatarUrl={open.avatar_url}
                  />
                )}
              </div>
              <button
                type="button"
                onClick={() => setOpen(null)}
                className="mt-3 w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                ← Back
              </button>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
