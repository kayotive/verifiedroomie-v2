"use client";

import { friendlyError } from "@/lib/friendlyError";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { GROUP_TYPE_LABELS, naira } from "@/lib/groups";

const field =
  "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100";
const label = "mb-1.5 block text-sm font-semibold text-slate-800";

export default function EditGroup({
  groupId,
  type: type0,
  rent: rent0,
  people: people0,
  members,
  about: about0,
  link: link0,
  shareNumber: shareNumber0,
}: {
  groupId: string;
  type: string;
  rent: number;
  people: number;
  members: number;
  about: string;
  link: string;
  shareNumber: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState(type0);
  const [rent, setRent] = useState(String(rent0));
  const [people, setPeople] = useState(people0);
  const [about, setAbout] = useState(about0);
  const [link, setLink] = useState(link0);
  const [shareNumber, setShareNumber] = useState(shareNumber0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const rentNum = Number(rent) || 0;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSaved(false);
    if (/\d/.test(about)) return setError("Numbers are not allowed in the description. Write them in words instead.");
    setLoading(true);
    const { error } = await createClient().rpc("update_group", {
      p_group: groupId,
      p_type: type,
      p_total_rent: rentNum,
      p_people_needed: people,
      p_about: about.trim(),
      p_link: link.trim() || null,
      p_share_number: shareNumber,
    });
    setLoading(false);
    if (error) return setError(friendlyError(error.message));
    setSaved(true);
    router.refresh();
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-4 text-sm font-semibold text-brand-700 hover:text-brand-800"
      >
        ✏️ Change the details of my group
      </button>
    );
  }

  return (
    <form onSubmit={save} className="mt-5 flex flex-col gap-4 border-t border-slate-100 pt-5">
      <div>
        <span className={label}>Apartment type</span>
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
          <label htmlFor="e-rent" className={label}>
            Total yearly rent (₦)
          </label>
          <input
            id="e-rent"
            inputMode="numeric"
            value={rent}
            onChange={(e) => setRent(e.target.value.replace(/\D/g, "").slice(0, 10))}
            className={field}
          />
        </div>
        <div>
          <label htmlFor="e-people" className={label}>
            People, including you
          </label>
          <select
            id="e-people"
            value={people}
            onChange={(e) => setPeople(Number(e.target.value))}
            className={field}
          >
            {[2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n} disabled={n < members}>
                {n} people
              </option>
            ))}
          </select>
        </div>
      </div>
      {rentNum > 0 && (
        <p className="text-sm font-semibold text-brand-800">About {naira(Math.round(rentNum / people))} each.</p>
      )}

      <div>
        <label htmlFor="e-about" className={label}>
          About your group
        </label>
        <textarea
          id="e-about"
          value={about}
          onChange={(e) => setAbout(e.target.value)}
          maxLength={500}
          rows={4}
          className={field}
        />
      </div>

      <div>
        <label htmlFor="e-link" className={label}>
          WhatsApp group invite link {link0 ? "" : <span className="font-normal text-slate-500">(not added yet)</span>}
        </label>
        <input id="e-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://chat.whatsapp.com/..." className={field} autoComplete="off" />
        <p className="mt-1 text-xs text-slate-500">Leave empty to keep it as it is.</p>
      </div>

      <label className="flex items-start gap-3 text-sm text-slate-700">
        <input type="checkbox" checked={shareNumber} onChange={(e) => setShareNumber(e.target.checked)} className="mt-1 h-4 w-4 shrink-0" />
        <span>
          Let people I accept see my WhatsApp number and message me. I always see theirs. They never see each other&apos;s numbers.
        </span>
      </label>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {saved && <p className="rounded-lg bg-green-50 p-3 text-sm font-medium text-green-800">Saved.</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={loading}
          className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
        >
          {loading ? "Saving..." : "Save changes"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Close
        </button>
      </div>
    </form>
  );
}