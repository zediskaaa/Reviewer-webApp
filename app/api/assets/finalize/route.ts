import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  DEFAULT_MAX_STORED_IMAGE_BYTES,
  HIGH_DETAIL_MAX_STORED_IMAGE_BYTES,
  formatBytes,
  getGlobalStorageSoftLimitBytes,
  getUserImageQuotaBytes,
} from "@/lib/images/config";
import { isOwnedR2ObjectKey, isR2Configured } from "@/lib/r2/config";
import {
  deleteR2Object,
  verifyUploadedR2ImageObject,
} from "@/lib/r2/client";
import { checkAssetEndpointRateLimit } from "@/lib/r2/rate-limit";
import { jsonNoStore, requireApiVerifiedUser } from "@/lib/r2/route-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const finalizeSchema = z.object({
  assetId: z.string().uuid("Invalid asset ID."),
  highDetail: z.boolean().optional().default(false),
});

export async function POST(request: Request) {
  const auth = await requireApiVerifiedUser();
  if (!auth.ok) return auth.response;

  const rate = checkAssetEndpointRateLimit({
    scope: "finalize",
    userId: auth.userId,
    maxRequests: 40,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return jsonNoStore(
      {
        error: `Too many upload confirmation requests. Please retry in ${rate.retryAfterSeconds}s.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = finalizeSchema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore(
      { error: parsed.error.issues[0]?.message ?? "Invalid asset ID." },
      { status: 400 }
    );
  }

  const { assetId, highDetail } = parsed.data;
  const supabase = await createServerSupabaseClient();

  const { data: row, error: lookupError } = await supabase
    .from("media_assets")
    .select(
      "id, user_id, object_key, storage_provider, mime_type, size_bytes, width, height, alt_text, status, created_at"
    )
    .eq("id", assetId)
    .eq("user_id", auth.userId)
    .maybeSingle();

  if (lookupError || !row) {
    return jsonNoStore(
      { error: "Upload reservation not found." },
      { status: 404 }
    );
  }

  if (row.status === "ready") {
    return jsonNoStore({
      asset: {
        id: row.id as string,
        mimeType: row.mime_type as string,
        sizeBytes: Number(row.size_bytes),
        width: Number(row.width ?? 0),
        height: Number(row.height ?? 0),
        altText: (row.alt_text as string | null) ?? null,
        createdAt: row.created_at as string,
      },
    });
  }

  if (row.status !== "pending") {
    return jsonNoStore(
      { error: "Upload reservation has expired or already failed. Please retry." },
      { status: 409 }
    );
  }

  if (
    row.storage_provider !== "r2" ||
    !isOwnedR2ObjectKey(auth.userId, String(row.object_key))
  ) {
    return jsonNoStore(
      { error: "Storage key ownership mismatch." },
      { status: 403 }
    );
  }

  if (!isR2Configured()) {
    return jsonNoStore(
      { error: "Cloudflare R2 storage is not configured on the server." },
      { status: 503 }
    );
  }

  const objectKey = String(row.object_key);
  let verified;
  try {
    verified = await verifyUploadedR2ImageObject(objectKey);
  } catch (err) {
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Storage verification failed: ${err.message}`
            : "Could not verify uploaded file in Cloudflare R2.",
      },
      { status: 502 }
    );
  }

  if (!verified.exists) {
    await supabase.rpc("fail_media_asset_upload", { p_id: assetId });
    return jsonNoStore(
      {
        error:
          "Uploaded image did not arrive in storage. Please retry the upload.",
      },
      { status: 400 }
    );
  }

  const maxAllowedBytes = highDetail
    ? HIGH_DETAIL_MAX_STORED_IMAGE_BYTES
    : DEFAULT_MAX_STORED_IMAGE_BYTES;

  if (
    verified.actualSizeBytes <= 0 ||
    verified.actualSizeBytes > maxAllowedBytes ||
    !verified.detectedMimeType
  ) {
    await deleteR2Object(objectKey).catch(() => undefined);
    await supabase.rpc("fail_media_asset_upload", { p_id: assetId });
    return jsonNoStore(
      {
        error: !verified.detectedMimeType
          ? "Uploaded file is not a valid JPEG, PNG, or WebP image and was discarded."
          : `Uploaded file (${formatBytes(verified.actualSizeBytes)}) exceeds the ${formatBytes(maxAllowedBytes)} limit and was discarded.`,
      },
      { status: 400 }
    );
  }

  const userQuotaBytes = getUserImageQuotaBytes();
  const globalSoftLimitBytes = getGlobalStorageSoftLimitBytes();

  const { data: finalized, error: finalizeError } = await supabase.rpc(
    "finalize_media_asset_upload",
    {
      p_id: assetId,
      p_actual_size_bytes: verified.actualSizeBytes,
      p_actual_mime_type: verified.detectedMimeType,
      p_user_quota_bytes: userQuotaBytes,
      p_global_soft_limit_bytes: globalSoftLimitBytes,
    }
  );

  if (finalizeError) {
    await deleteR2Object(objectKey).catch(() => undefined);
    await supabase.rpc("fail_media_asset_upload", { p_id: assetId });

    if (finalizeError.code === "P0001") {
      return jsonNoStore(
        {
          error: `Storage quota (${formatBytes(userQuotaBytes)}) would be exceeded by this upload.`,
        },
        { status: 413 }
      );
    }
    if (finalizeError.code === "P0002") {
      return jsonNoStore(
        { error: "Application storage capacity limit reached." },
        { status: 507 }
      );
    }
    return jsonNoStore(
      { error: finalizeError.message || "Could not finalize image upload." },
      { status: 400 }
    );
  }

  const record = Array.isArray(finalized) ? finalized[0] : finalized;
  return jsonNoStore({
    asset: {
      id: (record?.id as string | undefined) ?? assetId,
      mimeType:
        (record?.mime_type as string | undefined) ?? verified.detectedMimeType,
      sizeBytes: Number(record?.size_bytes ?? verified.actualSizeBytes),
      width: Number(record?.width ?? row.width ?? 0),
      height: Number(record?.height ?? row.height ?? 0),
      altText: (record?.alt_text as string | null | undefined) ?? null,
      createdAt:
        (record?.created_at as string | undefined) ??
        (row.created_at as string),
    },
  });
}
