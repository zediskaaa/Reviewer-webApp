import {
  COMPRESSION_PROFILES,
  MAX_COMPRESSED_UPLOAD_BYTES,
  MAX_RAW_UPLOAD_BYTES,
  detectImageMimeFromMagicBytes,
  formatBytes,
  type AllowedImageMimeType,
} from "@/lib/images/config";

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
 * Validates binary magic bytes (JPEG, PNG, WebP only) and adaptively compresses
 * images in the browser using native Canvas APIs targeting ~100–200 KB for normal
 * study visuals and up to ~450 KB for dense diagrams.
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
      `Image is too large (${formatBytes(file.size)}). Please choose an image under ${formatBytes(
        MAX_RAW_UPLOAD_BYTES
      )}.`
    );
  }

  const headerBuf = await file.slice(0, 16).arrayBuffer();
  const detectedMime = detectImageMimeFromMagicBytes(new Uint8Array(headerBuf));
  if (!detectedMime) {
    throw new Error(
      "Unsupported file format. Only JPEG, PNG, and WebP images are allowed."
    );
  }

  const profile = options.highDetail
    ? COMPRESSION_PROFILES.diagram
    : COMPRESSION_PROFILES.standard;

  const decoded = await decodeImage(file);

  try {
    if (decoded.width <= 0 || decoded.height <= 0) {
      throw new Error("Image has invalid dimensions.");
    }

    // Fast path: if already compact & within bounds, preserve lossless crispness without re-encoding
    if (
      file.size <= profile.targetBytes &&
      decoded.width <= profile.maxDimension &&
      decoded.height <= profile.maxDimension
    ) {
      const sha256 = await computeSha256Hex(file);
      return {
        blob: file,
        mimeType: detectedMime,
        width: decoded.width,
        height: decoded.height,
        byteSize: file.size,
        originalByteSize: file.size,
        sha256,
      };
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

    const renderAt = (w: number, h: number) => {
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      decoded.drawToCanvas(ctx, w, h);
    };

    renderAt(width, height);

    // Prefer WebP (smaller + preserves transparency); fall back to JPEG if WebP encoding isn't supported
    const probeWebp = await canvasToBlob(canvas, "image/webp", profile.initialQuality);
    const preferredMime: AllowedImageMimeType =
      probeWebp && probeWebp.type === "image/webp" ? "image/webp" : "image/jpeg";

    // If falling back to JPEG, fill a clean white background so transparent PNGs don't turn black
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

    if (preferredMime === "image/jpeg") {
      renderForMime(width, height, preferredMime);
    }

    let bestBlob: Blob | null =
      preferredMime === "image/webp"
        ? probeWebp
        : await canvasToBlob(canvas, preferredMime, profile.initialQuality);
    let bestWidth = width;
    let bestHeight = height;

    // Step 1: adjust quality downward until within targetBytes
    let quality = profile.initialQuality;
    while (
      bestBlob &&
      bestBlob.size > profile.targetBytes &&
      quality > profile.minQuality
    ) {
      quality = Math.max(profile.minQuality, Number((quality - 0.1).toFixed(2)));
      const candidate = await canvasToBlob(canvas, preferredMime, quality);
      if (candidate && candidate.size < bestBlob.size) {
        bestBlob = candidate;
      }
    }

    // Step 2: if still above maxBytes, gently scale dimensions down (max 3 passes)
    let scalePass = 0;
    while (
      bestBlob &&
      bestBlob.size > profile.maxBytes &&
      scalePass < 3 &&
      Math.max(width, height) > 640
    ) {
      scalePass += 1;
      width = Math.max(320, Math.round(width * 0.82));
      height = Math.max(320, Math.round(height * 0.82));
      renderForMime(width, height, preferredMime);
      const candidate = await canvasToBlob(
        canvas,
        preferredMime,
        Math.max(profile.minQuality, quality)
      );
      if (candidate && candidate.size < bestBlob.size) {
        bestBlob = candidate;
        bestWidth = width;
        bestHeight = height;
      }
    }

    if (!bestBlob) {
      throw new Error("Could not compress image. Please try another file.");
    }

    // If compression made the file larger than original (rare tiny optimized PNG), keep original if within limits
    let finalBlob = bestBlob;
    let finalMime: AllowedImageMimeType = preferredMime;
    let finalWidth = bestWidth;
    let finalHeight = bestHeight;

    if (
      file.size < bestBlob.size &&
      file.size <= profile.maxBytes &&
      decoded.width <= profile.maxDimension &&
      decoded.height <= profile.maxDimension
    ) {
      finalBlob = file;
      finalMime = detectedMime;
      finalWidth = decoded.width;
      finalHeight = decoded.height;
    }

    if (finalBlob.size > MAX_COMPRESSED_UPLOAD_BYTES) {
      throw new Error(
        `Compressed image (${formatBytes(finalBlob.size)}) still exceeds the ${formatBytes(
          MAX_COMPRESSED_UPLOAD_BYTES
        )} upload limit.`
      );
    }

    const sha256 = await computeSha256Hex(finalBlob);

    return {
      blob: finalBlob,
      mimeType: finalMime,
      width: finalWidth,
      height: finalHeight,
      byteSize: finalBlob.size,
      originalByteSize: file.size,
      sha256,
    };
  } finally {
    decoded.cleanup();
  }
}
