import type { User } from "@supabase/supabase-js";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  isAdminUser,
  isUserEmailVerified,
  isUserSuspended,
} from "@/lib/supabase/auth-helpers";
import { hasSupabaseSecretKey } from "@/lib/supabase/env";

export type AdminAccountStatus = "active" | "unverified" | "suspended";

export interface AdminUserRow {
  id: string;
  email: string;
  createdAt: string;
  status: AdminAccountStatus;
  isAdmin: boolean;
}

export interface AdminUserStats {
  totalUsers: number;
  activeUsers: number;
  unverifiedUsers: number;
  suspendedUsers: number;
}

export type AdminUserStatsResult =
  | { configured: true; error: null; stats: AdminUserStats }
  | { configured: false; error: string; stats: null }
  | { configured: true; error: string; stats: null };

export interface PaginatedAdminUsers {
  users: AdminUserRow[];
  totalFiltered: number;
  totalAll: number;
  page: number;
  perPage: number;
  totalPages: number;
}

export type AdminUsersListResult =
  | { configured: true; error: null; data: PaginatedAdminUsers }
  | { configured: false; error: string; data: null }
  | { configured: true; error: string; data: null };

const MAX_ADMIN_PAGES = 10;
const FETCH_BATCH_SIZE = 500;

export function deriveAdminAccountStatus(
  user: Pick<User, "email_confirmed_at" | "app_metadata"> & {
    banned_until?: string | null;
  }
): AdminAccountStatus {
  if (isUserSuspended(user)) return "suspended";
  if (!isUserEmailVerified(user)) return "unverified";
  return "active";
}

function toAdminUserRow(user: User): AdminUserRow {
  return {
    id: user.id,
    email: user.email ?? "(no email)",
    createdAt: user.created_at,
    status: deriveAdminAccountStatus(user),
    isAdmin: isAdminUser(user),
  };
}

async function fetchAuthUsers(): Promise<{
  users: AdminUserRow[];
  error: string | null;
}> {
  const adminClient = createAdminSupabaseClient();
  const collected: AdminUserRow[] = [];

  for (let page = 1; page <= MAX_ADMIN_PAGES; page += 1) {
    const { data, error } = await adminClient.auth.admin.listUsers({
      page,
      perPage: FETCH_BATCH_SIZE,
    });

    if (error) {
      return { users: [], error: error.message };
    }

    const batch = data.users ?? [];
    for (const user of batch) {
      collected.push(toAdminUserRow(user));
    }

    if (batch.length < FETCH_BATCH_SIZE) {
      break;
    }
  }

  // Sort newest registered first for predictable admin scanning
  collected.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  return { users: collected, error: null };
}

export async function getAdminUserStats(): Promise<AdminUserStatsResult> {
  if (!hasSupabaseSecretKey()) {
    return {
      configured: false,
      error:
        "Add SUPABASE_SECRET_KEY to .env.local (from Supabase Dashboard → Project Settings → API Keys) to enable server-side user management.",
      stats: null,
    };
  }

  const { users, error } = await fetchAuthUsers();
  if (error) {
    return { configured: true, error, stats: null };
  }

  let activeUsers = 0;
  let unverifiedUsers = 0;
  let suspendedUsers = 0;

  for (const user of users) {
    if (user.status === "active") activeUsers += 1;
    else if (user.status === "unverified") unverifiedUsers += 1;
    else if (user.status === "suspended") suspendedUsers += 1;
  }

  return {
    configured: true,
    error: null,
    stats: {
      totalUsers: users.length,
      activeUsers,
      unverifiedUsers,
      suspendedUsers,
    },
  };
}

export async function listAdminUsers(options: {
  search?: string;
  page?: number;
  perPage?: number;
}): Promise<AdminUsersListResult> {
  if (!hasSupabaseSecretKey()) {
    return {
      configured: false,
      error:
        "Add SUPABASE_SECRET_KEY to .env.local (from Supabase Dashboard → Project Settings → API Keys) to enable server-side user management.",
      data: null,
    };
  }

  const { users, error } = await fetchAuthUsers();
  if (error) {
    return { configured: true, error, data: null };
  }

  const query = (options.search ?? "").trim().toLowerCase();
  const filtered = query
    ? users.filter((u) => u.email.toLowerCase().includes(query))
    : users;

  const perPage = Math.max(1, Math.min(50, options.perPage ?? 20));
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const page = Math.max(1, Math.min(totalPages, options.page ?? 1));
  const start = (page - 1) * perPage;

  return {
    configured: true,
    error: null,
    data: {
      users: filtered.slice(start, start + perPage),
      totalFiltered: filtered.length,
      totalAll: users.length,
      page,
      perPage,
      totalPages,
    },
  };
}
