"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireWorkspaceUser } from "@/lib/supabase/auth";
import { getUserImageQuotaBytes } from "@/lib/images/config";
import { isOwnedR2ObjectKey, isR2Configured } from "@/lib/r2/config";
import { deleteR2Object, deleteR2Objects } from "@/lib/r2/client";
import { uuidSchema } from "@/lib/validation/schemas";
import type { MediaStorageProvider } from "@/types/database";

const LEGACY_SUPABASE_BUCKET = "study-images";

export interface ImageActionResult<T = undefined> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface StorageUsageSummary {
  usedBytes: number;
  pendingBytes: number;
  quotaBytes: number;
  imageCount: number;
}

export interface LibraryMediaAsset {
  id: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  sizeBytes: number;
  width: number;
  height: number;
  altText: string | null;
  originalFilename: string | null;
  storageProvider: MediaStorageProvider;
  createdAt: string;
}

export async function getMyStorageUsageAction(): Promise<
  ImageActionResult<StorageUsageSummary>
> {
  try {
    await requireWorkspaceUser();
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Authentication required.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("get_my_media_storage_usage");
  if (error) {
    return { ok: false, error: "Could not load storage usage." };
  }

  const row = Array.isArray(data) ? data[0] : null;
  return {
    ok: true,
    data: {
      usedBytes: Number(row?.used_bytes ?? 0),
      pendingBytes: Number(row?.pending_bytes ?? 0),
      imageCount: Number(row?.asset_count ?? 0),
      quotaBytes: getUserImageQuotaBytes(),
    },
  };
}

export async function listMyStudyImagesAction(): Promise<
  ImageActionResult<{
    images: LibraryMediaAsset[];
    usage: StorageUsageSummary;
  }>
> {
  let userId: string;
  try {
    const auth = await requireWorkspaceUser();
    userId = auth.userId;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Authentication required.",
    };
  }

  const supabase = await createServerSupabaseClient();

  const [imagesRes, usageRes] = await Promise.all([
    supabase
      .from("media_assets")
      .select(
        "id, mime_type, size_bytes, width, height, alt_text, original_filename, storage_provider, created_at"
      )
      .eq("user_id", userId)
      .eq("status", "ready")
      .eq("asset_kind", "image")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.rpc("get_my_media_storage_usage"),
  ]);

  if (imagesRes.error) {
    return { ok: false, error: "Could not load your uploaded images." };
  }

  const usageRow = Array.isArray(usageRes.data) ? usageRes.data[0] : null;
  const images: LibraryMediaAsset[] = (imagesRes.data ?? []).map((row) => ({
    id: String(row.id),
    mimeType: row.mime_type as LibraryMediaAsset["mimeType"],
    sizeBytes: Number(row.size_bytes ?? 0),
    width: Number(row.width ?? 0),
    height: Number(row.height ?? 0),
    altText: (row.alt_text as string | null) ?? null,
    originalFilename: (row.original_filename as string | null) ?? null,
    storageProvider: (row.storage_provider as MediaStorageProvider) ?? "r2",
    createdAt: String(row.created_at),
  }));

  return {
    ok: true,
    data: {
      images,
      usage: {
        usedBytes: Number(usageRow?.used_bytes ?? 0),
        pendingBytes: Number(usageRow?.pending_bytes ?? 0),
        imageCount: Number(usageRow?.asset_count ?? 0),
        quotaBytes: getUserImageQuotaBytes(),
      },
    },
  };
}

/**
 * Permanently deletes an uploaded asset from Cloudflare R2 (or legacy storage)
 * ONLY when it is NOT referenced by any reviewer, flashcard, or quiz question.
 */
