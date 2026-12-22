"use client";

import { OWNER_RENT_MAX, RENT_MIN, maxMoveInLocal, moveInDateProblem, rentProblem, todayLocal } from "@/lib/sanity";
import UploadPicker from "@/components/UploadPicker";
import { useEffect, useState } from "react";
import Link from "next/link";
import { hashImage } from "@/lib/imageHash";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { compressImage, convertHeic, isHeic, HEIC_MESSAGE, HEIC_WORKING } from "@/lib/compressImage";
import { checkListingField, checkListingCombined, numbersToWords } from "@/lib/bioCheck";
import { LOCATIONS, OTHER_AREA, areaText, stateLabel } from "@/lib/locations";

const inputClass =
  "w-full rounded-xl border border-gray-300 px-4 py-3 text-gray-900 focus:border-emerald-600 focus:outline-none";
const labelClass = "mb-1 block text-sm font-medium text-gray-700";

const REQUIRED_PHOTOS = [
  { key: "living_room", label: "Living Room" },
  { key: "bedroom", label: "Bedroom" },
  { key: "kitchen", label: "Kitchen" },
  { key: "bathroom", label: "Bathroom" },
];
const OPTIONAL_PHOTOS = [
  { key: "balcony", label: "Balcony" },
  { key: "compound", label: "Compound" },
  { key: "parking", label: "Parking" },
];

// A photo with the owner inside the apartment. Only our admin team sees it; it is a sign the
// apartment really belongs to the person who lists it.
const OWNER_PHOTO_KEY = "owner_in_room";

const MAX_PHOTO = 10 * 1024 * 1024; // 10 MB

function FileField({
  label,
  accept,
  required,
  file,
  onPick,
  facing,
  tip,
}: {
  label: string;
  accept: string;
  required?: boolean;
  facing?: "environment" | "user";
  tip?: string;
  file?: File;
  onPick: (f: File, source: "camera" | "file") => void | Promise<void>;
}) {
  return (
    <div>
      <label className={labelClass}>
        {label} {required && <span className="text-red-600">*</span>}
      </label>
      <UploadPicker accept={accept} onFile={onPick} tone="emerald" facing={facing} cameraTip={tip ?? "Stand back so the whole room fits in the picture."} />
      {file && <p className="mt-1 text-xs text-emerald-700">Selected: {file.name}</p>}
    </div>
  );
}

