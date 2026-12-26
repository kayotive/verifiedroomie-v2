/**
 * Shrinks a photo in the browser before it is uploaded.
 * - Longest side is limited to maxSide pixels
 * - Saved as JPEG
 * - If anything goes wrong, or the result is not smaller, the original file is returned
 */
export async function compressImage(
  file: File,
  maxSide = 1600,
  quality = 0.8
): Promise<File> {
  return render(file, maxSide, quality, null);
}

/**
 * Same as compressImage, and also writes a faint "VerifiedRoomie · first name" mark across the middle
 * of the photo, so the photo cannot be passed off as someone else's. Used for apartment photos only.
 * The mark is always kept, even when the marked file is a little bigger than the original.
 */
export async function compressApartmentPhoto(
  file: File,
  ownerFirstName: string,
  maxSide = 1600,
  quality = 0.8
): Promise<File> {
  return render(file, maxSide, quality, { owner: ownerFirstName });
}

async function render(
  file: File,
  maxSide: number,
  quality: number,
  mark: { owner: string } | null
): Promise<File> {
  try {
    // iPhone HEIC photos are turned into normal JPEGs first
    if (isHeic(file)) file = await convertHeic(file);
    if (!file.type.startsWith("image/")) return file;

    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#ffffff"; // for PNGs with transparent areas
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    if (mark) drawMark(ctx, w, h, mark.owner);

    const blob: Blob | null = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality)
    );
    if (!blob || (!mark && blob.size >= file.size)) return file;

    const base = file.name.replace(/\.[^.]+$/, "") || "photo";
    return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/** Writes "VerifiedRoomie · Name" in the middle of the picture: faint, tilted a little, readable on light and dark photos. */
function drawMark(ctx: CanvasRenderingContext2D, w: number, h: number, owner: string) {
  const name = owner.trim().slice(0, 20);
  const parts = [
    { text: "Verified", color: "#0b2a6b" },
    { text: "Roomie", color: "#1f6bf0" },
    ...(name ? [{ text: ` \u00b7 ${name}`, color: "#0b2a6b" }] : []),
  ];
  const family = "system-ui, -apple-system, 'Segoe UI', Arial, sans-serif";
  const measure = (size: number) => {
    ctx.font = `700 ${size}px ${family}`;
    return parts.reduce((sum, p) => sum + ctx.measureText(p.text).width, 0);
  };
  // The text takes about 50% of the picture width, but never gets tiny or huge
  let size = Math.max(14, Math.min(h * 0.1, (1000 * 0.5 * w) / measure(1000)));
  let total = measure(size);
  if (total > w * 0.7) {
    size = size * ((w * 0.7) / total);
    total = measure(size);
  }
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate((-12 * Math.PI) / 180);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.font = `700 ${size}px ${family}`;
  let x = -total / 2;
  for (const p of parts) {
    ctx.lineWidth = Math.max(2, size * 0.07);
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.strokeText(p.text, x, 0);
    ctx.globalAlpha = 0.34;
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, x, 0);
    ctx.globalAlpha = 1;
    x += ctx.measureText(p.text).width;
  }
  ctx.restore();
}

/** iPhone "HEIC/HEIF" pictures: most browsers (and our admins' computers) cannot show them. */
export function isHeic(file: File): boolean {
  return /image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
}

export const HEIC_MESSAGE =
  "We could not read that iPhone photo. Please choose it again from your Photos gallery, or on your iPhone go to Settings > Camera > Formats > Most Compatible and take it again.";

export const HEIC_WORKING = "Preparing your iPhone photo, one moment...";

/**
 * Turns an iPhone HEIC/HEIF photo into a normal JPEG, right on the person's phone or computer.
 * The converter is only downloaded when someone actually picks a HEIC photo.
 * Throws if the photo cannot be read.
 */
export async function convertHeic(file: File): Promise<File> {
  const base = file.name.replace(/\.[^.]+$/, "") || "photo";

  // 1. The converter. Some iPhone photos (HDR and similar) come out blank or damaged, so we always check the result.
  try {
    const { heicTo } = await import("heic-to");
    const blob = await heicTo({ blob: file, type: "image/jpeg", quality: 0.85 });
    const out = new File([blob], `${base}.jpg`, { type: "image/jpeg" });
    if (await isUsableImage(out)) return out;
  } catch {
    // try the next way
  }

  // 2. The phone's own browser (Safari can open HEIC itself)
  const native = await nativeToJpeg(file, `${base}.jpg`);
  if (native && (await isUsableImage(native))) return native;

  throw new Error("HEIC photo could not be read");
}

/** True when the browser can open the picture and it is not just one flat colour (blank). */
export async function isUsableImage(blob: Blob): Promise<boolean> {
  try {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement("canvas");
    c.width = 24;
    c.height = 24;
    const ctx = c.getContext("2d");
    if (!ctx) {
      bmp.close?.();
      return true; // cannot test, do not block
    }
    ctx.drawImage(bmp, 0, 0, 24, 24);
    bmp.close?.();
    const d = ctx.getImageData(0, 0, 24, 24).data;
    let min = 255;
    let max = 0;
    for (let i = 0; i < d.length; i += 4) {
      const v = (d[i] + d[i + 1] + d[i + 2]) / 3;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    return max - min >= 6;
  } catch {
    return false;
  }
}

// Opens the picture the way a web page would and saves it again as a normal JPEG
async function nativeToJpeg(file: File, name: string): Promise<File | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("no"));
      img.src = url;
    });
    const scale = Math.min(1, 3000 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
    return blob ? new File([blob], name, { type: "image/jpeg" }) : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
