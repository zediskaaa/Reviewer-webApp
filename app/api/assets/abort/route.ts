import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isOwnedR2ObjectKey, isR2Configured } from "@/lib/r2/config";
import { deleteR2Object } from "@/lib/r2/client";
import { jsonNoStore, requireApiVerifiedUser } from "@/lib/r2/route-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const abortSchema = z.object({
  assetId: z.string().uuid("Invalid asset ID."),
});

export async function POST(request: Request) {
  const auth = await requireApiVerifiedUser();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = abortSchema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ error: "Invalid asset ID." }, { status: 400 });
  }

  const { assetId } = parsed.data;
  const supabase = await createServerSupabaseClient();

  const { data: row } = await supabase
    .from("media_assets")
    .select("id, object_key, storage_provider, status")
    .eq("id", assetId)
    .eq("user_id", auth.userId)
    .maybeSingle();

  if (row && row.status === "pending") {
    if (
      row.storage_provider === "r2" &&
      isR2Configured() &&
      isOwnedR2ObjectKey(auth.userId, String(row.object_key))
    ) {
      await deleteR2Object(String(row.object_key)).catch(() => undefined);
    }
    await supabase.rpc("fail_media_asset_upload", { p_id: assetId });
  }

  return jsonNoStore({ ok: true });
}
