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

    const blob: Blob | null = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality)
    );
    if (!blob || blob.size >= file.size) return file;

    const base = file.name.replace(/\.[^.]+$/, "") || "photo";
    return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
  } catch {
    return file;
  }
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
  const { heicTo } = await import("heic-to");
  const blob = await heicTo({ blob: file, type: "image/jpeg", quality: 0.85 });
  const base = file.name.replace(/\.[^.]+$/, "") || "photo";
  return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
}
