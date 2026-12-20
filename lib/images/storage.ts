"use client";

import {
  compressStudyImage,
  type CompressedImageResult,
} from "@/lib/images/compress";
import {
  deleteCachedImageBlob,
  ensureImageCacheScopeForUser,
  getCachedImageBlob,
  setCachedImageBlob,
} from "@/lib/cache/image-cache";
import { isNetworkUnreachable } from "@/lib/offline/connection";
import { createClient } from "@/lib/supabase/client";

export interface UploadedStudyImage {
  imageId: string;
  width: number;
  height: number;
  byteSize: number;
  originalByteSize: number;
  deduplicated: boolean;
}

export interface ResolvedStudyImage {
  url: string;
  width: number;
  height: number;
}

interface SessionSignedUrlEntry {
  url: string;
  expiresAtMs: number;
  width: number;
  height: number;
  mimeType: string;
  sizeBytes: number;
}

// In-memory ObjectURL pool & session signed-URL cache scoped by `${userId}:${imageId}`
// Expiring signed URLs are NEVER persisted to localStorage, IndexedDB, or Postgres.
const activeObjectUrls = new Map<string, ResolvedStudyImage>();
const inFlightResolutions = new Map<string, Promise<ResolvedStudyImage | null>>();
const sessionSignedUrls = new Map<string, SessionSignedUrlEntry>();

const SIGNED_URL_SAFETY_WINDOW_MS = 30_000;

function makeUrlKey(userId: string, imageId: string): string {
  return `${userId}:${imageId}`;
}

export function isUploadAbortError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: string }).name;
  return name === "AbortError";
}

function createAbortError(): Error {
  if (typeof DOMException !== "undefined") {
    return new DOMException("Upload cancelled.", "AbortError");
  }
  const err = new Error("Upload cancelled.");
  err.name = "AbortError";
  return err;
}

export function revokeStudyImageObjectUrl(userId: string, imageId: string): void {
  const key = makeUrlKey(userId, imageId);
  const existing = activeObjectUrls.get(key);
  if (existing) {
    URL.revokeObjectURL(existing.url);
    activeObjectUrls.delete(key);
  }
  sessionSignedUrls.delete(key);
}

export function revokeAllStudyImageObjectUrls(): void {
  for (const entry of activeObjectUrls.values()) {
    URL.revokeObjectURL(entry.url);
  }
  activeObjectUrls.clear();
  inFlightResolutions.clear();
  sessionSignedUrls.clear();
}

export interface UploadStudyImageOptions {
  highDetail?: boolean;
  altText?: string;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
  /** Skip redundant canvas re-compression when caller already ran compressStudyImage for preview */
  precompressed?: CompressedImageResult;
  /** Optional filename override when uploading a precompressed blob */
  originalFilename?: string;
}

function putBlobToPresignedUrl(params: {
  uploadUrl: string;
  blob: Blob;
  requiredHeaders: Record<string, string>;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const { uploadUrl, blob, requiredHeaders, onProgress, signal } = params;

  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl, true);

    for (const [headerName, headerValue] of Object.entries(requiredHeaders)) {
      xhr.setRequestHeader(headerName, headerValue);
    }

    const handleAbort = () => {
      xhr.abort();
    };

    const cleanup = () => {
      signal?.removeEventListener("abort", handleAbort);
    };

    signal?.addEventListener("abort", handleAbort, { once: true });

    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || event.total <= 0) return;
      const ratio = Math.min(1, Math.max(0, event.loaded / event.total));
      // Map network transfer cleanly between 20% and 88%
      onProgress?.(Math.round(20 + ratio * 68));
    };

    xhr.onload = () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(90);
        resolve();
        return;
      }
      if (xhr.status === 403) {
        reject(
          new Error(
            "Upload URL expired or was rejected by storage. Please retry."
          )
        );
        return;
      }
      reject(
        new Error(
          `Direct upload to storage failed (HTTP ${xhr.status}). Please retry.`
        )
      );
    };

    xhr.onerror = () => {
      cleanup();
      reject(
        new Error(
          "Could not reach Cloudflare R2 storage. Check your connection and R2 CORS policy, then retry."
        )
      );
    };

    xhr.onabort = () => {
      cleanup();
      reject(createAbortError());
    };

    xhr.send(blob);
  });
}

