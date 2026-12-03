"use client";

import { createClient } from "@/lib/supabase/client";
import {
  MIME_TO_EXTENSION,
  formatBytes,
  getUserImageQuotaBytes,
} from "@/lib/images/config";
import { compressStudyImage } from "@/lib/images/compress";
import {
  deleteCachedImageBlob,
  ensureImageCacheScopeForUser,
  getCachedImageBlob,
  setCachedImageBlob,
} from "@/lib/cache/image-cache";

export const STUDY_IMAGES_BUCKET = "study-images";

export interface UploadedStudyImage {
  imageId: string;
  storagePath: string;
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

// In-memory ObjectURL pool scoped by `${userId}:${imageId}`
const activeObjectUrls = new Map<string, ResolvedStudyImage>();
const inFlightResolutions = new Map<string, Promise<ResolvedStudyImage | null>>();

function makeUrlKey(userId: string, imageId: string): string {
  return `${userId}:${imageId}`;
}

export function revokeStudyImageObjectUrl(userId: string, imageId: string): void {
  const key = makeUrlKey(userId, imageId);
  const existing = activeObjectUrls.get(key);
  if (existing) {
    URL.revokeObjectURL(existing.url);
    activeObjectUrls.delete(key);
  }
}

export function revokeAllStudyImageObjectUrls(): void {
  for (const entry of activeObjectUrls.values()) {
    URL.revokeObjectURL(entry.url);
  }
  activeObjectUrls.clear();
  inFlightResolutions.clear();
}

export interface UploadStudyImageOptions {
  highDetail?: boolean;
  altText?: string;
  onProgress?: (percent: number) => void;
}

/**
 * Compresses an image client-side, deduplicates identical uploads via SHA-256,
 * uploads to the private `study-images` bucket under `${userId}/${imageId}.${ext}`,
 * registers metadata with concurrency-safe 5 MB quota enforcement, and automatically
 * cleans up the Storage blob if registration fails.
 */
export async function uploadStudyImage(
  userId: string,
  file: File | Blob,
  options: UploadStudyImageOptions = {}
): Promise<UploadedStudyImage> {
  const { highDetail = false, altText, onProgress } = options;
  await ensureImageCacheScopeForUser(userId);

  onProgress?.(10);
  const compressed = await compressStudyImage(file, { highDetail });
  onProgress?.(35);

  const supabase = createClient();

  // Deduplication check: if this user already uploaded the exact same compressed image, reuse it!
  if (compressed.sha256) {
    const { data: existing } = await supabase
      .from("study_images")
      .select("id, storage_path, width, height, byte_size")
      .eq("user_id", userId)
      .eq("sha256", compressed.sha256)
      .limit(1)
      .maybeSingle();

    if (existing) {
      await setCachedImageBlob(userId, {
        imageId: existing.id,
        storagePath: existing.storage_path,
        mimeType: compressed.mimeType,
        byteSize: existing.byte_size,
        width: existing.width,
        height: existing.height,
        blob: compressed.blob,
      });

      const key = makeUrlKey(userId, existing.id);
      if (!activeObjectUrls.has(key)) {
        activeObjectUrls.set(key, {
          url: URL.createObjectURL(compressed.blob),
          width: existing.width,
          height: existing.height,
        });
      }

      onProgress?.(100);
      return {
        imageId: existing.id,
        storagePath: existing.storage_path,
        width: existing.width,
        height: existing.height,
        byteSize: existing.byte_size,
        originalByteSize: compressed.originalByteSize,
        deduplicated: true,
      };
    }
  }

  const imageId = crypto.randomUUID();
  const ext = MIME_TO_EXTENSION[compressed.mimeType];
  const storagePath = `${userId}/${imageId}.${ext}`;

  onProgress?.(50);

  const { error: uploadError } = await supabase.storage
    .from(STUDY_IMAGES_BUCKET)
    .upload(storagePath, compressed.blob, {
      contentType: compressed.mimeType,
      cacheControl: "31536000",
      upsert: false,
    });

  if (uploadError) {
    throw new Error(
      uploadError.message.toLowerCase().includes("payload") ||
        uploadError.message.toLowerCase().includes("size")
        ? "Image exceeds the allowed upload size."
        : "Unable to upload image. Please check your connection and try again."
    );
  }

  onProgress?.(80);

  const quotaBytes = getUserImageQuotaBytes();
  const { error: registerError } = await supabase.rpc("register_study_image", {
    p_id: imageId,
    p_storage_path: storagePath,
    p_mime_type: compressed.mimeType,
    p_byte_size: compressed.byteSize,
    p_width: compressed.width,
    p_height: compressed.height,
    p_sha256: compressed.sha256,
    p_alt_text: altText?.trim().slice(0, 300) || null,
    p_quota_bytes: quotaBytes,
  });

  if (registerError) {
    // Immediate cleanup of uploaded Storage object when quota/metadata registration fails
    await supabase.storage.from(STUDY_IMAGES_BUCKET).remove([storagePath]);

    if (registerError.message.toLowerCase().includes("quota")) {
      throw new Error(
        `Storage limit reached (${formatBytes(
          quotaBytes
        )} per account). Remove unused images in Settings to free space.`
      );
    }
    throw new Error("Could not register uploaded image. Please try again.");
  }

  // Prime local cache & ObjectURL so the newly uploaded image renders with zero egress
  await setCachedImageBlob(userId, {
    imageId,
    storagePath,
    mimeType: compressed.mimeType,
    byteSize: compressed.byteSize,
    width: compressed.width,
    height: compressed.height,
    blob: compressed.blob,
  });

  const url = URL.createObjectURL(compressed.blob);
  activeObjectUrls.set(makeUrlKey(userId, imageId), {
    url,
    width: compressed.width,
    height: compressed.height,
  });

  onProgress?.(100);

  return {
    imageId,
    storagePath,
    width: compressed.width,
    height: compressed.height,
    byteSize: compressed.byteSize,
    originalByteSize: compressed.originalByteSize,
    deduplicated: false,
  };
}

/**
 * Resolves a private study image by UUID using:
 * 1) In-memory ObjectURL cache
 * 2) User-scoped bounded IndexedDB blob cache
 * 3) Authenticated private Storage download (NEVER persists expiring signed URLs)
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

    const supabase = createClient();
    const { data: meta, error: metaError } = await supabase
      .from("study_images")
      .select("storage_path, mime_type, byte_size, width, height")
      .eq("id", imageId)
      .eq("user_id", userId)
      .maybeSingle();

    if (metaError || !meta) return null;

    const { data: blob, error: dlError } = await supabase.storage
      .from(STUDY_IMAGES_BUCKET)
      .download(meta.storage_path);

    if (dlError || !blob) return null;

    await setCachedImageBlob(userId, {
      imageId,
      storagePath: meta.storage_path,
      mimeType: meta.mime_type,
      byteSize: meta.byte_size,
      width: meta.width,
      height: meta.height,
      blob,
    });

    const url = URL.createObjectURL(blob);
    const resolved: ResolvedStudyImage = {
      url,
      width: meta.width,
      height: meta.height,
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
