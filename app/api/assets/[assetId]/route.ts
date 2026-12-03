import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isOwnedR2ObjectKey, isR2Configured } from "@/lib/r2/config";
import { deleteR2Object } from "@/lib/r2/client";
import { jsonNoStore, requireApiVerifiedUser } from "@/lib/r2/route-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ assetId: string }> }
) {
  const auth = await requireApiVerifiedUser();
  if (!auth.ok) return auth.response;

  const { assetId } = await context.params;
  if (!uuidSchema.safeParse(assetId).success) {
    return jsonNoStore({ error: "Invalid asset ID." }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: row, error: fetchError } = await supabase
    .from("media_assets")
    .select("id, object_key, storage_provider, size_bytes, status")
    .eq("id", assetId)
    .eq("user_id", auth.userId)
    .maybeSingle();

  if (fetchError || !row) {
    return jsonNoStore({ error: "Image not found." }, { status: 404 });
  }

  const { data: refCountRaw, error: refError } = await supabase.rpc(
    "count_my_asset_references",
    { p_asset_id: assetId }
  );

  if (refError) {
    return jsonNoStore(
      { error: "Could not verify image references before deletion." },
      { status: 500 }
    );
  }

  const refCount = Number(refCountRaw ?? 0);
  if (refCount > 0) {
    return jsonNoStore(
      {
        error: `This image is still used in ${refCount} study ${refCount === 1 ? "item" : "items"}. Remove it from those items before deleting.`,
      },
      { status: 409 }
    );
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
      await deleteR2Object(objectKey);
    } catch (err) {
      return jsonNoStore(
        {
          error:
            err instanceof Error
              ? `Could not delete image from Cloudflare R2: ${err.message}`
              : "Could not delete image from storage.",
        },
        { status: 502 }
      );
    }
  } else if (objectKey.startsWith(`${auth.userId}/`)) {
    await supabase.storage.from("study-images").remove([objectKey]);
  }

  const { error: deleteError } = await supabase.rpc(
    "delete_media_asset_record",
    { p_id: assetId }
  );
  if (deleteError) {
    return jsonNoStore(
      { error: "Failed to remove image metadata record." },
      { status: 500 }
    );
  }

  return jsonNoStore({
    ok: true,
    deletedId: assetId,
    freedBytes: Number(row.size_bytes ?? 0),
  });
}
