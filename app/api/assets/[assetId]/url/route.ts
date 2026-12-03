import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  R2_DOWNLOAD_URL_TTL_SECONDS,
  isOwnedR2ObjectKey,
  isR2Configured,
} from "@/lib/r2/config";
import { createPresignedR2GetUrl } from "@/lib/r2/client";
import { checkAssetEndpointRateLimit } from "@/lib/r2/rate-limit";
import { jsonNoStore, requireApiVerifiedUser } from "@/lib/r2/route-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ assetId: string }> }
) {
  const auth = await requireApiVerifiedUser();
  if (!auth.ok) return auth.response;

  const rate = checkAssetEndpointRateLimit({
    scope: "download_url",
    userId: auth.userId,
    maxRequests: 240,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return jsonNoStore(
      {
        error: `Too many image requests. Please wait ${rate.retryAfterSeconds}s.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      }
    );
  }

  const { assetId } = await context.params;
  if (!uuidSchema.safeParse(assetId).success) {
    return jsonNoStore({ error: "Invalid asset ID." }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: row, error } = await supabase
    .from("media_assets")
    .select(
      "id, object_key, storage_provider, mime_type, size_bytes, width, height, status"
    )
    .eq("id", assetId)
    .eq("user_id", auth.userId)
    .eq("status", "ready")
    .maybeSingle();

  if (error || !row) {
    return jsonNoStore({ error: "Image not found." }, { status: 404 });
  }

  const objectKey = String(row.object_key);

  if (row.storage_provider === "r2") {
    if (!isOwnedR2ObjectKey(auth.userId, objectKey)) {
      return jsonNoStore({ error: "Access denied." }, { status: 403 });
    }
    if (!isR2Configured()) {
      return jsonNoStore(
        { error: "Cloudflare R2 storage is not configured on the server." },
        { status: 503 }
      );
    }

    try {
      const { downloadUrl, expiresAt } = await createPresignedR2GetUrl({
        objectKey,
        expiresInSeconds: R2_DOWNLOAD_URL_TTL_SECONDS,
      });

      return jsonNoStore({
        url: downloadUrl,
        expiresAt,
        mimeType: row.mime_type as string,
        sizeBytes: Number(row.size_bytes),
        width: row.width !== null ? Number(row.width) : null,
        height: row.height !== null ? Number(row.height) : null,
        storageProvider: "r2" as const,
      });
    } catch (err) {
      return jsonNoStore(
        {
          error:
            err instanceof Error
              ? `Could not sign image download URL: ${err.message}`
              : "Could not generate image URL.",
        },
        { status: 500 }
      );
    }
  }

  // Non-destructive read fallback for pre-migration legacy Supabase Storage images
  if (!objectKey.startsWith(`${auth.userId}/`)) {
    return jsonNoStore({ error: "Access denied." }, { status: 403 });
  }

  const { data: legacySigned, error: legacyError } = await supabase.storage
    .from("study-images")
    .createSignedUrl(objectKey, R2_DOWNLOAD_URL_TTL_SECONDS);

  if (legacyError || !legacySigned?.signedUrl) {
    return jsonNoStore(
      { error: "Legacy image could not be loaded." },
      { status: 404 }
    );
  }

  return jsonNoStore({
    url: legacySigned.signedUrl,
    expiresAt: new Date(
      Date.now() + R2_DOWNLOAD_URL_TTL_SECONDS * 1000
    ).toISOString(),
    mimeType: row.mime_type as string,
    sizeBytes: Number(row.size_bytes),
    width: row.width !== null ? Number(row.width) : null,
    height: row.height !== null ? Number(row.height) : null,
    storageProvider: "supabase_legacy" as const,
  });
}
