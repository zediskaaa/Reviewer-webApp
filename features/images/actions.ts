"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireVerifiedUser } from "@/lib/supabase/auth";
import { getUserImageQuotaBytes } from "@/lib/images/config";
import { uuidSchema } from "@/lib/validation/schemas";
import type { StudyImageRow } from "@/types/database";

const STUDY_IMAGES_BUCKET = "study-images";

export interface ImageActionResult<T = undefined> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface StorageUsageSummary {
  usedBytes: number;
  quotaBytes: number;
  imageCount: number;
}

export async function getMyStorageUsageAction(): Promise<
  ImageActionResult<StorageUsageSummary>
> {
  try {
    await requireVerifiedUser();
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Authentication required.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("get_my_storage_usage");
  if (error) {
    return { ok: false, error: "Could not load storage usage." };
  }

  const row = Array.isArray(data) ? data[0] : null;
  return {
    ok: true,
    data: {
      usedBytes: Number(row?.used_bytes ?? 0),
      imageCount: Number(row?.image_count ?? 0),
      quotaBytes: getUserImageQuotaBytes(),
    },
  };
}

export async function listMyStudyImagesAction(): Promise<
  ImageActionResult<{
    images: StudyImageRow[];
    usage: StorageUsageSummary;
  }>
> {
  let userId: string;
  try {
    const auth = await requireVerifiedUser();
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
      .from("study_images")
      .select(
        "id, user_id, storage_path, mime_type, byte_size, width, height, sha256, alt_text, created_at"
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.rpc("get_my_storage_usage"),
  ]);

  if (imagesRes.error) {
    return { ok: false, error: "Could not load your uploaded images." };
  }

  const usageRow = Array.isArray(usageRes.data) ? usageRes.data[0] : null;

  return {
    ok: true,
    data: {
      images: (imagesRes.data ?? []) as StudyImageRow[],
      usage: {
        usedBytes: Number(usageRow?.used_bytes ?? 0),
        imageCount: Number(usageRow?.image_count ?? 0),
        quotaBytes: getUserImageQuotaBytes(),
      },
    },
  };
}

/**
 * Deletes an uploaded image only when it is NOT referenced by any reviewer,
 * flashcard, or question owned by the user.
 */
export async function deleteStudyImageAction(
  imageId: string
): Promise<ImageActionResult<{ deletedId: string; freedBytes: number }>> {
  let userId: string;
  try {
    const auth = await requireVerifiedUser();
    userId = auth.userId;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Authentication required.",
    };
  }

  const parsedId = uuidSchema.safeParse(imageId);
  if (!parsedId.success) {
    return { ok: false, error: "Invalid image identifier." };
  }

  const supabase = await createServerSupabaseClient();
  const { data: row, error: fetchError } = await supabase
    .from("study_images")
    .select("id, storage_path, byte_size")
    .eq("id", parsedId.data)
    .eq("user_id", userId)
    .maybeSingle();

  if (fetchError || !row) {
    return { ok: false, error: "Image not found." };
  }

  const { data: refCount, error: refError } = await supabase.rpc(
    "count_my_image_references",
    { p_image_id: parsedId.data }
  );

  if (refError) {
    return { ok: false, error: "Could not check image references." };
  }

  if (Number(refCount ?? 0) > 0) {
    return {
      ok: false,
      error: `This image is still used in ${refCount} study item${
        Number(refCount) === 1 ? "" : "s"
      }. Remove it from those items before deleting.`,
    };
  }

  const { error: storageError } = await supabase.storage
    .from(STUDY_IMAGES_BUCKET)
    .remove([row.storage_path]);

  if (storageError) {
    return {
      ok: false,
      error: "Could not delete image file from storage. Please try again.",
    };
  }

  const { error: deleteError } = await supabase
    .from("study_images")
    .delete()
    .eq("id", parsedId.data)
    .eq("user_id", userId);

  if (deleteError) {
    return { ok: false, error: "Could not delete image record." };
  }

  revalidatePath("/settings");
  return {
    ok: true,
    data: { deletedId: row.id, freedBytes: row.byte_size },
  };
}

/**
 * Finds and removes unreferenced (orphaned) images belonging to the current user
 * that are older than `graceMinutes` so active unsaved drafts aren't disturbed.
 */
export async function cleanupOrphanedImagesAction(
  graceMinutes = 10
): Promise<ImageActionResult<{ removedCount: number; freedBytes: number }>> {
  let userId: string;
  try {
    const auth = await requireVerifiedUser();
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
    "get_my_unreferenced_images",
    { p_grace_minutes: safeGrace }
  );

  if (rpcError) {
    return { ok: false, error: "Could not scan for unused images." };
  }

  const items = Array.isArray(orphans)
    ? (orphans as Array<{ id: string; storage_path: string; byte_size: number }>)
    : [];

  if (items.length === 0) {
    return { ok: true, data: { removedCount: 0, freedBytes: 0 } };
  }

  const paths = items.map((i) => i.storage_path);
  const { error: storageError } = await supabase.storage
    .from(STUDY_IMAGES_BUCKET)
    .remove(paths);

  if (storageError) {
    return {
      ok: false,
      error: "Could not remove unused image files from storage.",
    };
  }

  const ids = items.map((i) => i.id);
  const { error: dbError } = await supabase
    .from("study_images")
    .delete()
    .eq("user_id", userId)
    .in("id", ids);

  if (dbError) {
    return { ok: false, error: "Could not clean up image metadata." };
  }

  const freedBytes = items.reduce((sum, i) => sum + Number(i.byte_size || 0), 0);
  revalidatePath("/settings");

  return {
    ok: true,
    data: { removedCount: items.length, freedBytes },
  };
}
