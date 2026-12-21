"use client";

import { useEffect, useRef, useState } from "react";

// "Take a photo" (camera opens inside the page) + "Choose a file" for any upload in the app
// that is not the profile photo (apartment photos, ID documents). It hands back an ordinary
// File, so each form keeps its own checks (iPhone photo conversion, size limit, compression).

type Tone = "brand" | "emerald";

const TONES: Record<Tone, { solid: string; outline: string }> = {
  brand: {
    solid: "bg-brand-600 text-white hover:bg-brand-700",
    outline: "border border-brand-600 text-brand-700 hover:bg-brand-50",
  },
  emerald: {
    solid: "bg-emerald-600 text-white hover:bg-emerald-700",
    outline: "border border-emerald-600 text-emerald-700 hover:bg-emerald-50",
  },
};

const IMAGE_ONLY = "image/jpeg,image/png,image/webp";

export default function UploadPicker({
  accept,
  onFile,
  tone = "brand",
  facing: startFacing = "environment",
  cameraTip,
}: {
  /** What "Choose a file" accepts. The camera always gives a JPEG photo. */
  accept: string;
  /** The second value says where the photo came from: the in-app camera or a chosen file. */
  onFile: (file: File, source: "camera" | "file") => void | Promise<void>;
  tone?: Tone;
  /** "environment" = the back camera (apartments, documents). "user" = the selfie camera. */
  facing?: "environment" | "user";
  /** A short tip shown above the camera picture */
  cameraTip?: string;
}) {
  const t = TONES[tone];
  const [open, setOpen] = useState(false);
  const [facing, setFacing] = useState<"environment" | "user">(startFacing);
  const [camError, setCamError] = useState("");
  const [busy, setBusy] = useState(false);
  const [canFlip, setCanFlip] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackRef = useRef<HTMLInputElement>(null);

  // Open the camera inside the page. Re-runs when the person flips between front and back camera.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          if (!cancelled) setCanFlip(devices.filter((d) => d.kind === "videoinput").length > 1);
        } catch {
          // flipping is optional
        }
      } catch {
        if (!cancelled) {
          setCamError(
            "We could not open the camera. Please allow camera access in your browser, or choose a file instead."
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    };
  }, [open, facing]);

  function openCamera() {
    setCamError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      // Older browsers: use the phone's own camera app instead
      fallbackRef.current?.click();
      return;
    }
    setOpen(true);
  }

  function closeCamera() {
    setOpen(false);
    setCamError("");
    setBusy(false);
  }

  function snap() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    setBusy(true);
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          setBusy(false);
          return;
        }
        const file = new File([blob], `photo-${Date.now()}.jpg`, { type: "image/jpeg" });
        try {
          await onFile(file, "camera");
        } finally {
          closeCamera();
        }
      },
      "image/jpeg",
      0.9
    );
  }

  async function onChosen(e: React.ChangeEvent<HTMLInputElement>, source: "camera" | "file" = "file") {
    const f = e.target.files?.[0];
    e.target.value = ""; // so choosing the same file again still works
    if (f) await onFile(f, source);
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={openCamera}
          className={`rounded-xl px-4 py-2 text-sm font-semibold ${t.solid}`}
        >
          📷 Take a photo
        </button>
        <label className={`cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold ${t.outline}`}>
          📁 Choose a file
          <input type="file" accept={accept} onChange={(e) => onChosen(e, "file")} className="hidden" />
        </label>
        <input
          ref={fallbackRef}
          type="file"
          accept={IMAGE_ONLY}
          capture={startFacing}
          onChange={(e) => onChosen(e, "camera")}
          className="hidden"
        />
      </div>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Take a photo"
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 bg-black/90 p-4"
        >
          {cameraTip && <p className="max-w-sm text-center text-sm text-white">{cameraTip}</p>}
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="max-h-[65vh] w-full max-w-sm rounded-2xl bg-black object-cover"
            style={{ transform: facing === "user" ? "scaleX(-1)" : undefined }}
          />
          {camError && <p className="max-w-sm text-center text-sm text-white">{camError}</p>}
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={snap}
              disabled={busy || !!camError}
              className={`rounded-xl px-6 py-3 font-semibold disabled:opacity-60 ${t.solid}`}
            >
              {busy ? "Saving..." : "Take photo"}
            </button>
            {canFlip && !camError && (
              <button
                type="button"
                onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}
                className="rounded-xl border border-white/60 px-5 py-3 font-semibold text-white"
              >
                🔄 Flip camera
              </button>
            )}
            <button
              type="button"
              onClick={closeCamera}
              className="rounded-xl border border-white/60 px-6 py-3 font-semibold text-white"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </>
  );
}
