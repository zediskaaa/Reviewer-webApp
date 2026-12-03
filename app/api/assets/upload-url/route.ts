import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  DEFAULT_MAX_STORED_IMAGE_BYTES,
  HIGH_DETAIL_MAX_STORED_IMAGE_BYTES,
  MIME_TO_EXTENSION,
  formatBytes,
  getGlobalStorageSoftLimitBytes,
  getUserImageQuotaBytes,
} from "@/lib/images/config";
import {
  R2_PENDING_RESERVATION_MINUTES,
  buildR2ObjectKey,
  isR2Configured,
} from "@/lib/r2/config";
import { createPresignedR2PutUrl } from "@/lib/r2/client";
import { checkAssetEndpointRateLimit } from "@/lib/r2/rate-limit";
import { jsonNoStore, requireApiVerifiedUser } from "@/lib/r2/route-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uploadUrlRequestSchema = z.object({
  mimeType: z.enum(ALLOWED_IMAGE_MIME_TYPES),
  sizeBytes: z.number().int().positive(),
  width: z.number().int().min(1).max(4096),
  height: z.number().int().min(1).max(4096),
  originalFilename: z.string().trim().max(255).optional(),
  sha256: z
    .string()
    .trim()
    .regex(/^[a-f0-9]{16,64}$/i)
    .optional(),
  altText: z.string().trim().max(300).optional(),
  highDetail: z.boolean().optional().default(false),
});

export async function POST(request: Request) {
  const auth = await requireApiVerifiedUser();
  if (!auth.ok) return auth.response;

  const rate = checkAssetEndpointRateLimit({
    scope: "upload_url",
    userId: auth.userId,
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return jsonNoStore(
      {
        error: `Too many upload requests. Please wait ${rate.retryAfterSeconds}s and try again.`,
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

  const parsed = uploadUrlRequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore(
      {
        error:
          parsed.error.issues[0]?.message ?? "Invalid upload metadata payload.",
      },
      { status: 400 }
    );
  }

  const payload = parsed.data;
  const maxAllowedBytes = payload.highDetail
    ? HIGH_DETAIL_MAX_STORED_IMAGE_BYTES
    : DEFAULT_MAX_STORED_IMAGE_BYTES;

  if (payload.sizeBytes > maxAllowedBytes) {
    return jsonNoStore(
      {
        error: `Compressed image (${formatBytes(payload.sizeBytes)}) exceeds the ${formatBytes(maxAllowedBytes)} per-image limit.`,
      },
      { status: 413 }
    );
  }

  const supabase = await createServerSupabaseClient();

  // Deduplicate identical images per user before allocating R2 storage or quota
  if (payload.sha256) {
    const { data: existing } = await supabase
      .from("media_assets")
      .select("id, mime_type, size_bytes, width, height, alt_text, created_at")
      .eq("user_id", auth.userId)
      .eq("sha256", payload.sha256)
      .eq("status", "ready")
      .limit(1)
      .maybeSingle();

    if (existing) {
      return jsonNoStore({
        deduplicated: true,
        asset: {
          id: existing.id as string,
          mimeType: existing.mime_type as string,
          sizeBytes: Number(existing.size_bytes),
          width: Number(existing.width ?? payload.width),
          height: Number(existing.height ?? payload.height),
          altText: (existing.alt_text as string | null) ?? null,
          createdAt: existing.created_at as string,
        },
      });
    }
  }

  if (!isR2Configured()) {
    return jsonNoStore(
      {
        error:
          "Cloudflare R2 storage is not configured on the server yet. Add R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME.",
      },
      { status: 503 }
    );
  }

  const assetId = crypto.randomUUID();
  const extension = MIME_TO_EXTENSION[payload.mimeType];
  const objectKey = buildR2ObjectKey({
    userId: auth.userId,
    assetId,
    kind: "image",
    extension,
  });

  const userQuotaBytes = getUserImageQuotaBytes();
  const globalSoftLimitBytes = getGlobalStorageSoftLimitBytes();

  const { error: reserveError } = await supabase.rpc(
    "reserve_media_asset_upload",
    {
      p_id: assetId,
      p_object_key: objectKey,
      p_asset_kind: "image",
      p_original_filename: payload.originalFilename ?? null,
      p_mime_type: payload.mimeType,
      p_size_bytes: payload.sizeBytes,
      p_width: payload.width,
      p_height: payload.height,
      p_sha256: payload.sha256 ?? null,
      p_alt_text: payload.altText ?? null,
      p_user_quota_bytes: userQuotaBytes,
      p_global_soft_limit_bytes: globalSoftLimitBytes,
      p_reservation_minutes: R2_PENDING_RESERVATION_MINUTES,
    }
  );

  if (reserveError) {
    if (reserveError.code === "P0001") {
      return jsonNoStore(
        {
          error: `You have reached your ${formatBytes(userQuotaBytes)} private image storage limit. Delete unused images in Settings or My Library to free up space.`,
        },
        { status: 413 }
      );
    }
    if (reserveError.code === "P0002") {
      return jsonNoStore(
        {
          error:
            "Application storage capacity limit reached. Please contact the administrator.",
        },
        { status: 507 }
      );
    }
    return jsonNoStore(
      { error: reserveError.message || "Could not reserve upload quota." },
      { status: 400 }
    );
  }

  try {
    const { uploadUrl, expiresAt } = await createPresignedR2PutUrl({
      objectKey,
      contentType: payload.mimeType,
      contentLength: payload.sizeBytes,
    });

    return jsonNoStore({
      deduplicated: false,
      assetId,
      uploadUrl,
      expiresAt,
      requiredHeaders: {
        "Content-Type": payload.mimeType,
      },
    });
  } catch (err) {
    await supabase.rpc("fail_media_asset_upload", { p_id: assetId });
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Could not sign upload URL: ${err.message}`
            : "Could not create a secure upload URL.",
      },
      { status: 500 }
    );
  }
}
