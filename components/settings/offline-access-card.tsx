"use client";

import * as React from "react";
import { CloudDownload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCatalog } from "@/components/providers/workspace-provider";
import {
  getOfflineSyncState,
  getSavedOfflinePageCount,
  prepareOfflineAccess,
  type OfflineSyncState,
} from "@/lib/offline/prepare-offline";
import { notifyError, notifySuccess } from "@/lib/ui/toast";
import { formatRelativeDate } from "@/lib/utils";

/**
 * Shows whether this device is ready to study offline and lets the user
 * download everything now instead of waiting for the background download.
 */
export function OfflineAccessCard({ onDownloaded }: { onDownloaded?: () => void }) {
  const { userId, catalog } = useCatalog();
  const [state, setState] = React.useState<OfflineSyncState | null>(null);
  const [savedPages, setSavedPages] = React.useState<number | null>(null);
  const [downloading, setDownloading] = React.useState(false);

  const refresh = React.useCallback(async () => {
    setState(getOfflineSyncState(userId));
    setSavedPages(await getSavedOfflinePageCount());
  }, [userId]);

  React.useEffect(() => {
    let cancelled = false;
    void getSavedOfflinePageCount().then((count) => {
      if (cancelled) return;
      setState(getOfflineSyncState(userId));
      setSavedPages(count);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const handleDownload = async () => {
    if (!catalog || downloading) return;
    if (!navigator.onLine) {
      notifyError("You're offline", "Connect to the internet to download your reviewers.");
      return;
    }
    setDownloading(true);
    try {
      const result = await prepareOfflineAccess(userId, catalog, { force: true });
      await refresh();
      onDownloaded?.();
      if (!result || result.failed) {
        notifyError(
          "Download not finished",
          "Some items weren't saved. Check your connection, then tap Download again."
        );
        return;
      }
      notifySuccess("Ready for offline", {
        description: "Your reviewers, quizzes, flashcards and images are saved on this device.",
      });
    } catch {
      notifyError("Download stopped", "Check your connection and try again.");
    } finally {
      setDownloading(false);
    }
  };

  const pages = savedPages ?? 0;
  const started = pages > 0 && Boolean(state?.dataAt);
  // Never claim to be ready while something is still missing.
  const ready = started && !state?.failed;
  const status = started && state?.failed
    ? "Some items aren't saved yet. Connect to the internet and tap Download again."
    : ready
    ? `${state!.reviewers} ${state!.reviewers === 1 ? "reviewer" : "reviewers"} and ${state!.topics} ${state!.topics === 1 ? "topic" : "topics"} saved · updated ${formatRelativeDate(
        new Date(Math.max(state!.dataAt, state!.pagesAt)).toISOString()
      )}`
    : savedPages === null
      ? "Opens offline in the installed app and supported browsers."
      : "Not downloaded yet. It starts on its own while you're online.";

  return (
    <div className="flex flex-col gap-3 rounded-[12px] border border-border bg-surface-subtle/55 p-3.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">
          {ready ? "Ready for offline" : "Offline access"}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">{status}</p>
      </div>
      <Button
        type="button"
        variant="outline"
        onClick={handleDownload}
        disabled={!catalog || downloading}
        loading={downloading}
        loadingText="Downloading..."
        className="h-11 shrink-0 sm:h-9"
      >
        <CloudDownload className="h-4 w-4" aria-hidden="true" />
        {ready ? "Update now" : started ? "Download again" : "Download now"}
      </Button>
    </div>
  );
}
