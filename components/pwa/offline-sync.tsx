"use client";

import * as React from "react";
import { Capacitor } from "@capacitor/core";
import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AdaptiveSheet } from "@/components/ui/adaptive-sheet";
import { useCatalog } from "@/components/providers/workspace-provider";
import { useOutbox } from "@/hooks/use-outbox";
import type { OutboxOp } from "@/lib/offline/outbox";
import { setOfflineMutationUser, setSyncRequester } from "@/lib/offline/study-mutations";
import {
  SYNC_COMPLETE_EVENT,
  canKeepBoth,
  canRename,
  describeThisDevice,
  discardOp,
  fetchOtherVersion,
  keepBoth,
  keepOtherVersion,
  keepThisDevice,
  renameAndRetry,
  retryOp,
  syncOutbox,
  type OtherVersion,
  type SyncSummary,
} from "@/lib/offline/sync";
import { notifyError, notifySuccess } from "@/lib/ui/toast";
import { formatRelativeDate } from "@/lib/utils";

const ENTITY_LABEL: Record<OutboxOp["entity"], string> = {
  subject: "Subject",
  topic: "Topic",
  reviewer: "Reviewer",
  question: "Question",
  flashcard: "Flashcard",
};

function reviewReason(op: OutboxOp): string {
  if (op.status === "error") {
    if (/no longer available/i.test(op.error ?? "")) {
      return "The subject or topic it belongs to was deleted on another device.";
    }
    return op.error ?? "The server couldn't save this edit.";
  }
  if (op.conflict === "deleted") {
    return op.kind === "delete"
      ? "Already deleted on another device."
      : "Deleted on another device while you edited it here.";
  }
  return op.kind === "delete"
    ? "You deleted this here, but it was changed on another device."
    : "Changed on another device while you edited it here.";
}

/**
 * Sends offline edits when the connection returns and asks the user to settle
 * the ones that clash with a change made elsewhere. Mounted once in the shell.
 */