async function releasePendingUploadReservation(assetId: string): Promise<void> {
  try {
    await fetch("/api/assets/abort", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assetId }),
      keepalive: true,
    });
  } catch {
    // Best-effort cleanup; expired pending rows are also reclaimed automatically server-side
  }
}

async function readErrorMessage(
  response: Response,
  fallback: string
): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    if (data?.error && typeof data.error === "string") {
      return data.error;
    }
  } catch {
    // Ignore non-JSON error body
  }
  return fallback;
}

/**
 * Full Cloudflare R2 presigned upload flow:
 * 1) Client validates magic bytes, strips metadata, & compresses to WebP (~80%, max 1600px)
 * 2) Requests short-lived presigned PUT URL via `POST /api/assets/upload-url`
 *    (handles SHA-256 dedup & atomic per-user 250 MB + global 8 GB quota reservation)
 * 3) Streams compressed binary directly from browser to Cloudflare R2 via XHR PUT
 *    with real byte upload progress and `AbortSignal` cancellation
 * 4) Confirms upload via `POST /api/assets/finalize` (server verifies actual R2 size & magic bytes)
 * 5) Primes local IndexedDB & ObjectURL cache so the image renders with zero download egress
 */
export async function uploadStudyImage(
  userId: string,
  file: File | Blob,
  options: UploadStudyImageOptions = {}
): Promise<UploadedStudyImage> {
  const {
    highDetail = false,
    altText,
    onProgress,
    signal,
    precompressed,
    originalFilename: filenameOverride,
  } = options;

  if (signal?.aborted) {
    throw createAbortError();
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new Error("You're offline. Images can be added once you're back online.");
  }

  await ensureImageCacheScopeForUser(userId);
  onProgress?.(5);

  const compressed =
    precompressed ?? (await compressStudyImage(file, { highDetail }));
  if (signal?.aborted) {
    throw createAbortError();
  }
  onProgress?.(15);

  const originalFilename =
    filenameOverride?.trim().slice(0, 255) ||
    (file instanceof File && file.name ? file.name.slice(0, 255) : undefined);

  const initResponse = await fetch("/api/assets/upload-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mimeType: compressed.mimeType,
      sizeBytes: compressed.byteSize,
      width: compressed.width,
      height: compressed.height,
      originalFilename,
      sha256: compressed.sha256,
      altText: altText?.trim().slice(0, 300) || undefined,
      highDetail,
    }),
    signal,
  });

  if (!initResponse.ok) {
    throw new Error(
      await readErrorMessage(
        initResponse,
        "Unable to authorize image upload. Please try again."
      )
    );
  }

  const initPayload = (await initResponse.json()) as
    | {
        deduplicated: true;
        asset: {
          id: string;
          mimeType: string;
          sizeBytes: number;
          width: number;
          height: number;
        };
      }
    | {
        deduplicated: false;
        assetId: string;
        uploadUrl: string;
        expiresAt: string;
        requiredHeaders: Record<string, string>;
      };

  // Deduplicated hit: reuse existing private R2 asset without uploading again
  if (initPayload.deduplicated) {
    const existing = initPayload.asset;
    await setCachedImageBlob(userId, {
      imageId: existing.id,
      mimeType: existing.mimeType,
      byteSize: existing.sizeBytes,
      width: existing.width || compressed.width,
      height: existing.height || compressed.height,
      blob: compressed.blob,
    });

    const key = makeUrlKey(userId, existing.id);
    if (!activeObjectUrls.has(key)) {
      activeObjectUrls.set(key, {
        url: URL.createObjectURL(compressed.blob),
        width: existing.width || compressed.width,
        height: existing.height || compressed.height,
      });
    }

    onProgress?.(100);
    return {
      imageId: existing.id,
      width: existing.width || compressed.width,
      height: existing.height || compressed.height,
      byteSize: existing.sizeBytes,
      originalByteSize: compressed.originalByteSize,
      deduplicated: true,
    };
  }

  const { assetId, uploadUrl, requiredHeaders } = initPayload;
  onProgress?.(20);

  let finalized = false;
  try {
    await putBlobToPresignedUrl({
      uploadUrl,
      blob: compressed.blob,
      requiredHeaders,
      onProgress,
      signal,
    });

    if (signal?.aborted) {
      throw createAbortError();
    }

    onProgress?.(94);

    const finalizeResponse = await fetch("/api/assets/finalize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assetId, highDetail }),
      signal,
    });

    if (!finalizeResponse.ok) {
      throw new Error(
        await readErrorMessage(
          finalizeResponse,
          "Could not verify uploaded image. Please retry."
        )
      );
    }

    const finalizePayload = (await finalizeResponse.json()) as {
      asset: {
        id: string;
        mimeType: string;
        sizeBytes: number;
        width: number;
        height: number;
      };
    };

    finalized = true;

    const finalWidth = finalizePayload.asset.width || compressed.width;
    const finalHeight = finalizePayload.asset.height || compressed.height;
    const finalBytes = finalizePayload.asset.sizeBytes || compressed.byteSize;

    // Prime local IndexedDB & ObjectURL cache so newly uploaded images render with 0 R2 reads
    await setCachedImageBlob(userId, {
      imageId: assetId,
      mimeType: finalizePayload.asset.mimeType || compressed.mimeType,
      byteSize: finalBytes,
      width: finalWidth,
      height: finalHeight,
      blob: compressed.blob,
    });

    const url = URL.createObjectURL(compressed.blob);
    activeObjectUrls.set(makeUrlKey(userId, assetId), {
      url,
      width: finalWidth,
      height: finalHeight,
    });

    onProgress?.(100);

    return {
      imageId: assetId,
      width: finalWidth,
      height: finalHeight,
      byteSize: finalBytes,
      originalByteSize: compressed.originalByteSize,
      deduplicated: false,
    };
  } catch (err) {
    if (!finalized) {
      void releasePendingUploadReservation(assetId);
    }
    throw err;
  }
}

