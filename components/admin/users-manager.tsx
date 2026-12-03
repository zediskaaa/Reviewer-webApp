"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Search,
  Trash2,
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
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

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
  const [searchInput, setSearchInput] = React.useState(initialSearch);
  const [dialog, setDialog] = React.useState<PendingDialog>(null);
  const [deleteConfirmText, setDeleteConfirmText] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const navigateWithParams = React.useCallback(
    (nextQuery: string, nextPage: number) => {
      const params = new URLSearchParams();
      const trimmed = nextQuery.trim();
      if (trimmed) params.set("q", trimmed);
      if (nextPage > 1) params.set("page", String(nextPage));
      const qs = params.toString();
      router.push(qs ? `/admin/users?${qs}` : "/admin/users");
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

  const closeDialog = () => {
    if (submitting) return;
    setDialog(null);
    setDeleteConfirmText("");
  };

  const handleConfirmAction = async () => {
    if (!dialog) return;
    if (dialog.type === "delete" && deleteConfirmText.trim() !== "DELETE") {
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    try {
      const result =
        dialog.type === "suspend"
          ? await suspendUserAction(dialog.user.id)
          : dialog.type === "reactivate"
            ? await reactivateUserAction(dialog.user.id)
            : await deleteUserAction(dialog.user.id);

      if (!result.ok) {
        setFeedback({
          type: "error",
          text: result.error ?? "Unable to update account.",
        });
      } else {
        setFeedback({
          type: "success",
          text: result.message ?? "Account updated.",
        });
        setDialog(null);
        setDeleteConfirmText("");
        router.refresh();
      }
    } catch {
      setFeedback({
        type: "error",
        text: "An unexpected error occurred while updating the account.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const { users, totalFiltered, totalAll, page, totalPages } = initialData;

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex items-start justify-between gap-3 rounded-[16px] border px-4 py-3 text-sm ${
            feedback.type === "error"
              ? "border-destructive/30 bg-destructive-soft text-destructive-text"
              : "border-success/30 bg-success-soft text-success-text"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {feedback.type === "error" ? (
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="rounded-lg p-1 hover:bg-background/30 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <form
            onSubmit={handleSearchSubmit}
            className="flex w-full max-w-md items-center gap-2"
            role="search"
          >
            <div className="relative flex-1">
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
                className="rounded-full pl-10 pr-9"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Clear email search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-subtle-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
            <Button type="submit" size="sm">
              Search
            </Button>
          </form>

          <p className="text-xs text-muted-foreground tabular-nums">
            {initialSearch
              ? `${totalFiltered} of ${totalAll} accounts match "${initialSearch}"`
              : `${totalAll} registered ${totalAll === 1 ? "account" : "accounts"}`}
          </p>
        </CardContent>
      </Card>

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
        <>
          {/* Desktop table */}
          <Card className="hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-surface-subtle/60 text-xs font-medium text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-5 py-3.5">
                      Email address
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Registered
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Role
                    </th>
                    <th scope="col" className="px-5 py-3.5 text-right">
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
                        className="transition-colors hover:bg-surface-subtle/40"
                      >
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-foreground break-all">
                              {user.email}
                            </span>
                            {isSelf && <Badge variant="default">You</Badge>}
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
                        <td className="px-5 py-4 text-right">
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
                                  variant="outline"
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
                                variant="destructive"
                                size="sm"
                                onClick={() => {
                                  setDeleteConfirmText("");
                                  setDialog({ type: "delete", user });
                                }}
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
          </Card>

          {/* Mobile cards (zero horizontal overflow at 375px) */}
          <div className="space-y-3 md:hidden">
            {users.map((user) => {
              const isSelf = user.id === currentAdminId;
              return (
                <Card key={user.id}>
                  <CardContent className="space-y-3 p-4">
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
                      {isSelf && <Badge variant="default">You</Badge>}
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
                            variant="outline"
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
                          variant="destructive"
                          size="sm"
                          className="min-h-[44px] flex-1"
                          onClick={() => {
                            setDeleteConfirmText("");
                            setDialog({ type: "delete", user });
                          }}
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

          {totalPages > 1 && (
            <div className="flex items-center justify-between gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => navigateWithParams(initialSearch, page - 1)}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Previous
              </Button>
              <span className="text-xs font-medium text-muted-foreground tabular-nums">
                Page {page} of {totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => navigateWithParams(initialSearch, page + 1)}
              >
                Next
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          )}
        </>
      )}

      {/* Confirmation dialog for Suspend / Reactivate / Delete */}
      <AlertDialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {dialog?.type === "suspend" && "Suspend user account?"}
              {dialog?.type === "reactivate" && "Reactivate user account?"}
              {dialog?.type === "delete" && "Permanently delete user account?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {dialog?.type === "suspend" && (
                <>
                  Suspending{" "}
                  <strong className="font-medium text-foreground">
                    {dialog.user.email}
                  </strong>{" "}
                  immediately blocks sign-in and revokes access to protected
                  application routes and private study data until reactivated.
                </>
              )}
              {dialog?.type === "reactivate" && (
                <>
                  Reactivating{" "}
                  <strong className="font-medium text-foreground">
                    {dialog.user.email}
                  </strong>{" "}
                  restores normal sign-in and access to their personal workspace.
                </>
              )}
              {dialog?.type === "delete" && (
                <>
                  Deleting{" "}
                  <strong className="font-medium text-foreground">
                    {dialog.user.email}
                  </strong>{" "}
                  permanently removes the account and cascades deletion of all
                  associated subjects, topics, reviewer notes, and question
                  banks. This action cannot be undone.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {dialog?.type === "delete" && (
            <div className="space-y-2 py-2">
              <label
                htmlFor="confirm-delete-account"
                className="text-xs font-medium text-muted-foreground"
              >
                Type{" "}
                <code className="rounded bg-surface-subtle px-1.5 py-0.5 font-semibold text-foreground">
                  DELETE
                </code>{" "}
                to confirm permanent account deletion:
              </label>
              <Input
                id="confirm-delete-account"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE"
                autoComplete="off"
                disabled={submitting}
              />
            </div>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={submitting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void handleConfirmAction();
              }}
              disabled={
                submitting ||
                (dialog?.type === "delete" &&
                  deleteConfirmText.trim() !== "DELETE")
              }
              className={
                dialog?.type === "delete" || dialog?.type === "suspend"
                  ? "bg-destructive text-white hover:bg-destructive/90"
                  : undefined
              }
            >
              {submitting
                ? "Processing..."
                : dialog?.type === "suspend"
                  ? "Suspend account"
                  : dialog?.type === "reactivate"
                    ? "Reactivate account"
                    : "Delete permanently"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