export function OfflineSync() {
  const { userId, refreshCatalog } = useCatalog();
  const outbox = useOutbox(userId);
  const [syncing, setSyncing] = React.useState(false);
  const [reviewOpen, setReviewOpen] = React.useState(false);
  // Why sending stopped last time, when the user has to act.
  const [blocked, setBlocked] = React.useState<SyncSummary["blocked"]>(undefined);

  const runSync = React.useCallback(async (assumeOnline = false) => {
    if (!navigator.onLine && !assumeOnline) return;
    setSyncing(true);
    try {
      const summary = await syncOutbox(userId, { assumeOnline });
      setBlocked(summary.blocked);
    } catch {
      // Tried again on the next trigger.
    } finally {
      setSyncing(false);
    }
  }, [userId]);

  // Offline edits belong to this user; queued edits sync right away when online.
  React.useEffect(() => {
    setOfflineMutationUser(userId);
    setSyncRequester(() => void runSync());
    return () => {
      setOfflineMutationUser(null);
      setSyncRequester(null);
    };
  }, [userId, runSync]);

  // Sync on its own: on open, when the connection returns (browser and
  // Android signals), and when coming back to the app.
  React.useEffect(() => {
    const timer = window.setTimeout(() => void runSync(), 1500);
    const onOnline = () => void runSync();
    const onVisible = () => {
      if (document.visibilityState === "visible") void runSync();
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);

    // The Android app also listens to the system network state, which reports
    // a returning connection more reliably than the WebView.
    let removeNativeListener: (() => void) | null = null;
    let disposed = false;
    if (Capacitor.isNativePlatform()) {
      void import("@capacitor/network")
        .then(({ Network }) =>
          Network.addListener("networkStatusChange", (status) => {
            if (status.connected) void runSync(true);
          })
        )
        .then((handle) => {
          if (disposed) void handle.remove();
          else removeNativeListener = () => void handle.remove();
        })
        .catch(() => {});
    }

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      removeNativeListener?.();
    };
  }, [runSync]);

  // While edits are waiting, keep trying: covers Wi-Fi without real internet
  // and a connection that drops mid-sync. Every 15 s at first, up to 5 min.
  const hasPending = outbox.pending > 0;
  React.useEffect(() => {
    // An updated app needs a reload first; retrying old code can't help.
    if (!hasPending || blocked === "reload") return;
    let delay = 15_000;
    let timer: number | null = null;
    const schedule = () => {
      timer = window.setTimeout(async () => {
        if (navigator.onLine && document.visibilityState === "visible") {
          await runSync().catch(() => {});
        }
        delay = Math.min(delay * 2, 300_000);
        schedule();
      }, delay);
    };
    schedule();
    return () => {
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [hasPending, blocked, runSync]);

  // After a sync, show the server's copies and tell the user what happened.
  React.useEffect(() => {
    const onComplete = (event: Event) => {
      const detail = (event as CustomEvent<{ userId: string; summary: SyncSummary }>).detail;
      if (detail?.userId !== userId) return;
      void refreshCatalog().catch(() => {});
      const { synced, conflicts, errors, blocked: stoppedFor } = detail.summary;
      if (stoppedFor === "sign-in") {
        notifyError(
          "Sign in again to sync your edits",
          "Your session expired. Your edits are safe on this device and sync after you sign in.",
          { id: "offline-sync-sign-in" }
        );
      }
      if (synced > 0 && conflicts + errors === 0) {
        notifySuccess(synced === 1 ? "Offline edit saved" : `${synced} offline edits saved`, {
          description: "Everything you changed offline is now on all your devices.",
          id: "offline-sync",
        });
      } else if (conflicts + errors > 0) {
        notifyError(
          conflicts + errors === 1 ? "1 edit needs your review" : `${conflicts + errors} edits need your review`,
          "Nothing was overwritten. Choose which version to keep."
        );
      }
    };
    window.addEventListener(SYNC_COMPLETE_EVENT, onComplete);
    return () => window.removeEventListener(SYNC_COMPLETE_EVENT, onComplete);
  }, [userId, refreshCatalog]);

  const needsReview = outbox.ops.filter((op) => op.status !== "pending");
  const showSyncing = syncing && outbox.pending > 0;
  const showReload = blocked === "reload" && outbox.pending > 0;

  return (
    <>
      {showReload ? (
        <div
          role="status"
          aria-live="polite"
          className="folio-page-gutter-x border-b border-border bg-surface-subtle py-1.5 text-xs font-medium text-muted-foreground"
        >
          <div className="mx-auto flex max-w-[1320px] items-center justify-center gap-3">
            <span>
              Folionz was updated. Reload to sync your {outbox.pending}{" "}
              {outbox.pending === 1 ? "edit" : "edits"}.
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => window.location.reload()}
              className="h-8 gap-1.5 rounded-full px-3 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Reload
            </Button>
          </div>
        </div>
      ) : null}

      {showSyncing ? (
        <div
          role="status"
          aria-live="polite"
          className="folio-page-gutter-x border-b border-border bg-surface-subtle py-2 text-xs font-medium text-muted-foreground"
        >
          <div className="mx-auto flex max-w-[1320px] items-center justify-center gap-2">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
            <span>
              Saving {outbox.pending} offline {outbox.pending === 1 ? "edit" : "edits"}…
            </span>
          </div>
        </div>
      ) : null}

      {needsReview.length > 0 ? (
        <div
          role="status"
          aria-live="polite"
          className="folio-page-gutter-x border-b border-highlight/30 bg-highlight-soft py-1.5 text-xs font-medium text-highlight-text"
        >
          <div className="mx-auto flex max-w-[1320px] items-center justify-center gap-3">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {needsReview.length === 1
                ? "1 edit needs your review"
                : `${needsReview.length} edits need your review`}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setReviewOpen(true)}
              className="h-8 rounded-full px-3 text-xs"
            >
              Review
            </Button>
          </div>
        </div>
      ) : null}

      <AdaptiveSheet
        open={reviewOpen && needsReview.length > 0}
        onOpenChange={setReviewOpen}
        title="Review edits"
        description="These edits couldn't be saved as they are, usually because the item changed on another device. Nothing was overwritten. Choose what to keep."
        size="md"
      >
        <ul className="space-y-3">
          {needsReview.map((op) => (
            <ReviewItem key={op.key} op={op} />
          ))}
        </ul>
      </AdaptiveSheet>
    </>
  );
}

