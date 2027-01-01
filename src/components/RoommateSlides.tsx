"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/ui";
import { lookingText } from "@/lib/locations";

export type SlidePerson = {
  user_id: string;
  first_name: string;
  age: number | null;
  gender: string | null;
  occupation: string | null;
  avatar_url: string | null;
  looking_state: string | null;
  looking_area: string | null;
};

const genderLabels: Record<string, string> = { male: "Male", female: "Female", other: "Other" };
const occupationLabels: Record<string, string> = {
  student: "Student",
  nysc_corper: "NYSC Corper",
  professional: "Professional",
  other: "Other",
};

/** Other seekers, one after another. Slides every 4 seconds; stops while you touch or hover it, and for people who prefer less motion. */
export default function RoommateSlides({ people }: { people: SlidePerson[] }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [still, setStill] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const resume = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch {
      setStill(false);
    }
  }, []);

  useEffect(() => {
    if (paused || still || people.length < 2) return;
    timer.current = setInterval(() => setI((n) => (n + 1) % people.length), 4000);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [paused, still, people.length]);

  useEffect(
    () => () => {
      if (resume.current) clearTimeout(resume.current);
    },
    []
  );

  // On a phone, pause while a finger is on the card and carry on a few seconds after it lifts
  const touchStart = () => {
    if (resume.current) clearTimeout(resume.current);
    setPaused(true);
  };
  const touchEnd = () => {
    if (resume.current) clearTimeout(resume.current);
    resume.current = setTimeout(() => setPaused(false), 6000);
  };

  return (
    <section className="mx-auto max-w-7xl px-5 pt-6 sm:px-8">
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
            <h2 className="text-lg font-extrabold text-slate-900">🤝 Rent is lighter when two carry it</h2>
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
                  <Link
                    key={p.user_id}
                    href="/roommates"
                    aria-hidden={idx !== i}
                    tabIndex={idx === i ? 0 : -1}
                    className={`absolute inset-0 flex items-center gap-4 transition-all duration-700 ease-out ${
                      idx === i ? "translate-x-0 opacity-100" : idx < i ? "-translate-x-8 opacity-0" : "translate-x-8 opacity-0"
                    }`}
                  >
                    <Avatar src={p.avatar_url} name={p.first_name} size={96} zoom={false} />
                    <div className="min-w-0">
                      <p className="truncate text-xl font-extrabold text-slate-900">{p.first_name}</p>
                      {bits.length > 0 && <p className="mt-0.5 text-sm text-slate-600">{bits.join(" · ")}</p>}
                      {place && <p className="mt-1 text-sm font-medium text-brand-700">📍 Looking in {place}</p>}
                    </div>
                  </Link>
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
    </section>
  );
}
