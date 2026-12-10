"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { compressImage, videoSeconds, isHeic, HEIC_MESSAGE } from "@/lib/compressImage";
import { hashImage } from "@/lib/imageHash";
import { prettyPhone, slotsFor } from "@/lib/vacant";

const field =
  "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100";
const label = "mb-1.5 block text-sm font-semibold text-slate-800";
const MAX_PHOTO = 10 * 1024 * 1024;
const MAX_VIDEO = 30 * 1024 * 1024;
const MAX_VIDEO_SECONDS = 60;

export type EditApartment = {
  id: string;
  apartment_type: string;
  state: string;
  area: string;
  yearly_rent: number;
  description: string;
  available_from: string | null;
  whatsapp: string;
  status: string;
  admin_note: string | null;
  media: { id: string; kind: string; category: string | null; path: string; url?: string }[];
};

export default function EditApartmentForm({ apt, userId }: { apt: EditApartment; userId: string }) {
  const router = useRouter();
  const [rent, setRent] = useState(String(apt.yearly_rent));
  const [from, setFrom] = useState(apt.available_from ?? "");
  const [phone, setPhone] = useState(prettyPhone(apt.whatsapp));
  const [desc, setDesc] = useState(apt.description);
  const [files, setFiles] = useState<Record<string, File>>({});
  const [removed, setRemoved] = useState<Record<string, boolean>>({});
  const [newVideo, setNewVideo] = useState<File | null>(null);
  const [removeVideo, setRemoveVideo] = useState(false);
  const oldVideo = apt.media.find((m) => m.kind === "video");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const slots = slotsFor(apt.apartment_type);
  const existing = (key: string) => apt.media.find((m) => m.kind === "photo" && m.category === key);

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
      setRemoved((prev) => ({ ...prev, [key]: false }));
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
    setNewVideo(f);
    setRemoveVideo(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const rentNum = Number(rent);
    if (!(rentNum >= 10000)) return setError("Please enter the yearly rent in naira.");
    if (desc.trim().length < 10) return setError("Please write at least 10 characters about the apartment.");
    if (!phone.trim()) return setError("Please enter your WhatsApp number.");
    const missing = slots.filter((s) => s.required && !files[s.key] && (!existing(s.key) || removed[s.key]));
    if (missing.length) return setError(`Please add photos for: ${missing.map((m) => m.label).join(", ")}.`);

    setLoading(true);
    const supabase = createClient();
    const uploaded: string[] = [];
    try {
      const add: { category: string; path: string; kind?: string }[] = [];
      const fingerprints: { path: string; photo_hash: string | null; visual_hash: string | null }[] = [];
      for (const [key, file] of Object.entries(files) as [string, File][]) {
        const small = await compressImage(file);
        const ext = small.name.split(".").pop()?.toLowerCase() || "jpg";
        const path = `${userId}/${apt.id}/${key}-${Date.now()}.${ext}`;
        const { error: upError } = await supabase.storage
          .from("listing-media")
          .upload(path, small, { contentType: small.type });
        if (upError) throw upError;
        uploaded.push(path);
        add.push({ category: key, path });
        const h = await hashImage(file);
        fingerprints.push({ path, photo_hash: h.exact, visual_hash: h.visual });
      }
      if (newVideo) {
        const ext = newVideo.name.split(".").pop()?.toLowerCase() || "mp4";
        const path = `${userId}/${apt.id}/video-${Date.now()}.${ext}`;
        const { error: upError } = await supabase.storage
          .from("listing-media")
          .upload(path, newVideo, { contentType: newVideo.type });
        if (upError) throw upError;
        uploaded.push(path);
        add.push({ category: "video", path, kind: "video" });
      }
      const remove = Object.entries(removed)
        .filter(([key, gone]) => gone && !files[key])
        .map(([key]) => existing(key)?.id)
        .filter((x): x is string => !!x);
      if (removeVideo && oldVideo && !newVideo) remove.push(oldVideo.id);

      const { data, error: rpcError } = await supabase.rpc("update_vacant", {
        p_id: apt.id,
        p_rent: rentNum,
        p_description: desc.trim(),
        p_available_from: from || null,
        p_whatsapp: phone,
        p_remove: remove,
        p_add: add,
      });
      if (rpcError) throw rpcError;
      // Old files that were replaced or removed: delete them through the Storage API (best effort)
      try {
        const oldPaths = apt.media
          .filter(
            (m) =>
              remove.includes(m.id) ||
              (m.kind === "photo" && m.category && files[m.category]) ||
              (m.kind === "video" && newVideo)
          )
          .map((m) => m.path);
        if (oldPaths.length) await supabase.storage.from("listing-media").remove(oldPaths);
      } catch {
        // ignored: the apartment is saved either way
      }
      if (fingerprints.length) {
        try {
          await supabase.rpc("set_vacant_photo_hashes", { p_id: apt.id, p_items: fingerprints });
        } catch {
          // ignored: the apartment is saved either way
        }
      }
      router.push(data === "unchanged" ? "/agent" : "/agent?edited=pending");
      router.refresh();
    } catch (err) {
      if (uploaded.length) await supabase.storage.from("listing-media").remove(uploaded);
      setLoading(false);
      setError(
        typeof err === "object" && err !== null && "message" in err
          ? String((err as { message: unknown }).message)
          : "Could not save. Please try again."
      );
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div>
        <label className={label}>Rent (₦ per year)</label>
        <input type="number" min={10000} value={rent} onChange={(e) => setRent(e.target.value)} className={field} />
      </div>
      <div>
        <label className={label}>Available from (optional)</label>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={field} />
      </div>
      <div>
        <label className={label}>Your WhatsApp number</label>
        <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={field} />
        <p className="mt-1 text-xs text-slate-500">
          Shown only to the leader of a group that contacts you, and you decide whether to take them as clients.
        </p>
      </div>
      <div>
        <label className={label}>About the apartment</label>
        <textarea
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          rows={5}
          maxLength={1000}
          className={field}
        />
        <p className="mt-1 text-xs text-slate-500">No phone numbers, links or emails here.</p>
      </div>

      <h2 className="mt-2 text-lg font-bold text-slate-900">Photos</h2>
      <p className="text-sm text-slate-600">
        Choose a new photo to replace one. Boxes with a red star must always have a photo.
      </p>
      {slots.map((s) => {
        const cur = existing(s.key);
        const shown = cur && !removed[s.key] ? cur : null;
        return (
          <div key={s.key}>
            <label className={label}>
              {s.label} {s.required && <span className="text-red-600">*</span>}
            </label>
            {shown?.url && !files[s.key] && (
              <div className="mb-2 flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={shown.url} alt={s.label} className="h-20 w-28 rounded-lg object-cover" />
                {!s.required && (
                  <button
                    type="button"
                    onClick={() => setRemoved((p) => ({ ...p, [s.key]: true }))}
                    className="text-sm font-semibold text-red-700 hover:underline"
                  >
                    Remove
                  </button>
                )}
              </div>
            )}
            {cur && removed[s.key] && !files[s.key] && (
              <p className="mb-2 text-sm text-slate-600">
                This photo will be removed.{" "}
                <button
                  type="button"
                  onClick={() => setRemoved((p) => ({ ...p, [s.key]: false }))}
                  className="font-semibold text-brand-700 hover:underline"
                >
                  Keep it
                </button>
              </p>
            )}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={pick(s.key)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-semibold file:text-brand-700"
            />
            {files[s.key] && <p className="mt-1 text-xs text-brand-700">New photo: {files[s.key].name}</p>}
          </div>
        );
      })}

      <div>
        <label className={label}>Walkthrough video (optional)</label>
        {oldVideo?.url && !removeVideo && !newVideo && (
          <div className="mb-2">
            <video controls preload="metadata" src={oldVideo.url} className="w-full rounded-xl" />
            <button
              type="button"
              onClick={() => setRemoveVideo(true)}
              className="mt-1 text-sm font-semibold text-red-700 hover:underline"
            >
              Remove this video
            </button>
          </div>
        )}
        {removeVideo && (
          <p className="mb-2 text-sm text-slate-600">
            The video will be removed.{" "}
            <button type="button" onClick={() => setRemoveVideo(false)} className="font-semibold text-brand-700">
              Undo
            </button>
          </p>
        )}
        <input
          type="file"
          accept="video/mp4,video/quicktime,video/webm"
          onChange={pickVideo}
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-semibold file:text-brand-700"
        />
        <p className="mt-1 text-xs text-slate-500">20 to 45 seconds, under 30 MB. Choosing a new video replaces the old one.</p>
        {newVideo && <p className="mt-1 text-xs text-brand-700">New video: {newVideo.name}</p>}
      </div>

      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <button
        type="submit"
        disabled={loading}
        className="rounded-xl bg-brand-600 px-6 py-3 font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-60"
      >
        {loading ? "Saving..." : "Save and send for checking"}
      </button>
    </form>
  );
}
