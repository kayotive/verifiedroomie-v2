"use client";

import { useState } from "react";
import Link from "next/link";
import { LOCATIONS } from "@/lib/locations";
import { TYPE_OPTIONS } from "@/lib/apartmentTypes";

const field =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm transition focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:bg-slate-50 disabled:text-slate-400";
const label = "mb-1.5 block text-xs font-medium text-slate-500";

/** City or town, area and apartment type for the owners' read-only listings page. A normal GET form. */
export default function MarketFilters({
  state,
  area,
  type = "",
  action = "/market",
  showType = true,
  buttonText = "Show rents",
  showGender = false,
  gender = "",
}: {
  state: string;
  area: string;
  type?: string;
  action?: string;
  showType?: boolean;
  buttonText?: string;
  showGender?: boolean;
  gender?: string;
}) {
  const [st, setSt] = useState(state);
  const loc = LOCATIONS.find((l) => l.state === st);
  const active = [state, area, showType ? type : "", showGender ? gender : ""].filter(Boolean).length;

  return (
    <form method="get" action={action} className="rounded-3xl border border-slate-200 bg-white p-4 shadow-card sm:p-5">
      <div className={`grid gap-3 ${showType || showGender ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
        <div>
          <label htmlFor="mk-state" className={label}>City or town</label>
          <select id="mk-state" name="state" value={st} onChange={(e) => setSt(e.target.value)} className={field}>
            <option value="">All cities and towns</option>
            {LOCATIONS.map((l) => (
              <option key={l.state} value={l.state}>{l.state}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="mk-area" className={label}>Area</label>
          <select key={st} id="mk-area" name="area" defaultValue={st === state ? area : ""} disabled={!loc} className={field}>
            <option value="">{loc ? `Anywhere in ${loc.state}` : "Pick a city or town first"}</option>
            {loc?.areas.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>
        {showGender && (
          <div>
            <label htmlFor="mk-gender" className={label}>Gender</label>
            <select id="mk-gender" name="gender" defaultValue={gender} className={field}>
              <option value="">Men and women</option>
              <option value="male">Men</option>
              <option value="female">Women</option>
            </select>
          </div>
        )}
        {showType && (
        <div>
          <label htmlFor="mk-type" className={label}>Apartment type</label>
          <select id="mk-type" name="type" defaultValue={type} className={field}>
            <option value="">Any type</option>
            {TYPE_OPTIONS.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </div>
        )}
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button type="submit" className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700">
          {buttonText}
        </button>
        {active > 0 && (
          <Link href={action} className="text-sm font-semibold text-slate-600 hover:text-slate-900">Clear</Link>
        )}
      </div>
    </form>
  );
}
