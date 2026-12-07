"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type ViewerPhoto = { url: string; label?: string };

/**
 * A grid of photos. Tapping one opens a large view on the same page:
 * swipe or use the arrows to go through all of them, close with the X, the Escape key,
 * or a tap outside the photo.
 */
export default function PhotoViewer({
  photos,
  gridClass = "grid grid-cols-3 gap-2 sm:grid-cols-5",
  thumbClass = "h-24 w-full rounded-lg object-cover",
  firstClass,
  firstWrapClass = "",
}: {
  photos: ViewerPhoto[];
  gridClass?: string;
  thumbClass?: string;
  /** Optional different look for the first thumbnail (for example, a bigger cover photo). */
  firstClass?: string;
  /** Optional extra class for the first thumbnail's box (for example, to make it span two columns). */
  firstWrapClass?: string;
}) {
  const [index, setIndex] = useState<number | null>(null);
  const touchX = useRef<number | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const open = index !== null;
  const count = photos.length;

  const close = useCallback(() => setIndex(null), []);
  const go = useCallback(
    (step: number) => setIndex((i) => (i === null ? i : (i + step + count) % count)),
    [count]
  );

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, close, go]);

  if (count === 0) return null;

  const viewer =
    index !== null ? (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Photos"
        onClick={close}
        onTouchStart={(e) => {
          touchX.current = e.touches[0].clientX;
        }}
        onTouchEnd={(e) => {
          if (touchX.current === null) return;
          const dx = e.changedTouches[0].clientX - touchX.current;
          touchX.current = null;
          if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
        }}
        className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/85 p-4"
      >
        <button
          ref={closeRef}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            close();
          }}
          aria-label="Close photos"
          className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-2xl leading-none text-white hover:bg-white/25"
        >
          ×
        </button>

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={photos[index].url}
          alt={photos[index].label ?? "Photo"}
          onClick={(e) => e.stopPropagation()}
          className="max-h-[78vh] max-w-full rounded-xl object-contain"
        />

        <p className="mt-3 text-sm font-semibold text-white">
          {photos[index].label ? `${photos[index].label} · ` : ""}
          {index + 1} of {count}
        </p>

        {count > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                go(-1);
              }}
              aria-label="Previous photo"
              className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-2xl leading-none text-white hover:bg-white/25"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                go(1);
              }}
              aria-label="Next photo"
              className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-2xl leading-none text-white hover:bg-white/25"
            >
              ›
            </button>
          </>
        )}
      </div>
    ) : null;

  return (
    <>
      <div className={gridClass}>
        {photos.map((p, i) => (
          <button
            key={p.url}
            type="button"
            onClick={() => setIndex(i)}
            aria-label={`Open photo ${i + 1}${p.label ? `, ${p.label}` : ""}`}
            className={`block overflow-hidden rounded-lg text-left ${i === 0 ? firstWrapClass : ""}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt={p.label ?? "Photo"} className={i === 0 && firstClass ? firstClass : thumbClass} />
          </button>
        ))}
      </div>
      {viewer && typeof document !== "undefined" ? createPortal(viewer, document.body) : null}
    </>
  );
}