/** Images the server says no longer exist, so there is nothing to download. */
const missingImages = new Set<string>();

async function getSessionSignedDownloadUrl(
  userId: string,
  imageId: string,
  forceRefresh = false
): Promise<SessionSignedUrlEntry | null> {
  const key = makeUrlKey(userId, imageId);
  if (!forceRefresh) {
    const cached = sessionSignedUrls.get(key);
    if (cached && cached.expiresAtMs - Date.now() > SIGNED_URL_SAFETY_WINDOW_MS) {
      return cached;
    }
  } else {
    sessionSignedUrls.delete(key);
  }

  // Coalesce any due JWT refresh behind GoTrue's single browser Web Lock before
  // parallel image requests hit `/api/assets/*/url`, preventing concurrent
  // server-side refresh-token rotation races and chunked cookie corruption.
  if (typeof window !== "undefined") {
    try {
      await createClient().auth.getSession();
    } catch {
      // Non-fatal: proceed and let the API route evaluate session state
    }
  }

  const response = await fetch(
    `/api/assets/${encodeURIComponent(imageId)}/url`,
    {
      method: "GET",
      cache: "no-store",
    }
  );

  if (!response.ok) {
    if (response.status === 404) missingImages.add(key);
    return null;
  }

  const data = (await response.json()) as {
    url: string;
    expiresAt: string;
    mimeType: string;
    sizeBytes: number;
    width: number | null;
    height: number | null;
  };

  if (!data?.url) return null;

  const entry: SessionSignedUrlEntry = {
    url: data.url,
    expiresAtMs: Date.parse(data.expiresAt) || Date.now() + 240_000,
    width: data.width ?? 0,
    height: data.height ?? 0,
    mimeType: data.mimeType || "image/webp",
    sizeBytes: Number(data.sizeBytes ?? 0),
  };

  sessionSignedUrls.set(key, entry);
  return entry;
}

