import {
  COMPRESSION_PROFILES,
  MAX_RAW_UPLOAD_BYTES,
  detectImageMimeFromMagicBytes,
  formatBytes,
  formatLimitBytes,
  type AllowedImageMimeType,
} from "@/lib/images/config";
import { readImageFileBytes } from "@/lib/images/read-file";

export interface CompressedImageResult {
  blob: Blob;
  mimeType: AllowedImageMimeType;
  width: number;
  height: number;
  byteSize: number;
  originalByteSize: number;
  sha256: string;
}

export interface CompressImageOptions {
  /** Use slightly higher resolution & byte budget for dense scientific charts/diagrams */
  highDetail?: boolean;
}

async function computeSha256Hex(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const digest = await crypto.subtle.digest("SHA-256", buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Fallback deterministic fingerprint if crypto.subtle is unavailable (non-HTTPS localhost edge case)
  const view = new Uint8Array(buffer);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < view.length; i += 1) {
    const ch = view[i]!;
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0)
    .toString(16)
    .padStart(8, "0")}`;
}

interface DecodedImage {
  width: number;
  height: number;
  drawToCanvas: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}

async function decodeImage(blob: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        width: bitmap.width,
        height: bitmap.height,
        drawToCanvas: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement below
    }
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode the selected image."));
      el.src = objectUrl;
    });

    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      drawToCanvas: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: AllowedImageMimeType,
  quality?: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((result) => resolve(result), mimeType, quality);
  });
}

/**
 * Preserves aspect ratio and NEVER upscales low-resolution images.
 */
function fitDimensions(
  srcWidth: number,
  srcHeight: number,
  maxDimension: number
): { width: number; height: number } {
  if (srcWidth <= maxDimension && srcHeight <= maxDimension) {
    return { width: srcWidth, height: srcHeight };
  }
  const ratio = Math.min(maxDimension / srcWidth, maxDimension / srcHeight);
  return {
    width: Math.max(1, Math.round(srcWidth * ratio)),
    height: Math.max(1, Math.round(srcHeight * ratio)),
  };
}

/**
 * Validates binary magic bytes (JPEG, PNG, WebP only), strips EXIF/camera metadata
 * by rendering through HTML Canvas, converts to WebP (~80% quality) when supported,
 * never upscales low-res images, and enforces per-image storage ceilings (1 MB standard,
 * 2 MB high-detail scientific diagram exception).
 */
export async function compressStudyImage(
  file: File | Blob,
  options: CompressImageOptions = {}
): Promise<CompressedImageResult> {
  if (file.size <= 0) {
    throw new Error("The selected image file is empty.");
  }

  if (file.size > MAX_RAW_UPLOAD_BYTES) {
    throw new Error(
      `Image is too large (${formatBytes(file.size)}). Please choose an image under ${formatLimitBytes(
        MAX_RAW_UPLOAD_BYTES
      )}.`
    );
  }

  // Some mobile file providers fail reads of file.slice(). Read the complete
  // source once, then validate and decode an owned Blob without provider access.
  const sourceBytes = await readImageFileBytes(file);
  const detectedMime = detectImageMimeFromMagicBytes(new Uint8Array(sourceBytes, 0, Math.min(16, sourceBytes.byteLength)));
  if (!detectedMime) {
    throw new Error(
      "Unsupported file format. Only JPEG, PNG, and WebP images are allowed."
    );
  }

  const profile = options.highDetail
    ? COMPRESSION_PROFILES.diagram
    : COMPRESSION_PROFILES.standard;

  const decoded = await decodeImage(new Blob([sourceBytes], { type: detectedMime }));

  try {
    if (decoded.width <= 0 || decoded.height <= 0) {
      throw new Error("Image has invalid dimensions.");
    }

    let { width, height } = fitDimensions(
      decoded.width,
      decoded.height,
      profile.maxDimension
    );

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Your browser could not initialize image compression.");
    }

    const renderForMime = (w: number, h: number, mime: AllowedImageMimeType) => {
      canvas.width = w;
      canvas.height = h;
      if (mime === "image/jpeg") {
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, w, h);
      } else {
        ctx.clearRect(0, 0, w, h);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      decoded.drawToCanvas(ctx, w, h);
    };

    // Always render through Canvas to strip EXIF/GPS metadata and convert to WebP when supported
    renderForMime(width, height, "image/webp");
    const probeWebp = await canvasToBlob(canvas, "image/webp", profile.initialQuality);
    const preferredMime: AllowedImageMimeType =
      probeWebp && probeWebp.type === "image/webp" ? "image/webp" : "image/jpeg";

    if (preferredMime === "image/jpeg") {
      renderForMime(width, height, preferredMime);
    }

    let bestBlob: Blob | null =
      preferredMime === "image/webp"
        ? probeWebp
        : await canvasToBlob(canvas, preferredMime, profile.initialQuality);
    let bestMime: AllowedImageMimeType = preferredMime;
    let bestWidth = width;
    let bestHeight = height;

    // Step 1: gently step down quality until within targetBytes (~100-250 KB standard)
    let quality = profile.initialQuality;
    while (
      bestBlob &&
      bestBlob.size > profile.targetBytes &&
      quality > profile.minQuality
    ) {
      quality = Math.max(profile.minQuality, Number((quality - 0.06).toFixed(2)));
      const candidate = await canvasToBlob(canvas, bestMime, quality);
      if (candidate && candidate.size < bestBlob.size) {
        bestBlob = candidate;
      }
    }

    // Step 2: if still above maxBytes or maxStoredBytes, smoothly downscale dimensions (up to 6 passes)
    let scalePass = 0;
    while (
      bestBlob &&
      (bestBlob.size > profile.maxBytes || bestBlob.size > profile.maxStoredBytes) &&
      scalePass < 6 &&
      Math.max(width, height) > 480
    ) {
      scalePass += 1;
      width = Math.max(320, Math.round(width * 0.82));
      height = Math.max(320, Math.round(height * 0.82));
      renderForMime(width, height, bestMime);
      const candidate = await canvasToBlob(
        canvas,
        bestMime,
        Math.max(profile.minQuality, quality)
      );
      if (candidate && candidate.size < bestBlob.size) {
        bestBlob = candidate;
        bestWidth = width;
        bestHeight = height;
      }
    }

    // Step 3: guaranteed-fit safety net for ultra-dense/high-noise large PNGs (>1 MB even after Step 2)
    let safetyPass = 0;
    let safetyQuality = quality;
    while (
      bestBlob &&
      bestBlob.size > profile.maxStoredBytes &&
      safetyPass < 8
    ) {
      safetyPass += 1;
      if (safetyQuality > 0.34) {
        safetyQuality = Math.max(0.34, Number((safetyQuality - 0.08).toFixed(2)));
      } else if (Math.max(width, height) > 240) {
        width = Math.max(240, Math.round(width * 0.8));
        height = Math.max(240, Math.round(height * 0.8));
      } else {
        break;
      }

      renderForMime(width, height, bestMime);
      const candidate = await canvasToBlob(canvas, bestMime, safetyQuality);
      if (candidate && candidate.size < bestBlob.size) {
        bestBlob = candidate;
        bestWidth = width;
        bestHeight = height;
      }

      // On noisy photographic PNGs, compare JPEG fallback if WebP still exceeds the stored cap
      if (
        bestBlob &&
        bestBlob.size > profile.maxStoredBytes &&
        bestMime === "image/webp"
      ) {
        renderForMime(width, height, "image/jpeg");
        const jpegCandidate = await canvasToBlob(
          canvas,
          "image/jpeg",
          safetyQuality
        );
        if (jpegCandidate && jpegCandidate.size < bestBlob.size) {
          bestBlob = jpegCandidate;
          bestMime = "image/jpeg";
          bestWidth = width;
          bestHeight = height;
        }
      }
    }

    if (!bestBlob) {
      throw new Error("Could not compress image. Please try another file.");
    }

    if (bestBlob.size > profile.maxStoredBytes) {
      throw new Error(
        `Compressed image (${formatBytes(bestBlob.size)}) still exceeds the ${formatBytes(
          profile.maxStoredBytes
        )} per-image limit. Try cropping or reducing the image resolution.`
      );
    }

    const sha256 = await computeSha256Hex(bestBlob);

    return {
      blob: bestBlob,
      mimeType: bestMime,
      width: bestWidth,
      height: bestHeight,
      byteSize: bestBlob.size,
      originalByteSize: file.size,
      sha256,
    };
  } finally {
    decoded.cleanup();
  }
}