export async function deleteStudyImageAction(
  assetId: string
): Promise<ImageActionResult<{ deletedId: string; freedBytes: number }>> {
  let userId: string;
  try {
    const auth = await requireWorkspaceUser();
    userId = auth.userId;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Authentication required.",
    };
  }

  const parsedId = uuidSchema.safeParse(assetId);
  if (!parsedId.success) {
    return { ok: false, error: "Invalid image identifier." };
  }

  const supabase = await createServerSupabaseClient();
  const { data: row, error: fetchError } = await supabase
    .from("media_assets")
    .select("id, object_key, storage_provider, size_bytes")
    .eq("id", parsedId.data)
    .eq("user_id", userId)
    .maybeSingle();

  if (fetchError || !row) {
    return { ok: false, error: "Image not found." };
  }

  const { data: refCountRaw, error: refError } = await supabase.rpc(
    "count_my_asset_references",
    { p_asset_id: parsedId.data }
  );

  if (refError) {
    return { ok: false, error: "Could not check image references." };
  }

  const refCount = Number(refCountRaw ?? 0);
  if (refCount > 0) {
    return {
      ok: false,
      error: `This image is still used in ${refCount} study item${
        refCount === 1 ? "" : "s"
      }. Remove it from those items before deleting.`,
    };
  }

  const objectKey = String(row.object_key);

  if (row.storage_provider === "r2") {
    if (!isOwnedR2ObjectKey(userId, objectKey)) {
      return { ok: false, error: "Storage ownership check failed." };
    }
    if (!isR2Configured()) {
      return {
        ok: false,
        error: "Cloudflare R2 storage is not configured on the server.",
      };
    }
    try {
      await deleteR2Object(objectKey);
    } catch {
      return {
        ok: false,
        error: "Could not delete image file from Cloudflare R2. Please try again.",
      };
    }
  } else if (objectKey.startsWith(`${userId}/`)) {
    const { error: legacyErr } = await supabase.storage
      .from(LEGACY_SUPABASE_BUCKET)
      .remove([objectKey]);
    if (legacyErr) {
      return {
        ok: false,
        error: "Could not delete legacy image file from storage.",
      };
    }
  }

  const { error: deleteError } = await supabase.rpc(
    "delete_media_asset_record",
    { p_id: parsedId.data }
  );

  if (deleteError) {
    return { ok: false, error: "Could not delete image metadata record." };
  }

  revalidatePath("/settings");
  return {
    ok: true,
    data: {
      deletedId: String(row.id),
      freedBytes: Number(row.size_bytes ?? 0),
    },
  };
}

/**
 * Finds and removes unreferenced (orphaned) ready images, expired pending
 * reservations, and failed upload records belonging to the current user.
 * Keeps a grace window on ready images so active unsaved drafts aren't disturbed.
 */
export async function cleanupOrphanedImagesAction(
  graceMinutes = 10
): Promise<ImageActionResult<{ removedCount: number; freedBytes: number }>> {
  let userId: string;
  try {
    const auth = await requireWorkspaceUser();
    userId = auth.userId;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Authentication required.",
    };
  }

  const supabase = await createServerSupabaseClient();

  const safeGrace = Math.max(0, Math.min(1440, Math.floor(graceMinutes)));
  const { data: orphans, error: rpcError } = await supabase.rpc(
    "get_my_unreferenced_assets",
    { p_grace_minutes: safeGrace }
  );

  if (rpcError) {
    return { ok: false, error: "Could not scan for unused images." };
  }

  const items = Array.isArray(orphans)
    ? (orphans as Array<{
        id: string;
        object_key: string;
        storage_provider: MediaStorageProvider;
        size_bytes: number;
        status: string;
      }>)
    : [];

  if (items.length === 0) {
    return { ok: true, data: { removedCount: 0, freedBytes: 0 } };
  }

  const r2Keys = items
    .filter(
      (i) =>
        i.storage_provider === "r2" && isOwnedR2ObjectKey(userId, i.object_key)
    )
    .map((i) => i.object_key);

  const legacyKeys = items
    .filter(
      (i) =>
        i.storage_provider === "supabase_legacy" &&
        i.object_key.startsWith(`${userId}/`)
    )
    .map((i) => i.object_key);

  if (r2Keys.length > 0) {
    if (!isR2Configured()) {
      return {
        ok: false,
        error: "Cloudflare R2 storage is not configured on the server.",
      };
    }
    try {
      await deleteR2Objects(r2Keys);
    } catch {
      return {
        ok: false,
        error: "Could not remove unused image files from Cloudflare R2.",
      };
    }
  }

  if (legacyKeys.length > 0) {
    await supabase.storage.from(LEGACY_SUPABASE_BUCKET).remove(legacyKeys);
  }

  let removedCount = 0;
  let freedBytes = 0;

  for (const item of items) {
    const { error: delErr } = await supabase.rpc("delete_media_asset_record", {
      p_id: item.id,
    });
    if (!delErr) {
      removedCount += 1;
      if (item.status === "ready" || item.status === "pending") {
        freedBytes += Number(item.size_bytes || 0);
      }
    }
  }

  revalidatePath("/settings");

  return {
    ok: true,
    data: { removedCount, freedBytes },
  };
}
