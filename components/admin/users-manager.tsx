"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type {
  AdminAccountStatus,
  AdminUserRow,
  PaginatedAdminUsers,
} from "@/lib/supabase/admin-users";
import {
  deleteUserAction,
  reactivateUserAction,
  suspendUserAction,
} from "@/features/admin/user-actions";
import { notifySuccess } from "@/lib/ui/toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { startNavigationProgress } from "@/components/ui/navigation-progress";
import { AddUserSheet } from "@/components/admin/add-user-sheet";
import { PAGE_STACK_CLASS } from "@/components/layout/page-header";
import { cn } from "@/lib/utils";

interface UsersManagerProps {
  initialData: PaginatedAdminUsers;
  initialSearch: string;
  currentAdminId: string;
}

type PendingDialog =
  | { type: "suspend"; user: AdminUserRow }
  | { type: "reactivate"; user: AdminUserRow }
  | { type: "delete"; user: AdminUserRow }
  | null;

const DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
});

function formatRegistrationDate(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "Unknown";
  return DATE_FORMATTER.format(new Date(parsed));
}

function StatusBadge({ status }: { status: AdminAccountStatus }) {
  if (status === "active") {
    return <Badge variant="success">Active</Badge>;
  }
  if (status === "unverified") {
    return <Badge variant="highlight">Unverified</Badge>;
  }
  return <Badge variant="destructive">Suspended</Badge>;
}

