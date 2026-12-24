"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * The "How to use VerifiedRoomie" video.
 * Put the file at public/videos/how-to-use-verifiedroomie.mp4 (aim for 5 to 15 MB).
 * An optional picture shown before play can go at public/videos/how-to-use-poster.jpg.
 */
export const HOW_TO_VIDEO_SRC = "/videos/how-to-use-verifiedroomie.mp4";
export const HOW_TO_POSTER_SRC = "/videos/how-to-use-poster.jpg";
export const HOW_TO_LENGTH = "2 min 55 sec";
const POSTER_SECONDS = 5;
const OPEN_EVENT = "vr:open-how-to-video";

export function openHowToVideo() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/** Mounted once (in the header). Any button on the site opens it with openHowToVideo(). */
export function HowToVideoModal() {
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  // The picture stays on screen for a few seconds so people can read it. Tapping it holds it there.
  const [countdown, setCountdown] = useState<number | null>(null);
  const [held, setHeld] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const onOpen = () => {
      setFailed(false);
      setHeld(false);
      setCountdown(POSTER_SECONDS);
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  const close = useCallback(() => {
    videoRef.current?.pause();
    setOpen(false);
    setPlaying(false);
    setCountdown(null);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, close]);

  // Shows the picture first, counts down, then starts playing (unless the person tapped to hold the picture)
  useEffect(() => {
    if (!open || held || countdown === null) return;
    if (countdown <= 0) {
      setCountdown(null);
      videoRef.current?.play().catch(() => setPlaying(false));
      return;
    }
    const t = setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => clearTimeout(t);
  }, [open, held, countdown]);

  function hold() {
    setHeld(true);
    setCountdown(null);
  }

  function toggle() {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => undefined);
    else v.pause();
  }

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="How to use VerifiedRoomie"
      onClick={close}
    >
      <div className="w-full max-w-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center justify-between gap-3 text-white">
          <p className="text-base font-bold sm:text-lg">How to use VerifiedRoomie</p>
          <button
            type="button"
            onClick={close}
            aria-label="Close video"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-xl font-bold hover:bg-white/25"
          >
            ✕
          </button>
        </div>
        <div className="relative overflow-hidden rounded-2xl bg-black shadow-2xl">
          <video
            ref={videoRef}
            src={HOW_TO_VIDEO_SRC}
            poster={HOW_TO_POSTER_SRC}
            controls
            playsInline
            preload="metadata"
            controlsList="nodownload"
            onPlay={() => {
              setPlaying(true);
              setHeld(true);
              setCountdown(null);
            }}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            onError={() => setFailed(true)}
            className="block max-h-[78vh] w-full bg-black"
          />
          {/* While the picture is showing, tapping it holds it on screen */}
          {!failed && !playing && countdown !== null && (
            <button
              type="button"
              onClick={hold}
              aria-label="Keep the picture on screen"
              className="absolute inset-x-0 top-0 bottom-14 cursor-pointer opacity-0"
            />
          )}
          {/* Big play button in the middle while paused. Tapping the picture pauses it. */}
          {!failed && !playing && (
            <button
              type="button"
              onClick={() => {
                hold();
                toggle();
              }}
              aria-label="Play video"
              className="absolute left-1/2 top-[42%] flex h-20 w-20 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-brand-700 shadow-lg transition hover:scale-105 sm:h-24 sm:w-24"
            >
              <svg viewBox="0 0 24 24" className="ml-1 h-9 w-9 sm:h-11 sm:w-11" fill="currentColor" aria-hidden="true">
                <path d="M8 5v14l11-7z" />
              </svg>
            </button>
          )}
          {!failed && playing && (
            <button
              type="button"
              onClick={toggle}
              aria-label="Pause video"
              className="absolute inset-x-0 top-0 bottom-14 cursor-pointer opacity-0"
            />
          )}
          {!failed && !playing && (
            <p className="absolute inset-x-0 bottom-16 mx-auto w-fit max-w-[92%] rounded-full bg-black/65 px-4 py-1.5 text-center text-xs font-semibold text-white sm:text-sm">
              {countdown !== null
                ? `Starting in ${countdown}… tap the picture to stay on it`
                : "Press play when you are ready"}
            </p>
          )}
          {failed && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/90 p-6 text-center text-sm font-medium text-white">
              The video could not load right now. Please check your internet and try again in a moment.
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

/** A slim card at the top of a page. It is always there, because it sits above the content and covers nothing. */
export function HowToBanner({ className = "" }: { className?: string }) {
  return (
    <div className={`rounded-2xl border border-brand-100 bg-brand-50 p-2.5 shadow-sm ${className}`}>
      <button
        type="button"
        onClick={openHowToVideo}
        className="flex w-full min-w-0 items-center gap-3 rounded-xl text-left"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white shadow-sm">
          <svg viewBox="0 0 24 24" className="ml-0.5 h-5 w-5" fill="currentColor" aria-hidden="true">
            <path d="M8 5v14l11-7z" />
          </svg>
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-bold text-slate-900 sm:text-base">How to use VerifiedRoomie</span>
          <span className="block truncate text-xs text-slate-600 sm:text-sm">Watch the short video · {HOW_TO_LENGTH}</span>
        </span>
      </button>
    </div>
  );
}

/** A highlighted menu button, for the account menu and the phone menu. */
export function HowToMenuButton({ onDone }: { onDone?: () => void }) {
  return (
    <button
      type="button"
      onClick={() => {
        onDone?.();
        openHowToVideo();
      }}
      className="mb-1 flex w-full items-center gap-2 rounded-xl bg-brand-600 px-3 py-2.5 text-left text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="currentColor" aria-hidden="true">
        <path d="M8 5v14l11-7z" />
      </svg>
      How to use VerifiedRoomie
    </button>
  );
}
