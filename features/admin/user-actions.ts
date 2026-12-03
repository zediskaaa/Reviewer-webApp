"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { requireAdminUser } from "@/lib/supabase/auth";
import { hasSupabaseSecretKey } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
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