export function UsersManager({
  initialData,
  initialSearch,
  currentAdminId,
}: UsersManagerProps) {
  const router = useRouter();
  const [isNavigating, startTransition] = React.useTransition();
  const [searchInput, setSearchInput] = React.useState(initialSearch);
  const [dialog, setDialog] = React.useState<PendingDialog>(null);
  const [addUserOpen, setAddUserOpen] = React.useState(false);

  const navigateWithParams = React.useCallback(
    (nextQuery: string, nextPage: number) => {
      const params = new URLSearchParams();
      const trimmed = nextQuery.trim();
      if (trimmed) params.set("q", trimmed);
      if (nextPage > 1) params.set("page", String(nextPage));
      const qs = params.toString();
      const targetHref = qs ? `/admin/users?${qs}` : "/admin/users";
      if (
        typeof window !== "undefined" &&
        `${window.location.pathname}${window.location.search}` !== targetHref
      ) {
        startNavigationProgress();
      }
      startTransition(() => {
        router.push(targetHref);
      });
    },
    [router]
  );

  const handleSearchSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    navigateWithParams(searchInput, 1);
  };

  const handleClearSearch = () => {
    setSearchInput("");
    navigateWithParams("", 1);
  };

  const handleConfirmAction = async () => {
    if (!dialog) return;

    const result =
      dialog.type === "suspend"
        ? await suspendUserAction(dialog.user.id)
        : dialog.type === "reactivate"
          ? await reactivateUserAction(dialog.user.id)
          : await deleteUserAction(dialog.user.id);

    if (!result.ok) {
      return result;
    }

    notifySuccess(
      dialog.type === "suspend"
        ? "Account suspended"
        : dialog.type === "reactivate"
          ? "Account reactivated"
          : "Account permanently deleted",
      { description: result.message }
    );
    router.refresh();
  };

  const { users, totalFiltered, totalAll, page, totalPages } = initialData;

  return (
    <div className={PAGE_STACK_CLASS}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <form
            onSubmit={handleSearchSubmit}
            className="flex w-full max-w-md items-center gap-2"
            role="search"
          >
            <div className="relative flex-1 min-w-0">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search users by email..."
                aria-label="Search users by email"
                className="h-11 sm:h-10 rounded-full pl-10 pr-9"
              />
              {searchInput ? (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Clear email search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-subtle-foreground hover:bg-surface-subtle hover:text-foreground transition-colors cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>
            <Button
              type="submit"
              size="sm"
              loading={isNavigating}
              loadingText="Searching..."
              className="h-11 sm:h-10 min-w-[84px] shrink-0"
            >
              Search
            </Button>
          </form>

          <div className="flex items-center justify-between gap-4 sm:justify-end">
            <p className="text-xs text-muted-foreground tabular-nums">
              {initialSearch
                ? `${totalFiltered} of ${totalAll} accounts match "${initialSearch}"`
                : `${totalAll} registered ${totalAll === 1 ? "account" : "accounts"}`}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAddUserOpen(true)}
              className="h-11 shrink-0 sm:h-10"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Add user
            </Button>
          </div>
      </div>

      {users.length === 0 ? (
        <EmptyState
          icon={Users}
          title={initialSearch ? "No matching accounts" : "No registered users"}
          description={
            initialSearch
              ? `No user accounts matched "${initialSearch}". Try a different email query.`
              : "Registered accounts will appear here automatically."
          }
          action={
            initialSearch ? (
              <Button variant="outline" size="sm" onClick={handleClearSearch}>
                Clear search
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div
          className={cn(
            PAGE_STACK_CLASS,
            "transition-opacity duration-150",
            isNavigating && "opacity-65 pointer-events-none"
          )}
        >
          {/* Desktop table */}
          <div className="hidden md:block">
            <div className="overflow-x-auto border-b border-border">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-3.5 pr-4 font-medium">
                      Email address
                    </th>
                    <th scope="col" className="px-4 py-3.5 font-medium">
                      Registered
                    </th>
                    <th scope="col" className="px-4 py-3.5 font-medium">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3.5 font-medium">
                      Role
                    </th>
                    <th scope="col" className="py-3.5 pl-4 text-right font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {users.map((user) => {
                    const isSelf = user.id === currentAdminId;
                    return (
                      <tr
                        key={user.id}
                        className="transition-colors duration-150 hover:bg-surface-subtle/40"
                      >
                        <td className="py-4 pr-4">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-foreground break-all">
                              {user.email}
                            </span>
                            {isSelf ? <Badge variant="default">You</Badge> : null}
                          </div>
                        </td>
                        <td className="px-4 py-4 text-muted-foreground whitespace-nowrap tabular-nums">
                          {formatRegistrationDate(user.createdAt)}
                        </td>
                        <td className="px-4 py-4">
                          <StatusBadge status={user.status} />
                        </td>
                        <td className="px-4 py-4">
                          <Badge variant={user.isAdmin ? "brand" : "outline"}>
                            {user.isAdmin ? "Admin" : "User"}
                          </Badge>
                        </td>
                        <td className="py-4 pl-4 text-right">
                          {isSelf ? (
                            <span className="text-xs text-subtle-foreground">
                              Protected (current session)
                            </span>
                          ) : (
                            <div className="inline-flex items-center justify-end gap-2">
                              {user.status === "suspended" ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    setDialog({ type: "reactivate", user })
                                  }
                                >
                                  <CheckCircle2
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Reactivate
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  variant="destructiveOutline"
                                  size="sm"
                                  onClick={() =>
                                    setDialog({ type: "suspend", user })
                                  }
                                >
                                  <Ban
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Suspend
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant="destructiveOutline"
                                size="sm"
                                onClick={() => setDialog({ type: "delete", user })}
                              >
                                <Trash2
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                Delete
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile cards (zero horizontal overflow at 320px/375px) */}
          <div className="border-b border-border md:hidden">
            {users.map((user) => {
              const isSelf = user.id === currentAdminId;
              return (
                <Card key={user.id} className="rounded-none border-0 border-t border-border bg-transparent">
                  <CardContent className="space-y-3 p-0 py-5 sm:p-0 sm:py-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-foreground break-all text-sm">
                          {user.email}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                          Registered {formatRegistrationDate(user.createdAt)}
                        </p>
                      </div>
                      <StatusBadge status={user.status} />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={user.isAdmin ? "brand" : "outline"}>
                        {user.isAdmin ? "Admin" : "User"}
                      </Badge>
                      {isSelf ? <Badge variant="default">You</Badge> : null}
                    </div>

                    {isSelf ? (
                      <p className="text-xs text-subtle-foreground pt-1">
                        Self-suspension and self-deletion are disabled for your
                        active administrator session.
                      </p>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                        {user.status === "suspended" ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="min-h-[44px] flex-1"
                            onClick={() =>
                              setDialog({ type: "reactivate", user })
                            }
                          >
                            <CheckCircle2
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                            Reactivate
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="destructiveOutline"
                            size="sm"
                            className="min-h-[44px] flex-1"
                            onClick={() => setDialog({ type: "suspend", user })}
                          >
                            <Ban className="h-4 w-4" aria-hidden="true" />
                            Suspend
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="destructiveOutline"
                          size="sm"
                          className="min-h-[44px] flex-1"
                          onClick={() => setDialog({ type: "delete", user })}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          Delete
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {totalPages > 1 ? (
            <div className="flex items-center justify-between gap-2 pt-2 sm:gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1 || isNavigating}
                onClick={() => navigateWithParams(initialSearch, page - 1)}
                className="min-w-0 px-3 sm:px-4"
              >
                <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-[380px]:hidden">Prev</span>
                <span className="hidden min-[380px]:inline">Previous</span>
              </Button>
              <span className="shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
                Page {page} of {totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= totalPages || isNavigating}
                onClick={() => navigateWithParams(initialSearch, page + 1)}
                className="min-w-0 px-3 sm:px-4"
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Button>
            </div>
          ) : null}
        </div>
      )}

      <AddUserSheet
        open={addUserOpen}
        onOpenChange={setAddUserOpen}
        onCreated={() => router.refresh()}
      />

      {/* Unified Reusable Confirmation Dialog for Suspend / Reactivate / Permanent Delete */}
      <ConfirmDialog
        key={dialog ? `${dialog.type}:${dialog.user.id}` : "closed"}
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        tone={
          dialog?.type === "delete" || dialog?.type === "suspend"
            ? "destructive"
            : "default"
        }
        icon={
          dialog?.type === "delete"
            ? Trash2
            : dialog?.type === "suspend"
              ? Ban
              : CheckCircle2
        }
        title={
          dialog?.type === "suspend"
            ? "Suspend user account?"
            : dialog?.type === "reactivate"
              ? "Reactivate user account?"
              : "Permanently delete user account?"
        }
        description={
          dialog?.type === "suspend" ? (
            <>
              Suspending{" "}
              <strong className="font-medium text-foreground">
                {dialog.user.email}
              </strong>{" "}
              immediately blocks sign-in and revokes access to protected
              application routes and private study data until reactivated.
            </>
          ) : dialog?.type === "reactivate" ? (
            <>
              Reactivating{" "}
              <strong className="font-medium text-foreground">
                {dialog.user.email}
              </strong>{" "}
              restores normal sign-in and access to their personal study
              workspace.
            </>
          ) : dialog?.type === "delete" ? (
            <>
              Deleting{" "}
              <strong className="font-medium text-foreground">
                {dialog.user.email}
              </strong>{" "}
              permanently removes the account and cascades deletion of all
              associated subjects, topics, reviewer notes, and question banks.
              This action cannot be undone.
            </>
          ) : null
        }
        confirmKeyword={dialog?.type === "delete" ? "DELETE" : undefined}
        confirmLabel={
          dialog?.type === "suspend"
            ? "Suspend account"
            : dialog?.type === "reactivate"
              ? "Reactivate account"
              : "Delete permanently"
        }
        loadingLabel={
          dialog?.type === "suspend"
            ? "Suspending..."
            : dialog?.type === "reactivate"
              ? "Reactivating..."
              : "Deleting..."
        }
        onConfirm={handleConfirmAction}
      />
    </div>
  );
}
