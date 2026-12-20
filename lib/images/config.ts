export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export type ImageContextKind =
  | "reviewer"
  | "flashcard_front"
  | "flashcard_back"
  | "quiz_question"
  | "explanation";

/**
 * Configurable per-context image count limits (Cloudflare R2-backed).
 */
export const IMAGE_CONTEXT_LIMITS: Record<ImageContextKind, number> = {
  reviewer: 100,
  flashcard_front: 3,
  flashcard_back: 3,
  quiz_question: 3,
  explanation: 3,
};

/** Default per-user private storage quota: 250 MB */
export const DEFAULT_USER_IMAGE_QUOTA_BYTES = 250 * 1024 * 1024;
/** Default application-wide storage soft limit: 8 GB (protects R2 10 GB free tier) */
export const DEFAULT_GLOBAL_STORAGE_SOFT_LIMIT_BYTES = 8 * 1024 * 1024 * 1024;

export function getUserImageQuotaBytes(): number {
  const raw =
    process.env.NEXT_PUBLIC_USER_IMAGE_QUOTA_BYTES ??
    process.env.USER_IMAGE_QUOTA_BYTES;
  const parsed = raw ? Number(raw) : NaN;
  // Migrate the previous default even when an older deployment still has its
  // 20 MB env value. All other explicit quota overrides remain configurable.
  if (parsed === 20 * 1024 * 1024) return DEFAULT_USER_IMAGE_QUOTA_BYTES;
  if (Number.isFinite(parsed) && parsed >= 1024 * 1024) {
    return Math.floor(parsed);
  }
  return DEFAULT_USER_IMAGE_QUOTA_BYTES;
}

export function getGlobalStorageSoftLimitBytes(): number {
  const raw = process.env.GLOBAL_STORAGE_SOFT_LIMIT_BYTES;
  const parsed = raw ? Number(raw) : NaN;
  if (Number.isFinite(parsed) && parsed >= 100 * 1024 * 1024) {
    return Math.floor(parsed);
  }
  return DEFAULT_GLOBAL_STORAGE_SOFT_LIMIT_BYTES;
}

export const MAX_RAW_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB original file ceiling before client-side compression
export const DEFAULT_MAX_STORED_IMAGE_BYTES = 1 * 1024 * 1024; // 1 MB standard compressed stored limit
export const HIGH_DETAIL_MAX_STORED_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB high-detail scientific diagram stored limit
export const MAX_COMPRESSED_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB hard DB constraint ceiling

export interface CompressionProfile {
  label: string;
  targetBytes: number;
  maxBytes: number;
  maxStoredBytes: number;
  maxDimension: number;
  initialQuality: number;
  minQuality: number;
}

export const COMPRESSION_PROFILES: Record<"standard" | "diagram", CompressionProfile> = {
  standard: {
    label: "Standard (100–250 KB WebP)",
    targetBytes: 220 * 1024,
    maxBytes: 250 * 1024,
    maxStoredBytes: DEFAULT_MAX_STORED_IMAGE_BYTES,
    maxDimension: 1600,
    initialQuality: 0.8,
    minQuality: 0.45,
  },
  diagram: {
    label: "High-detail diagram (anatomy / histology / charts)",
    targetBytes: 750 * 1024,
    maxBytes: 1500 * 1024,
    maxStoredBytes: HIGH_DETAIL_MAX_STORED_IMAGE_BYTES,
    maxDimension: 2400,
    initialQuality: 0.9,
    minQuality: 0.65,
  },
};

export const MIME_TO_EXTENSION: Record<AllowedImageMimeType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function isAllowedImageMimeType(
  value: string
): value is AllowedImageMimeType {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(value);
}

/**
 * Inspects binary file headers (magic bytes) so renamed GIFs, SVGs, PDFs,
 * or executable scripts cannot bypass MIME checks.
 */
export function detectImageMimeFromMagicBytes(
  bytes: Uint8Array
): AllowedImageMimeType | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

/**
 * Clean human-readable limit formatter (e.g. "10 MB", "2 MB", "1 MB", "1.5 MB")
 * without trailing `.00` decimals for upload cap labels.
 */
export function formatLimitBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) {
    return `${Number(mb.toFixed(mb % 1 === 0 ? 0 : 1))} MB`;
  }
  const gb = mb / 1024;
  return `${Number(gb.toFixed(gb % 1 === 0 ? 0 : 1))} GB`;
}
