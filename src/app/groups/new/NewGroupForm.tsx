"use client";

import { friendlyError } from "@/lib/friendlyError";
import { APARTMENT_RENT_MAX, rentProblem } from "@/lib/sanity";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { GROUP_LOCATIONS, GROUP_TYPE_LABELS, naira } from "@/lib/groups";
import { stateLabel } from "@/lib/locations";

const field =
  "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:bg-slate-50 disabled:text-slate-400";
const label = "mb-1.5 block text-sm font-semibold text-slate-800";
const help = "mt-1 text-xs text-slate-500";

export default function NewGroupForm({
  defaultState,
  defaultArea,
}: {
  defaultState: string;
  defaultArea: string;
}) {
  const router = useRouter();
  const [state, setState] = useState(defaultState);
  const [area, setArea] = useState(defaultArea);
  const [type, setType] = useState("");
  const [rent, setRent] = useState("");
  const [people, setPeople] = useState(3);
  const [about, setAbout] = useState("");
  const [link, setLink] = useState("");
  const [shareNumber, setShareNumber] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loc = GROUP_LOCATIONS.find((l) => l.state === state);
  const rentNum = Number(rent) || 0;
  const share = rentNum > 0 ? Math.round(rentNum / people) : 0;

  // People often paste WhatsApp's whole message ("Join my group: https://chat.whatsapp.com/..."): keep only the link
  function onLinkChange(value: string) {
    const m = /https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]+(\?[A-Za-z0-9=&_%.-]*)?/i.exec(value);
    setLink(m ? m[0] : value);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!state) return setError("Please choose the city or town.");
    if (!type) return setError("Please choose the apartment type.");
    const rentIssue = rentProblem(rentNum, APARTMENT_RENT_MAX);
    if (rentIssue) return setError(rentIssue.replace("yearly rent", "total yearly rent"));
    if (/\d/.test(about)) return setError("Numbers are not allowed in the description. Write them in words instead.");
    if (about.trim().length < 10) return setError("Please write at least 10 characters about your group.");
    if (link.trim() && !/^https:\/\/chat\.whatsapp\.com\//i.test(link.trim())) {
      return setError("That does not look like a WhatsApp group link. It starts with https://chat.whatsapp.com/ . You can also leave it empty and add it later.");
    }

    setLoading(true);
    const { data, error } = await createClient().rpc("create_group", {
      p_state: state,
      p_area: area || null,
      p_type: type,
      p_total_rent: rentNum,
      p_people_needed: people,
      p_about: about.trim(),
      p_link: link.trim() || null,
      p_share_number: shareNumber,
    });
    setLoading(false);
    if (error) return setError(friendlyError(error.message));
    router.push(`/groups/${data}`);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="mt-6 flex flex-col gap-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-card sm:p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="g-state" className={label}>
            City or town
          </label>
          <select
            id="g-state"
            value={state}
            onChange={(e) => {
              setState(e.target.value);
              setArea("");
            }}
            className={field}
          >
            <option value="">Choose...</option>
            {GROUP_LOCATIONS.map((l) => (
              <option key={l.state} value={l.state}>
                {stateLabel(l)}
              </option>
            ))}
          </select>
          <p className={help}>Groups are open in Lagos and Abuja only.</p>
        </div>
        <div>
          <label htmlFor="g-area" className={label}>
            Area <span className="font-normal text-slate-500">(optional)</span>
          </label>
          <select
            id="g-area"
            value={loc?.areas.includes(area) ? area : ""}
            onChange={(e) => setArea(e.target.value)}
            disabled={!loc}
            className={field}
          >
            <option value="">{loc ? `Anywhere in ${stateLabel(loc)}` : "Choose a city or town first"}</option>
            {loc?.areas.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <span className={label}>Apartment type you want</span>
        <div className="flex flex-wrap gap-2">
          {Object.entries(GROUP_TYPE_LABELS).map(([v, l]) => (
            <button
              key={v}
              type="button"
              onClick={() => setType(v)}
              aria-pressed={type === v}
              className={`rounded-full border px-3.5 py-2 text-sm font-semibold transition ${
                type === v
                  ? "border-brand-600 bg-brand-50 text-brand-800"
                  : "border-slate-300 text-slate-700 hover:border-brand-300"
              }`}
            >
              {type === v ? "✓ " : ""}
              {l}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="g-rent" className={label}>
            Total yearly rent (₦)
          </label>
          <input
            id="g-rent"
            inputMode="numeric"
            value={rent}
            onChange={(e) => setRent(e.target.value.replace(/\D/g, "").slice(0, 10))}
            placeholder="For example 900000"
            className={field}
          />
          <p className={help}>The whole rent for the apartment, for one year.</p>
        </div>
        <div>
          <label htmlFor="g-people" className={label}>
            How many people, including you?
          </label>
          <select
            id="g-people"
            value={people}
            onChange={(e) => setPeople(Number(e.target.value))}
            className={field}
          >
            {[2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n} people
              </option>
            ))}
          </select>
          <p className={help}>You can change this later.</p>
        </div>
      </div>

      {share > 0 && (
        <p className="rounded-xl bg-brand-50 px-4 py-3 text-sm font-semibold text-brand-800">
          {naira(rentNum)} a year shared by {people} people is about {naira(share)} each.
        </p>
      )}

      <div>
        <label htmlFor="g-about" className={label}>
          About your group
        </label>
        <textarea
          id="g-about"
          value={about}
          onChange={(e) => setAbout(e.target.value)}
          maxLength={500}
          rows={4}
          placeholder="Who are you looking for? What kind of place do you want? Keep it short and friendly."
          className={field}
        />
        <p className={help}>
          {about.length}/500. Do not write phone numbers or any numbers here. Write them in words if you must.
        </p>
      </div>

      <div className="rounded-2xl border border-green-200 bg-green-50 p-4">
        <label className="flex items-start gap-3 text-sm text-green-900">
          <input
            type="checkbox"
            checked={shareNumber}
            onChange={(e) => setShareNumber(e.target.checked)}
            className="mt-1 h-4 w-4 shrink-0"
          />
          <span>
            <b>Let the people I accept see my WhatsApp number</b> and message me. I will always see theirs, so I
            can add them to the group chat. They see my number only after I accept them, and they never see each
            other&apos;s numbers.
          </span>
        </label>
      </div>

      <div>
        <label htmlFor="g-link" className={label}>
          WhatsApp group link <span className="font-normal text-slate-500">(optional, add it later if you like)</span>
        </label>
        <input
          id="g-link"
          value={link}
          onChange={(e) => onLinkChange(e.target.value)}
          placeholder="https://chat.whatsapp.com/..."
          className={field}
          autoComplete="off"
        />
        <p className={help}>
          Already made a WhatsApp group for this? Paste its invite link. Only you and the people you accept can see
          it. If not, no problem: start your group now and add the link when your first person joins.
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={loading}
        className="rounded-xl bg-brand-600 px-6 py-3 font-semibold text-white shadow-sm transition hover:bg-brand-700 disabled:opacity-60"
      >
        {loading ? "Starting your group..." : "Start my group"}
      </button>
    </form>
  );
}