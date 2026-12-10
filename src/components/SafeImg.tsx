"use client";

import { useState } from "react";

/**
 * A normal picture, but if the browser cannot show the file (for example an iPhone HEIC photo)
 * it shows a clear note instead of a broken-picture icon.
 */
export default function SafeImg({
  src,
  alt,
  className = "",
  onClick,
}: {
  src: string;
  alt: string;
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLImageElement | HTMLDivElement>) => void;
}) {
  const [broken, setBroken] = useState(false);
  if (broken) {
    return (
      <div
        onClick={onClick}
        role="img"
        aria-label={alt}
        className={`flex min-h-24 items-center justify-center rounded-lg border border-dashed border-red-300 bg-red-50 p-3 text-center text-xs font-semibold text-red-700 ${className}`}
      >
        Cannot display this file. It may be an iPhone (HEIC) photo or a damaged file. Ask the person to upload it again as a normal photo.
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className={className} onClick={onClick} onError={() => setBroken(true)} />
  );
}