/** The image if it is already loaded, so it can show without a loading state. */
export function getLoadedStudyImage(
  userId: string,
  imageId: string
): ResolvedStudyImage | null {
  return activeObjectUrls.get(makeUrlKey(userId, imageId)) ?? null;
}

/**
 * Resolves a private study image by stable asset UUID using:
 * 1) In-memory ObjectURL cache
 * 2) User-scoped bounded LRU IndexedDB blob cache (with 7-day TTL)
 * 3) Authenticated short-lived presigned Cloudflare R2 GET URL (`GET /api/assets/:id/url`),
 *    reused within the active session and NEVER persisted to permanent storage
 */
export async function resolveStudyImageUrl(
  userId: string,
  imageId: string
): Promise<ResolvedStudyImage | null> {
  if (!userId || !imageId) return null;
  const key = makeUrlKey(userId, imageId);

  const inMemory = activeObjectUrls.get(key);
  if (inMemory) return inMemory;

  const existingPromise = inFlightResolutions.get(key);
  if (existingPromise) return existingPromise;

  const promise = (async (): Promise<ResolvedStudyImage | null> => {
    await ensureImageCacheScopeForUser(userId);

    const cached = await getCachedImageBlob(userId, imageId);
    if (cached) {
      const url = URL.createObjectURL(cached.blob);
      const resolved: ResolvedStudyImage = {
        url,
        width: cached.width,
        height: cached.height,
      };
      activeObjectUrls.set(key, resolved);
      return resolved;
    }

    if (isNetworkUnreachable()) return null;

    let signed = await getSessionSignedDownloadUrl(userId, imageId, false);
    if (!signed) return null;

    let downloadRes = await fetch(signed.url, { mode: "cors" });

    // If a cached in-session signed URL expired right before fetch, refresh once
    if (downloadRes.status === 403) {
      signed = await getSessionSignedDownloadUrl(userId, imageId, true);
      if (!signed) return null;
      downloadRes = await fetch(signed.url, { mode: "cors" });
    }

    if (!downloadRes.ok) return null;

    const blob = await downloadRes.blob();
    if (blob.size <= 0) return null;

    await setCachedImageBlob(userId, {
      imageId,
      mimeType: signed.mimeType || blob.type || "image/webp",
      byteSize: blob.size || signed.sizeBytes,
      width: signed.width,
      height: signed.height,
      blob,
    });

    const url = URL.createObjectURL(blob);
    const resolved: ResolvedStudyImage = {
      url,
      width: signed.width,
      height: signed.height,
    };
    activeObjectUrls.set(key, resolved);
    return resolved;
  })().finally(() => {
    inFlightResolutions.delete(key);
  });

  inFlightResolutions.set(key, promise);
  return promise;
}

export async function evictLocalStudyImage(
  userId: string,
  imageId: string
): Promise<void> {
  revokeStudyImageObjectUrl(userId, imageId);
  await deleteCachedImageBlob(userId, imageId);
}

/**
 * Saves an image on this device for offline use. False when it could not be
 * saved but may be later; an image that no longer exists counts as done.
 */
export async function downloadStudyImage(
  userId: string,
  imageId: string
): Promise<boolean> {
  if (await getCachedImageBlob(userId, imageId)) return true;
  if ((await resolveStudyImageUrl(userId, imageId)) !== null) return true;
  return missingImages.has(makeUrlKey(userId, imageId));
}
