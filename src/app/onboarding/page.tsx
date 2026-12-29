"use client";

import { friendlyError } from "@/lib/friendlyError";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import LocationSelect from "@/components/LocationSelect";
import PhotoPicker from "@/components/PhotoPicker";
import TypePicker from "@/components/TypePicker";
import { compressImage } from "@/lib/compressImage";
import { ListingFields, useListingDraft } from "@/components/ListingFields";

type Status = "owner" | "seeker" | "agent";

export default function OnboardingPage() {
  const router = useRouter();
  const supabase = createClient();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [status, setStatus] = useState<Status | "">("");
  const [lookingState, setLookingState] = useState("");
  const [lookingArea, setLookingArea] = useState("");
  const [lookingTypes, setLookingTypes] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // People who signed up through the agent link skip the role choice
  const [isAgent, setIsAgent] = useState(false);
  const [ready, setReady] = useState(false);
  // Owners can add their apartment right here. It is optional.
  const draft = useListingDraft();
  // After the profile is saved the page stops being a form and only shows how it went
  const [stage, setStage] = useState<"form" | "uploading" | "ok" | "listingFailed">("form");
  const [failMessage, setFailMessage] = useState("");

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user?.user_metadata?.signup_role === "agent") {
        setIsAgent(true);
        setStatus("agent");
      }
      setReady(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onPhoto(f: File) {
    if (f.size > 5 * 1024 * 1024) {
      setError("Photo must be smaller than 5 MB.");
      return;
    }
    setError("");
    setFile(f);
    setPreview(URL.createObjectURL(f));
  }

  async function handleContinue() {
    if (!file) {
      setError("Please add a profile photo.");
      return;
    }
    if (!status) {
      setError("Please choose one of the options.");
      return;
    }
    if (status === "seeker" && !lookingState) {
      setError("Please choose where you are looking.");
      return;
    }

    // The apartment is optional. If the owner started filling it in, it must be complete.
    const addListing = status === "owner" && draft.started;
    if (addListing) {
      const problem = draft.validate();
      if (problem) {
        setError(`Your apartment: ${problem} Or tap "Skip the apartment for now" to add it later.`);
        return;
      }
    }

    setLoading(true);
    setError("");

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      router.push("/login");
      return;
    }

    const small = await compressImage(file, 800, 0.85);
    const path = `${user.id}/avatar`;
    const { error: uploadError } = await supabase.storage
      .from("avatars")
      .upload(path, small, { upsert: true, contentType: small.type });

    if (uploadError) {
      setLoading(false);
      setError(friendlyError(uploadError.message));
      return;
    }

    const { data } = supabase.storage.from("avatars").getPublicUrl(path);

    const { error: updateError } = await supabase
      .from("profiles")
      .update({
        avatar_url: `${data.publicUrl}?v=${Date.now()}`,
        user_type: status,
        ...(status === "seeker"
          ? {
              looking_state: lookingState,
              looking_area: lookingArea || null,
              looking_types: lookingTypes,
            }
          : {}),
      })
      .eq("id", user.id);

    if (updateError) {
      setLoading(false);
      setError(friendlyError(updateError.message));
      return;
    }

    if (addListing) {
      setStage("uploading");
      const failed = await draft.submit(supabase, user.id);
      setLoading(false);
      if (failed) {
        setFailMessage(failed);
        setStage("listingFailed");
      } else {
        setStage("ok");
      }
      window.scrollTo({ top: 0 });
      return;
    }

    router.push(status === "agent" ? "/agent" : "/dashboard");
    router.refresh();
  }

  const optionClass = (selected: boolean) =>
    `w-full rounded-2xl border-2 p-4 text-left font-semibold transition ${
      selected
        ? "border-emerald-600 bg-emerald-50 text-emerald-800"
        : "border-gray-200 text-gray-800 hover:border-emerald-300"
    }`;

  if (stage !== "form") {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-5 px-6 py-10 text-center">
        {stage === "uploading" && (
          <>
            <h1 className="text-3xl font-bold text-gray-900">Saving your apartment…</h1>
            <p className="text-gray-600">Please keep this page open while your photos upload. It can take a moment.</p>
          </>
        )}
        {stage === "ok" && (
          <>
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-3xl">✅</div>
            <h1 className="text-3xl font-bold text-gray-900">You are all set</h1>
            <p className="text-gray-600">
              Your profile and your apartment were saved. Our team will check your profile photo and your apartment
              shortly. You can verify your ID and add more details from your dashboard.
            </p>
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-left text-sm text-emerald-900">
  <span aria-hidden="true">🔔</span> <b>Please remember:</b> when you get to your dashboard, turn on browser app
  notifications from the bell icon or from your Profile. That way you are alerted on your phone when someone
  sends you a request, and you never miss one.
</p>
          </>
        )}
        {stage === "listingFailed" && (
          <>
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-amber-100 text-3xl">⚠️</div>
            <h1 className="text-3xl font-bold text-gray-900">Profile saved</h1>
            <p className="text-gray-600">Your profile is saved, but your apartment did not upload.</p>
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{failMessage}</p>
            <p className="text-sm text-gray-600">Nothing is lost. You can add the apartment again from your dashboard.</p>
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-left text-sm text-emerald-900">
  <span aria-hidden="true">🔔</span> <b>Please remember:</b> when you get to your dashboard, turn on browser app
  notifications from the bell icon or from your Profile. That way you are alerted on your phone when someone
  sends you a request, and you never miss one.
</p>
          </>
        )}
        {stage !== "uploading" && (
          <button
            onClick={() => {
              router.push("/dashboard");
              router.refresh();
            }}
            className="rounded-xl bg-emerald-600 px-6 py-3 font-semibold text-white hover:bg-emerald-700"
          >
            Go to my dashboard
          </button>
        )}
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-6 py-10">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Almost there</h1>
        <p className="mt-1 text-gray-600">
          {isAgent
            ? "Add your photo. After this, you can verify your ID and post vacant apartments."
            : "Add your photo and tell us what brings you here."}
        </p>
        <p className="mt-2 text-sm text-gray-500">
          Your email is confirmed. If you leave before finishing, just log in again and we will bring you back here.
        </p>
      </div>

      {!isAgent && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-center text-sm font-bold leading-relaxed text-emerald-900">
          <p className="text-base">Welcome to your final step!</p>
          <p className="mt-1">
            Have an apartment? List it right here with photos from your phone or camera, or add it later from your
            dashboard.
          </p>
          <p className="mt-1">Need an apartment? Fill in the form, then continue to your dashboard.</p>
        </div>
      )}

      <div className="flex flex-col items-center gap-3">
        <div className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-gray-300 bg-gray-50">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="Profile preview" className="h-full w-full object-cover" />
          ) : (
            <span className="text-sm text-gray-400">No photo</span>
          )}
        </div>
        <PhotoPicker onFile={onPhoto} onError={setError} />
      </div>

      {ready && !isAgent && (
      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-gray-900">What best describes you?</h2>
        <button type="button" onClick={() => setStatus("owner")} className={optionClass(status === "owner")}>
          <span className="block">🏠 I have an apartment</span>
          <span className="mt-1 block text-sm font-semibold text-gray-900">
            I am looking for a roommate to share it with me.
          </span>
        </button>
        <button type="button" onClick={() => setStatus("seeker")} className={optionClass(status === "seeker")}>
          <span className="block">🔍 I need an apartment</span>
          <span className="mt-1 block text-sm font-semibold text-gray-900">
            I don&apos;t have one yet. I am looking for a roommate who already has an apartment, or a fellow seeker to rent together.
          </span>
        </button>
      </div>
      )}

      {status === "seeker" && (
        <div className="flex flex-col gap-4">
          <LocationSelect
            state={lookingState}
            area={lookingArea}
            onChange={(s, a) => {
              setLookingState(s);
              setLookingArea(a);
            }}
            inputClass="w-full rounded-xl border border-gray-300 px-4 py-3 text-gray-900 focus:border-emerald-600 focus:outline-none"
            labelClass="mb-1 block text-sm font-medium text-gray-700"
          />
          <TypePicker
            value={lookingTypes}
            onChange={setLookingTypes}
            labelClass="mb-2 block text-sm font-medium text-gray-700"
          />
        </div>
      )}

      {status === "owner" && (
        <div className="flex flex-col gap-4 rounded-2xl border border-emerald-200 bg-white p-4">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">
              Add your apartment now <span className="text-sm font-normal text-gray-500">(optional)</span>
            </h2>
            <p className="mt-1 text-sm text-gray-600">
              You can list it right here with photos from your camera or phone. Not at home, or no photos yet? Leave
              this empty and tap Continue. You can list it from your dashboard later. Our team checks every profile and
              apartment before people trust it.
            </p>
          </div>
          <ListingFields draft={draft} />
          {draft.started && (
            <button
              type="button"
              onClick={() => {
                draft.reset();
                setError("");
              }}
              className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              Skip the apartment for now
            </button>
          )}
          {draft.error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{draft.error}</p>}
        </div>
      )}

      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-left text-sm text-emerald-900">
  <span aria-hidden="true">🔔</span> <b>Please remember:</b> when you get to your dashboard, turn on browser app
  notifications from the bell icon or from your Profile. That way you are alerted on your phone when someone
  sends you a request, and you never miss one.
</p>

      <button
        onClick={handleContinue}
        disabled={loading || !ready}
        className="rounded-xl bg-emerald-600 px-6 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
      >
        {loading ? "Saving..." : "Continue"}
      </button>
    </main>
  );
}