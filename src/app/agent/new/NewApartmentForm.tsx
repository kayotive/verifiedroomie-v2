"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { compressImage, videoSeconds, isHeic, HEIC_MESSAGE } from "@/lib/compressImage";
import { hashImage } from "@/lib/imageHash";
import { GROUP_LOCATIONS, GROUP_TYPE_LABELS } from "@/lib/groups";
import { OTHER_AREA, stateLabel } from "@/lib/locations";
import { slotsFor } from "@/lib/vacant";

const field =
  "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:bg-slate-50 disabled:text-slate-400";
const label = "mb-1.5 block text-sm font-semibold text-slate-800";
const MAX_PHOTO = 10 * 1024 * 1024;
const MAX_VIDEO = 30 * 1024 * 1024;
const MAX_VIDEO_SECONDS = 60;

export default function NewApartmentForm() {
  const router = useRouter();
  const [type, setType] = useState("");
  const [state, setState] = useState("");
  const [areaChoice, setAreaChoice] = useState("");
  const [otherArea, setOtherArea] = useState("");
  const [rent, setRent] = useState("");
  const [from, setFrom] = useState("");
  const [phone, setPhone] = useState("");
  const [desc, setDesc] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [files, setFiles] = useState<Record<string, File>>({});
  const [video, setVideo] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loc = GROUP_LOCATIONS.find((l) => l.state === state);
  const slots = slotsFor(type);

  function changeType(next: string) {
    setType(next);
    // Forget photos for boxes that no longer exist for this type
    const keep = new Set(slotsFor(next).map((s) => s.key));
    setFiles((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => keep.has(k))));
  }

  function pick(key: string) {
    return (e: React.ChangeEvent<HTMLInputElement>) => {
      const f = e.target.files?.[0];
      if (!f) return;
      if (isHeic(f)) {
        setError(HEIC_MESSAGE);
        e.target.value = "";
        return;
      }
      if (f.size > MAX_PHOTO) {
        setError("That photo is too large. Photos must be under 10 MB.");
        e.target.value = "";
        return;
      }
      setError("");
      setFiles((prev) => ({ ...prev, [key]: f }));
    };
  }

  async function pickVideo(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const f = input.files?.[0];
    if (!f) return;
    if (f.size > MAX_VIDEO) {
      setError("That video is too large. Please keep it under 30 MB (try recording at 720p).");
      input.value = "";
      return;
    }
    const secs = await videoSeconds(f);
    if (secs > MAX_VIDEO_SECONDS) {
      setError("That video is too long. Please keep it under 1 minute (20 to 45 seconds is ideal).");
      input.value = "";
      return;
    }
    setError("");
    setVideo(f);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!type) return setError("Please choose the apartment type.");
    if (!loc) return setError("Please choose the city or town.");
    const area = areaChoice === OTHER_AREA ? otherArea.trim() : areaChoice;
    if (!area) return setError("Please choose the area.");
    if (areaChoice === OTHER_AREA && !/^[\p{L}\p{M}][\p{L}\p{M} .'-]{1,39}$/u.test(area)) {
      return setError("The area name can only contain letters, spaces and hyphens.");
    }
    const rentNum = Number(rent);
    if (!(rentNum >= 10000)) return setError("Please enter the yearly rent in naira.");
    if (desc.trim().length < 10) return setError("Please write at least 10 characters about the apartment.");
    if (!phone.trim()) return setError("Please enter your WhatsApp number.");
    if (!agreed) return setError("Please tick the box to confirm you understand how your WhatsApp number is used.");
    const missing = slots.filter((s) => s.required && !files[s.key]);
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
      p_area: area,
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
    const fingerprints: { path: string; photo_hash: string | null; visual_hash: string | null }[] = [];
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
        const h = await hashImage(file);
        fingerprints.push({ path, photo_hash: h.exact, visual_hash: h.visual });
      }
      if (video) {
        const ext = video.name.split(".").pop()?.toLowerCase() || "mp4";
        const path = `${user.id}/${id}/video-${Date.now()}.${ext}`;
        const { error: upError } = await supabase.storage
          .from("listing-media")
          .upload(path, video, { contentType: video.type });
        if (upError) throw upError;
        uploaded.push(path);
        const { error: mediaError } = await supabase.rpc("add_vacant_media", {
          p_id: id,
          p_kind: "video",
          p_category: "video",
          p_path: path,
        });
        if (mediaError) throw mediaError;
      }
      // Fingerprints help our team spot copied photos. If this step fails, the apartment is still saved.
      try {
        await supabase.rpc("set_vacant_photo_hashes", { p_id: id, p_items: fingerprints });
      } catch {
        // ignored
      }
      const { error: submitError } = await supabase.rpc("submit_vacant", { p_id: id });
      if (submitError) throw submitError;
      router.push("/agent?posted=pending");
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

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="rounded-2xl border border-brand-200 bg-brand-50 p-4 text-sm text-slate-800">
        <p className="font-bold text-slate-900">How people reach you</p>
        <p className="mt-1">
          Every post needs a way to contact you. The WhatsApp number you enter below is shown to the leader of a group
          once they contact you (it costs them 1 Connect Point). The contact goes through automatically: you do not
          need to accept it. When they message or call you, you decide whether to take them as clients.
        </p>
      </div>

      <div>
        <label className={label}>Apartment type</label>
        <select value={type} onChange={(e) => changeType(e.target.value)} className={field}>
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
        <select
          value={state}
          onChange={(e) => {
            setState(e.target.value);
            setAreaChoice("");
            setOtherArea("");
          }}
          className={field}
        >
          <option value="">Select the city or town...</option>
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
        <select
          value={areaChoice}
          disabled={!loc}
          onChange={(e) => setAreaChoice(e.target.value)}
          className={field}
        >
          <option value="">{loc ? "Select the area..." : "Choose a city or town first"}</option>
          {loc?.areas.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
          {loc && <option value={OTHER_AREA}>Other (not on the list)</option>}
        </select>
        {areaChoice === OTHER_AREA && (
          <input
            value={otherArea}
            onChange={(e) => setOtherArea(e.target.value)}
            maxLength={40}
            placeholder="Type the name of the area"
            className={`${field} mt-2`}
          />
        )}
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
          Shown only to the leader of a group that contacts you. Never shown in the description or photos.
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
      {!type ? (
        <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
          Choose the apartment type above and the photo boxes will appear.
        </p>
      ) : (
        <>
          <p className="text-sm text-slate-600">
            Boxes with a red star must be filled. One bedroom photo can stand for the other bedrooms if they look
            the same.
          </p>
          {slots.map((s) => (
            <div key={s.key}>
              <label className={label}>
                {s.label} {s.required && <span className="text-red-600">*</span>}
              </label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={pick(s.key)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-semibold file:text-brand-700"
              />
              {files[s.key] && <p className="mt-1 text-xs text-brand-700">Selected: {files[s.key].name}</p>}
            </div>
          ))}
        </>
      )}

      <div>
        <label className={label}>Walkthrough video (optional)</label>
        <input
          type="file"
          accept="video/mp4,video/quicktime,video/webm"
          onChange={pickVideo}
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-semibold file:text-brand-700"
        />
        <p className="mt-1 text-xs text-slate-500">
          20 to 45 seconds, under 30 MB. A short video builds trust, but you can post without one. The photos above are
          still required.
        </p>
        {video && <p className="mt-1 text-xs text-brand-700">Selected: {video.name}</p>}
      </div>

      <label className="flex items-start gap-3 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
          className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 accent-brand-600"
        />
        <span>
          I understand that my WhatsApp number will be shown to the leader of any group that contacts me about this
          apartment, and that I decide whether to take them as clients.
        </span>
      </label>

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
