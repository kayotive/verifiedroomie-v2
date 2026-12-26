"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import UploadPicker from "@/components/UploadPicker";
import { createClient } from "@/lib/supabase/client";
import { compressApartmentPhoto, convertHeic, isHeic, HEIC_MESSAGE, HEIC_WORKING } from "@/lib/compressImage";
import { ownerFirstName } from "@/lib/watermark";

const MAX_PHOTO = 10 * 1024 * 1024; // 10 MB

/** For owners who already have a listing: add one photo of yourself inside the apartment (seen only by admins). */
export default function OwnerSelfiePhoto({
  listingId,
  ownerId,
  hasPhoto,
}: {
  listingId: string;
  ownerId: string;
  hasPhoto: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  if (hasPhoto) {
    return (
      <p className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-900">
        ✅ You added a photo of yourself in your apartment. Only our admin team sees it.
      </p>
    );
  }

  async function onPick(picked: File, source: "camera" | "file") {
    setError("");
    let f = picked;
    if (isHeic(f)) {
      setBusy(HEIC_WORKING);
      try {
        f = await convertHeic(f);
      } catch {
        setBusy("");
        setError(HEIC_MESSAGE);
        return;
      }
    }
    if (!f.type.startsWith("image/")) {
      setBusy("");
      setError("Please choose an image file.");
      return;
    }
    if (f.size > MAX_PHOTO) {
      setBusy("");
      setError("That photo is too big. Please choose one under 10 MB.");
      return;
    }

    setBusy("Saving your photo...");
    try {
      const supabase = createClient();
      const small = await compressApartmentPhoto(f, await ownerFirstName(supabase, ownerId));
      const ext = small.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `${ownerId}/${listingId}/owner_in_room-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("listing-media")
        .upload(path, small, { contentType: small.type });
      if (upErr) throw upErr;
      const { error: rowErr } = await supabase.from("listing_media").insert({
        listing_id: listingId,
        kind: "photo",
        category: "owner_in_room",
        path,
        taken_in_app: source === "camera",
      });
      if (rowErr) throw rowErr;
      router.refresh();
    } catch (e) {
      setError(
        typeof e === "object" && e !== null && "message" in e
          ? String((e as { message: unknown }).message)
          : "Could not save the photo. Please try again."
      );
    }
    setBusy("");
  }

  return (
    <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
      <h2 className="text-lg font-semibold text-emerald-900">📸 Add a photo of you in your apartment</h2>
      <p className="mt-1 text-sm text-emerald-900">
        Optional, but it builds trust. Take one picture with <b>you inside</b> your living room or bedroom: tap{" "}
        <b>Take a photo</b>, then <b>Flip camera</b> for a selfie, or ask someone to snap you. It helps our team confirm
        the apartment is really yours. It is <b>never shown to other members</b>, only to our admin team.
      </p>
      <div className="mt-3">
        <UploadPicker
          accept="image/jpeg,image/png,image/webp"
          onFile={onPick}
          tone="emerald"
          facing="user"
          cameraTip="Take the picture inside your apartment with your face and part of the room showing."
        />
      </div>
      {busy && <p className="mt-2 text-sm font-medium text-emerald-800">{busy}</p>}
      {error && <p role="alert" className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
