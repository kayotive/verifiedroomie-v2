"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { compressImage } from "@/lib/compressImage";
import { GROUP_LOCATIONS, GROUP_TYPE_LABELS } from "@/lib/groups";
import { stateLabel } from "@/lib/locations";

const field =
  "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100";
const label = "mb-1.5 block text-sm font-semibold text-slate-800";

const REQUIRED = [
  { key: "living_room", label: "Living room" },
  { key: "bedroom", label: "Bedroom" },
  { key: "kitchen", label: "Kitchen" },
];
const OPTIONAL = [
  { key: "bathroom", label: "Bathroom" },
  { key: "compound", label: "Compound or outside" },
];
const MAX_PHOTO = 10 * 1024 * 1024;

export default function NewApartmentForm() {
  const router = useRouter();
  const [type, setType] = useState("");
  const [state, setState] = useState("");
  const [area, setArea] = useState("");
  const [rent, setRent] = useState("");
  const [from, setFrom] = useState("");
  const [phone, setPhone] = useState("");
  const [desc, setDesc] = useState("");
  const [files, setFiles] = useState<Record<string, File>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function pick(key: string) {
    return (e: React.ChangeEvent<HTMLInputElement>) => {
      const f = e.target.files?.[0];
      if (!f) return;
      if (f.size > MAX_PHOTO) {
        setError("That photo is too large. Photos must be under 10 MB.");
        e.target.value = "";
        return;
      }
      setError("");
      setFiles((prev) => ({ ...prev, [key]: f }));
    };
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!type) return setError("Please choose the apartment type.");
    if (!state) return setError("Please choose the city or town.");
    if (area.trim().length < 2) return setError("Please enter the area, for example Yaba.");
    const rentNum = Number(rent);
    if (!(rentNum >= 10000)) return setError("Please enter the yearly rent in naira.");
    if (desc.trim().length < 10) return setError("Please write at least 10 characters about the apartment.");
    if (!phone.trim()) return setError("Please enter your WhatsApp number.");
    const missing = REQUIRED.filter((p) => !files[p.key]);
    if (missing.length) return setError(`Please add photos for: ${missing.map((m) => m.label).join(", ")}.`);

    setLoading(true);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      router.push("/login");
      return;
    }

    const { data: id, error: createError } = await supabase.rpc("create_vacant", {
      p_type: type,
      p_state: state,
      p_area: area.trim(),
      p_rent: rentNum,
      p_description: desc.trim(),
      p_available_from: from || null,
      p_whatsapp: phone,
    });
    if (createError || !id) {
      setLoading(false);
      setError(createError?.message ?? "Could not save the apartment.");
      return;
    }

    const uploaded: string[] = [];
    try {
      for (const [key, file] of Object.entries(files) as [string, File][]) {
        const small = await compressImage(file);
        const ext = small.name.split(".").pop()?.toLowerCase() || "jpg";
        const path = `${user.id}/${id}/${key}-${Date.now()}.${ext}`;
        const { error: upError } = await supabase.storage
          .from("listing-media")
          .upload(path, small, { contentType: small.type });
        if (upError) throw upError;
        uploaded.push(path);
        const { error: mediaError } = await supabase.rpc("add_vacant_media", {
          p_id: id,
          p_kind: "photo",
          p_category: key,
          p_path: path,
        });
        if (mediaError) throw mediaError;
      }
      const { data: result, error: submitError } = await supabase.rpc("submit_vacant", { p_id: id });
      if (submitError) throw submitError;
      router.push(`/agent?posted=${result === "published" ? "published" : "pending"}`);
      router.refresh();
    } catch (err) {
      await supabase.rpc("delete_vacant", { p_id: id });
      if (uploaded.length) await supabase.storage.from("listing-media").remove(uploaded);
      setLoading(false);
      setError(
        typeof err === "object" && err !== null && "message" in err
          ? String((err as { message: unknown }).message)
          : "Upload failed. Please try again."
      );
    }
  }

  const photoInput = (p: { key: string; label: string }, required: boolean) => (
    <div key={p.key}>
      <label className={label}>
        {p.label} {required && <span className="text-red-600">*</span>}
      </label>
      <input
        type="file"
        accept="image/*"
        onChange={pick(p.key)}
        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-semibold file:text-brand-700"
      />
      {files[p.key] && <p className="mt-1 text-xs text-brand-700">Selected: {files[p.key].name}</p>}
    </div>
  );

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div>
        <label className={label}>Apartment type</label>
        <select value={type} onChange={(e) => setType(e.target.value)} className={field}>
          <option value="">Select...</option>
          {Object.entries(GROUP_TYPE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className={label}>City or town</label>
        <select value={state} onChange={(e) => setState(e.target.value)} className={field}>
          <option value="">Select...</option>
          {GROUP_LOCATIONS.map((l) => (
            <option key={l.state} value={l.state}>
              {stateLabel(l)}
            </option>
          ))}
        </select>
        <p className="mt-1 text-xs text-slate-500">Groups are open in Lagos and Abuja only.</p>
      </div>
      <div>
        <label className={label}>Area</label>
        <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Yaba" maxLength={60} className={field} />
      </div>
      <div>
        <label className={label}>Rent (₦ per year)</label>
        <input type="number" min={10000} value={rent} onChange={(e) => setRent(e.target.value)} placeholder="900000" className={field} />
      </div>
      <div>
        <label className={label}>Available from (optional)</label>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={field} />
      </div>
      <div>
        <label className={label}>Your WhatsApp number</label>
        <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0803 123 4567" className={field} />
        <p className="mt-1 text-xs text-slate-500">
          Shown only to a group that pays to contact you. Never shown in the description or photos.
        </p>
      </div>
      <div>
        <label className={label}>About the apartment</label>
        <textarea
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          rows={5}
          maxLength={1000}
          placeholder="Tiled, with water and light, close to the main road..."
          className={field}
        />
      </div>

      <h2 className="mt-2 text-lg font-bold text-slate-900">Photos</h2>
      {REQUIRED.map((p) => photoInput(p, true))}
      {OPTIONAL.map((p) => photoInput(p, false))}

      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <button
        type="submit"
        disabled={loading}
        className="rounded-xl bg-brand-600 px-6 py-3 font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-60"
      >
        {loading ? "Posting..." : "Post apartment"}
      </button>
    </form>
  );
}