export default function NewListingPage() {
  const router = useRouter();
  const supabase = createClient();
  const [form, setForm] = useState({
    apartmentType: "",
    roomAvailable: "yes",
    contributionAmount: "",
    moveInDate: "",
    stateKey: "",
    areaChoice: "",
    otherArea: "",
    description: "",
    houseRules: "",
  });
  const [files, setFiles] = useState<Record<string, File>>({});
  // Which photos were taken with the in-app camera (a cue for the admin who verifies the apartment)
  const [live, setLive] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Owners can only have one listing. If they already have one, send them back.
  useEffect(() => {
    async function check() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { count } = await supabase
        .from("listings")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", user.id);
      if ((count ?? 0) > 0) router.replace("/dashboard");
    }
    check();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loc = LOCATIONS.find((l) => l.state === form.stateKey);

  function update(
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  function pickFile(key: string) {
    return async (picked: File, source: "camera" | "file") => {
      let f = picked;
      if (isHeic(f)) {
        setError(HEIC_WORKING);
        try {
          f = await convertHeic(f);
        } catch {
          setError(HEIC_MESSAGE);
          return;
        }
      }
      if (f.size > MAX_PHOTO) {
        setError("That photo is too large. Photos must be under 10 MB.");
        return;
      }
      setError("");
      setFiles((prev) => ({ ...prev, [key]: f }));
      setLive((prev) => ({ ...prev, [key]: source === "camera" }));
    };
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!loc) {
      setError("Please choose the city or town.");
      return;
    }
    const chosenArea = form.areaChoice === OTHER_AREA ? form.otherArea.trim() : form.areaChoice;
    if (!chosenArea) {
      setError("Please choose the area.");
      return;
    }
    if (
      form.areaChoice === OTHER_AREA &&
      !/^[\p{L}\p{M}][\p{L}\p{M} .'-]{1,39}$/u.test(chosenArea)
    ) {
      setError("The area name can only contain letters, spaces and hyphens.");
      return;
    }

    // Small numbers typed as digits ("2 bedroom") are turned into words, so honest descriptions are not blocked
    const description = numbersToWords(form.description);
    const houseRules = numbersToWords(form.houseRules);

    const textChecks: [string, string][] = [
      ["Area name", chosenArea],
      ["Short description", description],
      ["House rules", houseRules],
    ];
    for (const [fieldName, value] of textChecks) {
      const result = checkListingField(fieldName, value);
      if (!result.ok) {
        setError(`${fieldName}: ${result.message}`);
        return;
      }
    }

    const combined = checkListingCombined(textChecks.map(([, value]) => value));
    if (!combined.ok) {
      setError(combined.message);
      return;
    }

    const rentIssue = rentProblem(Number(form.contributionAmount), OWNER_RENT_MAX);
    if (rentIssue) {
      setError(rentIssue);
      return;
    }
    const dateIssue = moveInDateProblem(form.moveInDate);
    if (dateIssue) {
      setError(dateIssue);
      return;
    }

    const missing = REQUIRED_PHOTOS.filter((p) => !files[p.key]);
    if (missing.length > 0) {
      setError(`Please add photos for: ${missing.map((m) => m.label).join(", ")}.`);
      return;
    }

    setLoading(true);

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      router.push("/login");
      return;
    }

    const { data: listing, error: insertError } = await supabase
      .from("listings")
      .insert({
        owner_id: user.id,
        apartment_type: form.apartmentType,
        room_available: form.roomAvailable === "yes",
        contribution_amount: Number(form.contributionAmount),
        move_in_date: form.moveInDate,
        description,
        house_rules: houseRules,
        // The capital is kept in this field so searching for the city finds the listing
        place_name: loc.capital,
        area: areaText(loc, chosenArea),
        state: loc.state,
        latitude: null,
        longitude: null,
        status: "draft",
      })
      .select("id")
      .single();

    if (insertError || !listing) {
      setLoading(false);
      setError(insertError?.message ?? "Could not create the listing.");
      return;
    }

    try {
      for (const [key, file] of Object.entries(files)) {
        // Photos are shrunk before upload; the duplicate check below uses the original
        const toUpload = await compressImage(file);
        const ext = toUpload.name.split(".").pop()?.toLowerCase() || "jpg";
        const path = `${user.id}/${listing.id}/${key}-${Date.now()}.${ext}`;

        const { error: uploadError } = await supabase.storage
          .from("listing-media")
          .upload(path, toUpload, { contentType: toUpload.type });
        if (uploadError) throw uploadError;

        const hashes = await hashImage(file);
        const { error: mediaError } = await supabase
          .from("listing_media")
          .insert({
            listing_id: listing.id,
            kind: "photo",
            category: key,
            path,
            taken_in_app: !!live[key],
            photo_hash: hashes?.exact ?? null,
            visual_hash: hashes?.visual ?? null,
          });
        if (mediaError) throw mediaError;
      }

      const { error: publishError } = await supabase
        .from("listings")
        .update({ status: "published" })
        .eq("id", listing.id);
      if (publishError) throw publishError;
    } catch (err) {
      await supabase.from("listings").delete().eq("id", listing.id);
      setLoading(false);
      setError(
        typeof err === "object" && err !== null && "message" in err
          ? String((err as { message: unknown }).message)
          : "Upload failed. Please try again."
      );
      return;
    }

    router.push("/dashboard");
    router.refresh();
  }

  return (
    <main className="mx-auto max-w-md px-6 py-10">
      <Link href="/dashboard" className="text-sm font-semibold text-emerald-700">
        ← Back
      </Link>
      <h1 className="mt-3 text-3xl font-bold text-gray-900">Create Listing</h1>
      <p className="mb-6 mt-1 text-gray-600">Tell people about your apartment.</p>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div>
          <label className={labelClass}>Apartment Type</label>
          <select name="apartmentType" required value={form.apartmentType} onChange={update} className={inputClass}>
            <option value="">Select...</option>
            <option value="self_contained">Self-contained</option>
            <option value="1_bedroom">1 Bedroom</option>
            <option value="2_bedroom">2 Bedroom</option>
            <option value="3_bedroom">3 Bedroom</option>
            <option value="other">Others</option>
          </select>
        </div>

        <div>
          <label className={labelClass}>Room Available?</label>
          <select name="roomAvailable" value={form.roomAvailable} onChange={update} className={inputClass}>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </div>

        <div>
          <label className={labelClass}>Contribution Amount (₦ per year)</label>
          <input name="contributionAmount" type="number" inputMode="numeric" step={1} min={RENT_MIN} max={OWNER_RENT_MAX} required placeholder="450000" value={form.contributionAmount} onChange={update} className={inputClass} />
        </div>

        <div>
          <label className={labelClass}>Move-in Date</label>
          <input name="moveInDate" type="date" min={todayLocal()} max={maxMoveInLocal()} required value={form.moveInDate} onChange={update} className={inputClass} />
        </div>

        <div>
          <label className={labelClass}>City or town</label>
          <select
            name="stateKey"
            required
            value={form.stateKey}
            onChange={(e) =>
              setForm({ ...form, stateKey: e.target.value, areaChoice: "", otherArea: "" })
            }
            className={inputClass}
          >
            <option value="">Select the city or town...</option>
            {LOCATIONS.map((l) => (
              <option key={l.state} value={l.state}>
                {stateLabel(l)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={labelClass}>Area</label>
          <select
            name="areaChoice"
            required
            disabled={!loc}
            value={form.areaChoice}
            onChange={update}
            className={`${inputClass} disabled:bg-gray-100 disabled:text-gray-500`}
          >
            <option value="">{loc ? "Select the area..." : "Choose a city or town first"}</option>
            {loc?.areas.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
            {loc && <option value={OTHER_AREA}>Other (not on the list)</option>}
          </select>
          {form.areaChoice === OTHER_AREA && (
            <input
              name="otherArea"
              required
              maxLength={40}
              placeholder="Type the name of your area"
              value={form.otherArea}
              onChange={update}
              className={`${inputClass} mt-2`}
            />
          )}
          <p className="mt-1 text-xs text-gray-500">
            People search listings by this area. It can&apos;t be changed after you publish.
          </p>
        </div>

        <div>
  <label className={labelClass}>
    Short Description{" "}
    <span className="font-normal text-gray-500">
      (tell seekers about your apartment, area, landmark, and how many roomies you are looking for)
    </span>
  </label>
  <textarea name="description" required rows={3} placeholder="Looking for a neat, responsible roommate." value={form.description} onChange={update} className={inputClass} />
  <p className="mt-1 text-xs text-gray-500">
    Numbers like &quot;2 bedroom&quot; or &quot;phase 4&quot; are fine. Phone numbers and contact details are not allowed here. They are shared automatically once people connect.
  </p>
</div>

        <div>
          <label className={labelClass}>House Rules</label>
          <textarea name="houseRules" required rows={3} placeholder={"No smoking.\nNo loud parties.\nVisitors allowed only on weekends."} value={form.houseRules} onChange={update} className={inputClass} />
        </div>

        <h2 className="mt-2 text-lg font-semibold text-gray-900">
  Apartment Photos{" "}
  <span className="text-sm font-normal text-gray-500">
    (for a self-contained apartment, you can use the same photo as living room and bedroom)
  </span>
</h2>
        {REQUIRED_PHOTOS.map((p) => (
          <FileField key={p.key} label={p.label} required accept="image/jpeg,image/png,image/webp" file={files[p.key]} onPick={pickFile(p.key)} />
        ))}

        <h2 className="mt-2 text-lg font-semibold text-gray-900">Optional</h2>
        {OPTIONAL_PHOTOS.map((p) => (
          <FileField key={p.key} label={`${p.label} photo`} accept="image/jpeg,image/png,image/webp" file={files[p.key]} onPick={pickFile(p.key)} />
        ))}

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <h2 className="text-lg font-semibold text-emerald-900">
            📸 A photo of you in your apartment{" "}
            <span className="text-sm font-normal text-emerald-800">(optional, but it builds trust)</span>
          </h2>
          <p className="mt-1 text-sm text-emerald-900">
            Add one picture with <b>you inside</b> your living room or bedroom. Tap <b>Take a photo</b>, then{" "}
            <b>Flip camera</b> to snap a selfie in the room (or ask someone to take it). Our team uses it to see that
            the apartment really belongs to you. It is <b>never shown to other members</b>, only to our admin team.
          </p>
          <div className="mt-3">
            <FileField
              label="Me in my apartment"
              accept="image/jpeg,image/png,image/webp"
              file={files[OWNER_PHOTO_KEY]}
              onPick={pickFile(OWNER_PHOTO_KEY)}
              facing="user"
              tip="Take the picture inside your apartment with your face and part of the room showing."
            />
          </div>
        </div>

        {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

        <button
          type="submit"
          disabled={loading}
          className="rounded-xl bg-emerald-600 px-6 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {loading ? "Uploading, please wait..." : "Publish Listing"}
        </button>
      </form>
    </main>
  );
}