"use client";

import { useState } from "react";
import Link from "next/link";
import { GROUP_LOCATIONS, GROUP_TYPE_LABELS } from "@/lib/groups";
import { stateLabel } from "@/lib/locations";

const field =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm transition focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:bg-slate-50 disabled:text-slate-400";
const label = "mb-1.5 block text-xs font-medium text-slate-500";

/** Where (Lagos hubs and Abuja only), area and apartment type. A normal GET form. */
export default function GroupFilters({
  state,
  area,
  type,
  sort,
}: {
  state: string;
  area: string;
  type: string;
  sort: string;
}) {
  const [st, setSt] = useState(state);
  const loc = GROUP_LOCATIONS.find((l) => l.state === st);
  const active = [state, area, type].filter(Boolean).length;

  return (
    <form
      method="get"
      action="/groups"
      className="rounded-3xl border border-slate-200 bg-white p-4 shadow-card sm:p-5"
    >
      {sort && sort !== "recent" && <input type="hidden" name="sort" value={sort} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
        <div className="lg:col-span-3">
          <label htmlFor="gf-state" className={label}>
            City or town
          </label>
          <select
            id="gf-state"
            name="state"
            value={st}
            onChange={(e) => setSt(e.target.value)}
            className={field}
          >
            <option value="">Lagos and Abuja</option>
            {GROUP_LOCATIONS.map((l) => (
              <option key={l.state} value={l.state}>
                {stateLabel(l)}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-3">
          <label htmlFor="gf-area" className={label}>
            Area
          </label>
          <select
            key={st}
            id="gf-area"
            name="area"
            defaultValue={st === state ? area : ""}
            disabled={!loc}
            className={field}
          >
            <option value="">{loc ? `Anywhere in ${stateLabel(loc)}` : "Pick a city or town first"}</option>
            {loc?.areas.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-3">
          <label htmlFor="gf-type" className={label}>
            Apartment type
          </label>
          <select id="gf-type" name="type" defaultValue={type} className={field}>
            <option value="">Any type</option>
            {Object.entries(GROUP_TYPE_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-3">
          <button
            type="submit"
            className="flex-1 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
          >
            Search
          </button>
          {active > 0 && (
            <Link
              href="/groups"
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Clear
            </Link>
          )}
        </div>
      </div>
    </form>
  );
}