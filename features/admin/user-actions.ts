"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { requireAdminUser } from "@/lib/supabase/auth";
import { hasSupabaseSecretKey } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { deleteAllUserR2Objects } from "@/lib/r2/client";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";

export interface AdminActionResult {
  ok: boolean;
  error?: string;
  message?: string;
}

const uuidSchema = z.string().uuid("Invalid account identifier.");

function getMissingKeyError(): AdminActionResult {
  return {
    ok: false,
    error:
      "Server-side user management requires SUPABASE_SECRET_KEY in your environment configuration.",
  };
}

export async function suspendUserAction(
  targetUserId: string
): Promise<AdminActionResult> {
  const parsedId = uuidSchema.safeParse(targetUserId);
  if (!parsedId.success) {
    return { ok: false, error: "Invalid account identifier." };
  }

  let admin: { userId: string; email: string | null };
  try {
    admin = await requireAdminUser();
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Administrator access required.",
    };
  }

  if (parsedId.data === admin.userId) {
    return {
      ok: false,
      error: "You cannot suspend your own administrator account.",
    };
  }

  if (!hasSupabaseSecretKey()) {
    return getMissingKeyError();
  }

  const adminClient = createAdminSupabaseClient();
  const { data: existing, error: fetchError } =
    await adminClient.auth.admin.getUserById(parsedId.data);

  if (fetchError || !existing.user) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(fetchError?.message, "Account not found."),
    };
  }

  const nextAppMetadata: Record<string, unknown> = {
    ...(existing.user.app_metadata ?? {}),
    suspended: true,
  };

  const { error: updateError } = await adminClient.auth.admin.updateUserById(
    parsedId.data,
    {
      ban_duration: "876000h",
      app_metadata: nextAppMetadata,
    }
  );

  if (updateError) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(
        updateError.message,
        "Unable to update account status."
      ),
    };
  }

  revalidatePath("/admin");
  revalidatePath("/admin/users");
  return {
    ok: true,
    message: `Suspended ${existing.user.email ?? "account"}. Access is revoked immediately.`,
  };
}

export async function reactivateUserAction(
  targetUserId: string
): Promise<AdminActionResult> {
  const parsedId = uuidSchema.safeParse(targetUserId);
  if (!parsedId.success) {
    return { ok: false, error: "Invalid account identifier." };
  }

  try {
    await requireAdminUser();
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Administrator access required.",
    };
  }

  if (!hasSupabaseSecretKey()) {
    return getMissingKeyError();
  }

  const adminClient = createAdminSupabaseClient();
  const { data: existing, error: fetchError } =
    await adminClient.auth.admin.getUserById(parsedId.data);

  if (fetchError || !existing.user) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(fetchError?.message, "Account not found."),
    };
  }

  const nextAppMetadata: Record<string, unknown> = {
    ...(existing.user.app_metadata ?? {}),
    suspended: false,
  };

  const { error: updateError } = await adminClient.auth.admin.updateUserById(
    parsedId.data,
    {
      ban_duration: "none",
      app_metadata: nextAppMetadata,
    }
  );

  if (updateError) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(
        updateError.message,
        "Unable to update account status."
      ),
    };
  }

  revalidatePath("/admin");
  revalidatePath("/admin/users");
  return {
    ok: true,
    message: `Reactivated ${existing.user.email ?? "account"}.`,
  };
}

export async function deleteUserAction(
  targetUserId: string
): Promise<AdminActionResult> {
  const parsedId = uuidSchema.safeParse(targetUserId);
  if (!parsedId.success) {
    return { ok: false, error: "Invalid account identifier." };
  }

  let admin: { userId: string; email: string | null };
  try {
    admin = await requireAdminUser();
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Administrator access required.",
    };
  }

  if (parsedId.data === admin.userId) {
    return {
      ok: false,
      error: "You cannot delete your own administrator account.",
    };
  }

  if (!hasSupabaseSecretKey()) {
    return getMissingKeyError();
  }

  const adminClient = createAdminSupabaseClient();
  const { data: existing, error: fetchError } =
    await adminClient.auth.admin.getUserById(parsedId.data);

  if (fetchError || !existing.user) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(fetchError?.message, "Account not found."),
    };
  }

  // Clean up all private files belonging to the user in Cloudflare R2
  // (`users/{userId}/`) before deleting the auth account (DB rows cascade automatically).
  try {
    await deleteAllUserR2Objects(parsedId.data);
  } catch {
    // Proceed with legacy cleanup & account deletion even if R2 prefix is empty
  }

  // Also remove any pre-migration legacy files in Supabase Storage (`study-images`)
  try {
    let offset = 0;
    const limit = 100;
    for (let page = 0; page < 20; page += 1) {
      const { data: objects } = await adminClient.storage
        .from("study-images")
        .list(parsedId.data, { limit, offset });
      if (!objects || objects.length === 0) break;
      const paths = objects
        .filter((obj) => Boolean(obj.name))
        .map((obj) => `${parsedId.data}/${obj.name}`);
      if (paths.length > 0) {
        await adminClient.storage.from("study-images").remove(paths);
      }
      if (objects.length < limit) break;
      offset += limit;
    }
  } catch {
    // Proceed with account deletion even if legacy storage bucket is empty
  }

  const { error: deleteError } = await adminClient.auth.admin.deleteUser(
    parsedId.data,
    false
  );

  if (deleteError) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(
        deleteError.message,
        "Unable to delete user account."
      ),
    };
  }

  revalidatePath("/admin");
  revalidatePath("/admin/users");
  return {
    ok: true,
    message: `Permanently deleted ${existing.user.email ?? "account"} and its associated study data.`,
  };
}

export async function adminSignOutAction(): Promise<void> {
  const supabase = await createServerSupabaseClient();
  await supabase.auth.signOut();
  redirect("/login");
}
