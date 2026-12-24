"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * The "How to use VerifiedRoomie" video and the "How to use" picture guide. They are two separate things.
 * Video file:  public/videos/how-to-use-verifiedroomie.mp4  (aim for 5 to 15 MB)
 * Guide pictures: public/guides/how-to-use-landscape.jpg (computers) and public/guides/how-to-use-portrait.jpg (phones)
 */
export const HOW_TO_VIDEO_SRC = "/videos/how-to-use-verifiedroomie.mp4";
export const HOW_TO_GUIDE_LANDSCAPE = "/guides/how-to-use-landscape.jpg";
export const HOW_TO_GUIDE_PORTRAIT = "/guides/how-to-use-portrait.jpg";
export const HOW_TO_LENGTH = "2 min 55 sec";
const OPEN_VIDEO = "vr:open-how-to-video";
const OPEN_GUIDE = "vr:open-how-to-guide";

export function openHowToVideo() {
  window.dispatchEvent(new Event(OPEN_VIDEO));
}
export function openHowToGuide() {
  window.dispatchEvent(new Event(OPEN_GUIDE));
}

/** Shared pop-up frame: dark backdrop, title, close button, Escape to close, page does not scroll behind it. */
function Popup({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div className="w-full max-w-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center justify-between gap-3 text-white">
          <p className="text-base font-bold sm:text-lg">{title}</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-xl font-bold hover:bg-white/25"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

function VideoPopup({ onClose }: { onClose: () => void }) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Starts playing as soon as it pops up
  useEffect(() => {
    videoRef.current?.play().catch(() => setPlaying(false));
  }, []);

  function toggle() {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => undefined);
    else v.pause();
  }

  return (
    <Popup
      title="How to use VerifiedRoomie"
      onClose={() => {
        videoRef.current?.pause();
        onClose();
      }}
    >
      <div className="relative overflow-hidden rounded-2xl bg-black shadow-2xl">
        <video
          ref={videoRef}
          src={HOW_TO_VIDEO_SRC}
          controls
          playsInline
          autoPlay
          preload="auto"
          controlsList="nodownload"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onError={() => setFailed(true)}
          className="block max-h-[78vh] w-full bg-black"
        />
        {/* Big play button in the middle while paused. Tapping the picture while it plays pauses it. */}
        {!failed && !playing && (
          <button
            type="button"
            onClick={toggle}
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
        {failed && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/90 p-6 text-center text-sm font-medium text-white">
            The video could not load right now. Please check your internet and try again in a moment.
          </div>
        )}
      </div>
    </Popup>
  );
}

function GuidePopup({ onClose }: { onClose: () => void }) {
  return (
    <Popup title="How to use VerifiedRoomie" onClose={onClose}>
      <div className="max-h-[82vh] overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <picture>
          <source media="(min-width: 768px)" srcSet={HOW_TO_GUIDE_LANDSCAPE} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={HOW_TO_GUIDE_PORTRAIT}
            alt="How to use VerifiedRoomie: steps for seekers, owners and seekers who want to team up"
            className="mx-auto block max-h-[82vh] w-auto max-w-full object-contain md:max-h-none md:w-full"
          />
        </picture>
      </div>
    </Popup>
  );
}

/** Mounted once (in the header). Any button on the site opens them with openHowToVideo() or openHowToGuide(). */
export function HowToModals() {
  const [which, setWhich] = useState<"video" | "guide" | null>(null);

  useEffect(() => {
    const v = () => setWhich("video");
    const g = () => setWhich("guide");
    window.addEventListener(OPEN_VIDEO, v);
    window.addEventListener(OPEN_GUIDE, g);
    return () => {
      window.removeEventListener(OPEN_VIDEO, v);
      window.removeEventListener(OPEN_GUIDE, g);
    };
  }, []);

  const close = useCallback(() => setWhich(null), []);
  if (typeof document === "undefined" || !which) return null;
  return which === "video" ? <VideoPopup onClose={close} /> : <GuidePopup onClose={close} />;
}

const PlayIcon = (
  <svg viewBox="0 0 24 24" className="ml-0.5 h-5 w-5" fill="currentColor" aria-hidden="true">
    <path d="M8 5v14l11-7z" />
  </svg>
);

/**
 * Two slim cards at the top of a page: the video and the picture guide. They are always there,
 * because they sit above the content and cover nothing.
 */
export function HowToBanner({ className = "" }: { className?: string }) {
  const card =
    "flex w-full min-w-0 items-center gap-3 rounded-2xl border border-brand-100 bg-brand-50 p-2.5 text-left shadow-sm transition hover:bg-brand-100/60";
  return (
    <div className={`grid gap-3 md:grid-cols-2 ${className}`}>
      <button type="button" onClick={openHowToVideo} className={card}>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white shadow-sm">
          {PlayIcon}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-bold text-slate-900 sm:text-base">How to use VerifiedRoomie</span>
          <span className="block truncate text-xs text-slate-600 sm:text-sm">Watch the short video · {HOW_TO_LENGTH}</span>
        </span>
      </button>
      <button type="button" onClick={openHowToGuide} className={card}>
        {/* A small preview of the guide picture */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={HOW_TO_GUIDE_LANDSCAPE}
          alt=""
          className="h-11 w-16 shrink-0 rounded-lg border border-brand-100 bg-white object-cover object-top shadow-sm"
        />
        <span className="min-w-0">
          <span className="block truncate text-sm font-bold text-slate-900 sm:text-base">How to use VerifiedRoomie</span>
          <span className="block truncate text-xs text-slate-600 sm:text-sm">See the quick guide in pictures</span>
        </span>
      </button>
    </div>
  );
}

/** Highlighted menu buttons, for the account menu and the phone menu. */
export function HowToMenuButton({ onDone }: { onDone?: () => void }) {
  return (
    <div className="mb-1 flex flex-col gap-1">
      <button
        type="button"
        onClick={() => {
          onDone?.();
          openHowToVideo();
        }}
        className="flex w-full items-center gap-2 rounded-xl bg-brand-600 px-3 py-2.5 text-left text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="currentColor" aria-hidden="true">
          <path d="M8 5v14l11-7z" />
        </svg>
        How to use VerifiedRoomie (video)
      </button>
      <button
        type="button"
        onClick={() => {
          onDone?.();
          openHowToGuide();
        }}
        className="flex w-full items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2.5 text-left text-sm font-semibold text-brand-700 transition hover:bg-brand-100"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <circle cx="9" cy="10" r="1.6" />
          <path d="M21 16l-5-5-8 9" />
        </svg>
        How to use VerifiedRoomie (guide)
      </button>
    </div>
  );
}