function VersionBox({
  heading,
  title,
  detail,
  meta,
}: {
  heading: string;
  title: string;
  detail: string;
  meta?: string;
}) {
  return (
    <div className="min-w-0 rounded-[12px] border border-border bg-card p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {heading}
      </p>
      <p className="mt-1 text-sm font-medium text-foreground break-words">{title || "—"}</p>
      {detail ? (
        <p className="mt-1 line-clamp-3 text-xs text-muted-foreground break-words">{detail}</p>
      ) : null}
      {meta ? <p className="mt-1.5 text-[11px] text-muted-foreground">{meta}</p> : null}
    </div>
  );
}

function ReviewItem({ op }: { op: OutboxOp }) {
  const [other, setOther] = React.useState<OtherVersion | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const isConflict = op.status === "conflict";

  React.useEffect(() => {
    if (!isConflict) return;
    let cancelled = false;
    void fetchOtherVersion(op).then((version) => {
      if (!cancelled) setOther(version);
    });
    return () => {
      cancelled = true;
    };
  }, [op, isConflict]);

  const run = async (label: string, action: () => Promise<unknown>) => {
    setBusy(label);
    try {
      const result = await action();
      if (result && typeof result === "object" && "ok" in result && !result.ok) {
        notifyError("Couldn't save", (result as { error?: string }).error);
      }
    } catch {
      notifyError("Couldn't save", "Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  const mine = describeThisDevice(op);
  const otherMeta = other?.updatedAt
    ? `Changed ${formatRelativeDate(other.updatedAt)}`
    : undefined;

  return (
    <li className="rounded-[16px] border border-border bg-surface-subtle/55 p-3.5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-text">
        {ENTITY_LABEL[op.entity]}
      </p>
      <p className="mt-0.5 text-sm font-semibold text-foreground break-words">{op.label}</p>
      <p className="mt-1 text-xs text-muted-foreground">{reviewReason(op)}</p>

      {isConflict ? (
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <VersionBox heading="This device" title={mine.title} detail={mine.detail} />
          <VersionBox
            heading="Other device"
            title={other ? (other.exists ? other.title : "Deleted") : "Loading…"}
            detail={other?.exists ? other.detail : ""}
            meta={otherMeta}
          />
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-2">
        {op.status === "error" ? (
          <>
            {canRename(op) ? (
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  run("rename", async () => {
                    await renameAndRetry(op);
                    return syncOutbox(op.userId);
                  })
                }
                loading={busy === "rename"}
                disabled={busy !== null}
                className="h-10 sm:h-9"
              >
                Save with a new name
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              onClick={() =>
                run("retry", async () => {
                  await retryOp(op);
                  return syncOutbox(op.userId);
                })
              }
              loading={busy === "retry"}
              disabled={busy !== null}
              variant={canRename(op) ? "outline" : "default"}
              className="h-10 sm:h-9"
            >
              Try again
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => run("discard", () => discardOp(op))}
              loading={busy === "discard"}
              disabled={busy !== null}
              className="h-10 sm:h-9"
            >
              Discard my edit
            </Button>
          </>
        ) : op.conflict === "deleted" ? (
          <>
            {op.kind !== "delete" ? (
              <Button
                type="button"
                size="sm"
                onClick={() => run("mine", () => keepThisDevice(op))}
                loading={busy === "mine"}
                disabled={busy !== null}
                className="h-10 sm:h-9"
              >
                Restore with my edits
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant={op.kind === "delete" ? "default" : "outline"}
              onClick={() => run("other", () => keepOtherVersion(op))}
              loading={busy === "other"}
              disabled={busy !== null}
              className="h-10 sm:h-9"
            >
              {op.kind === "delete" ? "OK" : "Keep it deleted"}
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              size="sm"
              onClick={() => run("mine", () => keepThisDevice(op))}
              loading={busy === "mine"}
              disabled={busy !== null}
              className="h-10 sm:h-9"
            >
              {op.kind === "delete" ? "Delete anyway" : "Keep this device's"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => run("other", () => keepOtherVersion(op))}
              loading={busy === "other"}
              disabled={busy !== null}
              className="h-10 sm:h-9"
            >
              Keep other device&apos;s
            </Button>
            {canKeepBoth(op) ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => run("both", () => keepBoth(op))}
                loading={busy === "both"}
                disabled={busy !== null}
                className="h-10 sm:h-9"
              >
                Keep both
              </Button>
            ) : null}
          </>
        )}
      </div>
    </li>
  );
}
