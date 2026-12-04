"use client";

import * as React from "react";
import {
  ArrowRight,
  Database,
  Download,
  History,
  Image as ImageIcon,
  Monitor,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
} from "lucide-react";
import {
  DeleteIcon,
  LegalDocumentIcon,
  PrivacyDocIcon,
  UploadIcon,
  WarningIcon,
} from "@/components/icons/folion-icons";
import { useTheme } from "@/components/providers/theme-provider";
import {
  useCatalog,
  useWorkspaceAuth,
} from "@/components/providers/workspace-provider";
import { LegalCenterDialog } from "@/components/legal/legal-center-dialog";
import {
  LEGAL_DATES,
  LEGAL_VERSIONS,
  type LegalDocId,
} from "@/lib/legal/policies";
import { useLocalStudy } from "@/hooks/use-local-study";
import {
  clearAllContentCache,
  getCacheStats,
  type CacheStats,
} from "@/lib/cache/indexed-db";
import {
  getImageCacheStats,
  type ImageCacheStats,
} from "@/lib/cache/image-cache";
import { revokeAllStudyImageObjectUrls } from "@/lib/images/storage";
import { formatBytes, getUserImageQuotaBytes } from "@/lib/images/config";
import {
  cleanupOrphanedImagesAction,
  getMyStorageUsageAction,
  type StorageUsageSummary,
} from "@/features/images/actions";
import {
  applyImportedLocalStudyData,
  clearQuizHistory,
  exportLocalStudyData,
  parseLocalStudyImport,
  resetLocalStudyProgress,
  setQuizPreferences,
} from "@/lib/storage/local-store";
import { notifyError, notifySuccess } from "@/lib/ui/toast";
import { extractElementOrigin } from "@/lib/ui/motion";
import { playSound } from "@/lib/audio/sound-engine";
import { SoundSettingsCard } from "@/components/settings/sound-settings-card";
import type {
  LocalStudyExportPayload,
  QuizPreferences,
  ThemePreference,
} from "@/types/storage";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { PAGE_STACK_CLASS, PageHeader } from "@/components/layout/page-header";
import { cn, formatRelativeDate } from "@/lib/utils";

const THEME_OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { userId, refreshCatalog } = useCatalog();
  const { legalConsent } = useWorkspaceAuth();
  const study = useLocalStudy();
  const [legalOpen, setLegalOpen] = React.useState(false);
  const [legalDoc, setLegalDoc] = React.useState<LegalDocId>("terms");

  const openLegal = (doc: LegalDocId) => {
    setLegalDoc(doc);
    setLegalOpen(true);
  };

  const prefs = study.quizPreferences;
  const [cacheStats, setCacheStats] = React.useState<CacheStats | null>(null);
  const [imageCacheStats, setImageCacheStats] =
    React.useState<ImageCacheStats | null>(null);
  const [storageUsage, setStorageUsage] =
    React.useState<StorageUsageSummary | null>(null);
  const [cleanupImagesOpen, setCleanupImagesOpen] = React.useState(false);
  const [clearCacheOpen, setClearCacheOpen] = React.useState(false);
  const [clearQuizHistoryOpen, setClearQuizHistoryOpen] = React.useState(false);
  const [resetProgressOpen, setResetProgressOpen] = React.useState(false);
  const [pendingImport, setPendingImport] =
    React.useState<LocalStudyExportPayload | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const loadStats = React.useCallback(async () => {
    const [stats, imgCache, usageRes] = await Promise.all([
      getCacheStats(userId),
      getImageCacheStats(userId),
      getMyStorageUsageAction(),
    ]);
    setCacheStats(stats);
    setImageCacheStats(imgCache);
    if (usageRes.ok && usageRes.data) {
      setStorageUsage(usageRes.data);
    }
  }, [userId]);

  React.useEffect(() => {
    let cancelled = false;
    void Promise.all([
      getCacheStats(userId),
      getImageCacheStats(userId),
      getMyStorageUsageAction(),
    ]).then(([stats, imgCache, usageRes]) => {
      if (cancelled) return;
      setCacheStats(stats);
      setImageCacheStats(imgCache);
      if (usageRes.ok && usageRes.data) {
        setStorageUsage(usageRes.data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const updatePref = <K extends keyof QuizPreferences>(
    key: K,
    value: QuizPreferences[K]
  ) => {
    const next = { ...prefs, [key]: value };
    setQuizPreferences(userId, next);
    notifySuccess("Preferences saved");
  };

  const handleExport = () => {
    const payload = exportLocalStudyData(userId);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `folionz-study-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    notifySuccess("Study backup exported", {
      description: "Saved as a validated JSON file on your device.",
    });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      playSound("error");
      notifyError("Backup file too large", "Maximum supported file size is 2 MB.");
      return;
    }

    try {
      const text = await file.text();
      const parsed = parseLocalStudyImport(text);
      if (!parsed.ok) {
        playSound("error");
        notifyError("Invalid backup file", parsed.error);
        return;
      }
      setPendingImport(parsed.data);
    } catch {
      playSound("error");
      notifyError("Unable to read file", "Select a valid JSON backup file.");
    }
  };

  const handleConfirmImport = () => {
    if (!pendingImport) return;
    applyImportedLocalStudyData(userId, pendingImport);
    setTheme(pendingImport.theme);
    setPendingImport(null);
    playSound("success");
    notifySuccess("Local study progress restored", {
      description: "Your bookmarks, mistakes, and history have been updated.",
    });
  };

  const handleClearCache = async () => {
    revokeAllStudyImageObjectUrls();
    await clearAllContentCache();
    await loadStats();
    notifySuccess("Cached content & images cleared", {
      description: "Fresh copies will sync automatically on next load.",
    });
    void refreshCatalog().then(loadStats).catch(() => {});
  };

  const handleCleanupUnusedImages = async () => {
    const res = await cleanupOrphanedImagesAction(5);
    if (!res.ok) {
      playSound("error");
      return res;
    }
    await loadStats();
    if (res.data && res.data.removedCount > 0) {
      playSound("success");
      notifySuccess("Unused images removed", {
        description: `Freed ${formatBytes(res.data.freedBytes)} across ${
          res.data.removedCount
        } unreferenced image${res.data.removedCount === 1 ? "" : "s"}.`,
      });
    } else {
      notifySuccess("Storage is already clean", {
        description: "All uploaded images are currently referenced in your study materials.",
      });
    }
  };

  const handleClearQuizHistory = () => {
    clearQuizHistory(userId);
    notifySuccess("Quiz history cleared");
  };

  const handleResetProgress = () => {
    resetLocalStudyProgress(userId);
    notifySuccess("Local study progress reset", {
      description: "Your Supabase subjects, notes, and questions remain intact.",
    });
  };

  const pendingImportBookmarks = pendingImport
    ? pendingImport.bookmarkedReviewers.length +
      pendingImport.bookmarkedQuestions.length
    : 0;

  const totalLocalBookmarks =
    study.bookmarkedReviewers.length + study.bookmarkedQuestions.length;
  const localProgressSummary = `${totalLocalBookmarks} ${
    totalLocalBookmarks === 1 ? "bookmark" : "bookmarks"
  } · ${study.mistakes.length} ${
    study.mistakes.length === 1 ? "mistake" : "mistakes"
  } · ${study.quizHistory.length} ${
    study.quizHistory.length === 1 ? "quiz" : "quizzes"
  }`;

  const storageSummary = storageUsage
    ? `${formatBytes(storageUsage.usedBytes)} / ${formatBytes(
        storageUsage.quotaBytes || getUserImageQuotaBytes()
      )} · ${storageUsage.imageCount} ${
        storageUsage.imageCount === 1 ? "image" : "images"
      }`
    : "Check quota & unused image cleanup";

  const cacheSummary = cacheStats
    ? `${cacheStats.reviewerCount} ${
        cacheStats.reviewerCount === 1 ? "reviewer" : "reviewers"
      } · ${cacheStats.totalCachedQuestions} cached questions`
    : "IndexedDB cache & local reset tools";

  const legalSummary = `Terms v${LEGAL_VERSIONS.terms} · Privacy v${LEGAL_VERSIONS.privacy} · Effective ${LEGAL_DATES.effectiveDate}`;

  return (
    <div className={cn("mx-auto w-full max-w-[880px]", PAGE_STACK_CLASS)}>
      <PageHeader title="Settings" />

      {/* Appearance */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Appearance</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {THEME_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = theme === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={(event) => {
                    const origin = extractElementOrigin(event.currentTarget, {
                      clientX: event.clientX,
                      clientY: event.clientY,
                    });
                    setTheme(opt.value, origin);
                  }}
                  aria-pressed={active}
                  className={cn(
                    "flex items-center justify-center gap-2.5 rounded-[16px] border px-4 py-3.5 text-sm font-medium transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.985] cursor-pointer min-h-[48px]",
                    active
                      ? "border-brand bg-brand-soft text-brand-text"
                      : "border-border bg-surface-subtle/60 text-foreground hover:border-border-strong hover:bg-surface-subtle"
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Sound & Feedback */}
      <SoundSettingsCard />

      {/* Default Quiz Preferences */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Default quiz preferences</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="pref-mode">Default mode</Label>
              <Select
                value={prefs.defaultMode}
                onValueChange={(v) =>
                  updatePref("defaultMode", v as "practice" | "exam")
                }
              >
                <SelectTrigger id="pref-mode" className="h-11 sm:h-10">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="practice">Practice Mode</SelectItem>
                  <SelectItem value="exam">Exam Mode</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="pref-count">Question count</Label>
              <Select
                value={String(prefs.defaultQuestionCount)}
                onValueChange={(v) =>
                  updatePref("defaultQuestionCount", Number(v))
                }
              >
                <SelectTrigger id="pref-count" className="h-11 sm:h-10">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[5, 10, 15, 20, 30, 50, 75, 100].map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n} questions
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="pref-timer">Default time limit</Label>
              <Select
                value={
                  prefs.defaultTimeLimitMinutes
                    ? String(prefs.defaultTimeLimitMinutes)
                    : "none"
                }
                onValueChange={(v) =>
                  updatePref(
                    "defaultTimeLimitMinutes",
                    v === "none" ? null : Number(v)
                  )
                }
              >
                <SelectTrigger id="pref-timer" className="h-11 sm:h-10">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No time limit</SelectItem>
                  <SelectItem value="10">10 minutes</SelectItem>
                  <SelectItem value="15">15 minutes</SelectItem>
                  <SelectItem value="30">30 minutes</SelectItem>
                  <SelectItem value="45">45 minutes</SelectItem>
                  <SelectItem value="60">60 minutes</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="pref-randomize" className="cursor-pointer">
                Randomize question order
              </Label>
              <Switch
                id="pref-randomize"
                checked={prefs.randomizeOrder}
                onCheckedChange={(checked) =>
                  updatePref("randomizeOrder", checked)
                }
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="pref-shuffle" className="cursor-pointer">
                Shuffle answer choices
              </Label>
              <Switch
                id="pref-shuffle"
                checked={prefs.shuffleChoices}
                onCheckedChange={(checked) =>
                  updatePref("shuffleChoices", checked)
                }
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Local Study Data Export & Import */}
      <CollapsibleSection
        title="Local study progress"
        summary={localProgressSummary}
        icon={Download}
        defaultOpen={false}
      >
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Back up or restore bookmarks, mistakes, and quiz history as JSON.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <Button variant="outline" onClick={handleExport} className="h-11 w-full sm:h-10 sm:w-auto">
              <Download className="h-4 w-4" aria-hidden="true" />
              Export local progress
            </Button>

            <Button
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              className="h-11 w-full sm:h-10 sm:w-auto"
            >
              <UploadIcon className="h-4 w-4" aria-hidden="true" />
              Import local progress
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="sr-only"
              aria-label="Import local study progress JSON file"
            />
          </div>
        </div>
      </CollapsibleSection>

      {/* Private Image Storage & Quota */}
      <CollapsibleSection
        title="Private Cloudflare R2 storage"
        summary={storageSummary}
        icon={ImageIcon}
        defaultOpen={false}
      >
        <div className="space-y-4">
          {storageUsage ? (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">
                    Account image quota ({storageUsage.imageCount} image
                    {storageUsage.imageCount === 1 ? "" : "s"}
                    {storageUsage.pendingBytes > 0
                      ? ` · ${formatBytes(storageUsage.pendingBytes)} pending`
                      : ""}
                    )
                  </span>
                  <span className="font-medium tabular-nums text-foreground">
                    {formatBytes(storageUsage.usedBytes)} /{" "}
                    {formatBytes(
                      storageUsage.quotaBytes || getUserImageQuotaBytes()
                    )}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all duration-200",
                      storageUsage.usedBytes /
                        Math.max(1, storageUsage.quotaBytes) >=
                        0.9
                        ? "bg-destructive"
                        : "bg-brand"
                    )}
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (storageUsage.usedBytes /
                            Math.max(1, storageUsage.quotaBytes)) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-xs text-muted-foreground">
                  Local browser image cache:{" "}
                  <strong className="font-medium text-foreground">
                    {imageCacheStats?.count ?? 0} images (
                    {formatBytes(imageCacheStats?.totalBytes ?? 0)})
                  </strong>
                </p>
                <Button
                  variant="destructiveOutline"
                  size="sm"
                  onClick={() => setCleanupImagesOpen(true)}
                  disabled={
                    storageUsage.imageCount === 0 &&
                    storageUsage.pendingBytes === 0
                  }
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Clean up unused images
                </Button>
              </div>
            </>
          ) : (
            <Skeleton className="h-16 w-full rounded-[16px]" />
          )}
        </div>
      </CollapsibleSection>

      {/* Cache & Device Data Management */}
      <CollapsibleSection
        title="Cache & device storage"
        summary={cacheSummary}
        icon={Database}
        defaultOpen={false}
      >
        <div className="space-y-5">
          {cacheStats ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-[16px] border border-border bg-surface-subtle p-4">
                <p className="text-xs text-muted-foreground">Cached reviewers</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                  {cacheStats.reviewerCount}
                </p>
              </div>
              <div className="rounded-[16px] border border-border bg-surface-subtle p-4">
                <p className="text-xs text-muted-foreground">Cached questions</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                  {cacheStats.totalCachedQuestions}
                </p>
              </div>
              <div className="rounded-[16px] border border-border bg-surface-subtle p-4">
                <p className="text-xs text-muted-foreground">Catalog synced</p>
                <p className="mt-1 text-sm font-medium text-foreground">
                  {cacheStats.catalogCachedAt
                    ? formatRelativeDate(
                        new Date(cacheStats.catalogCachedAt).toISOString()
                      )
                    : "Not cached"}
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Skeleton className="h-[74px] rounded-[16px]" />
              <Skeleton className="h-[74px] rounded-[16px]" />
              <Skeleton className="h-[74px] rounded-[16px]" />
            </div>
          )}

          <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:flex-wrap sm:items-center">
            <Button
              variant="destructiveOutline"
              onClick={() => setClearCacheOpen(true)}
              className="h-11 w-full sm:h-10 sm:w-auto"
            >
              <Database className="h-4 w-4" aria-hidden="true" />
              Clear cached content
            </Button>

            {study.quizHistory.length > 0 ? (
              <Button
                variant="destructiveOutline"
                onClick={() => setClearQuizHistoryOpen(true)}
                className="h-11 w-full sm:h-10 sm:w-auto"
              >
                <History className="h-4 w-4" aria-hidden="true" />
                Clear quiz history ({study.quizHistory.length})
              </Button>
            ) : null}

            <Button
              variant="destructiveOutline"
              onClick={() => setResetProgressOpen(true)}
              className="h-11 w-full sm:h-10 sm:w-auto"
            >
              <DeleteIcon className="h-4 w-4" aria-hidden="true" />
              Reset local study progress
            </Button>
          </div>
        </div>
      </CollapsibleSection>

      {/* Legal & Privacy */}
      <CollapsibleSection
        title="Legal & privacy"
        summary={legalSummary}
        icon={LegalDocumentIcon}
        defaultOpen={false}
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => openLegal("terms")}
              className="group flex items-center justify-between gap-3 rounded-[16px] border border-border bg-surface-subtle/60 px-4 py-3.5 text-left transition-colors hover:border-border-strong hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <LegalDocumentIcon
                  className="h-5 w-5 shrink-0 text-brand-text"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    Terms &amp; Conditions
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Usage rules &amp; content ownership
                  </p>
                </div>
              </div>
              <ArrowRight
                className="h-4 w-4 shrink-0 text-subtle-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground"
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => openLegal("privacy")}
              className="group flex items-center justify-between gap-3 rounded-[16px] border border-border bg-surface-subtle/60 px-4 py-3.5 text-left transition-colors hover:border-border-strong hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <PrivacyDocIcon
                  className="h-5 w-5 shrink-0 text-brand-text"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    Privacy Policy
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Data storage, cookies &amp; privacy rights
                  </p>
                </div>
              </div>
              <ArrowRight
                className="h-4 w-4 shrink-0 text-subtle-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground"
                aria-hidden="true"
              />
            </button>
          </div>

          {legalConsent ? (
            <p className="text-xs text-subtle-foreground tabular-nums">
              Recorded acceptance: Terms v{legalConsent.termsVersion} &amp; Privacy v
              {legalConsent.privacyVersion} on{" "}
              {new Date(legalConsent.acceptedAt).toLocaleDateString(undefined, {
                year: "numeric",
                month: "short",
                day: "numeric",
              })}
              .
            </p>
          ) : null}
        </div>
      </CollapsibleSection>

      <LegalCenterDialog
        open={legalOpen}
        onOpenChange={setLegalOpen}
        initialDoc={legalDoc}
      />

      {/* Replace Data on Import Confirmation */}
      <ConfirmDialog
        open={Boolean(pendingImport)}
        onOpenChange={(open) => {
          if (!open) setPendingImport(null);
        }}
        tone="destructive"
        icon={WarningIcon}
        title="Replace local study progress?"
        description={
          pendingImport ? (
            <>
              Importing this backup will replace your current device study data
              with{" "}
              <strong className="font-medium text-foreground">
                {pendingImportBookmarks}{" "}
                {pendingImportBookmarks === 1 ? "bookmark" : "bookmarks"},{" "}
                {pendingImport.mistakes.length}{" "}
                {pendingImport.mistakes.length === 1 ? "mistake" : "mistakes"},
                and {pendingImport.quizHistory.length} quiz{" "}
                {pendingImport.quizHistory.length === 1 ? "session" : "sessions"}
              </strong>
              . Your Supabase subjects, notes, and questions will not be
              affected.
            </>
          ) : null
        }
        cancelLabel="Cancel"
        confirmLabel="Replace & restore"
        onConfirm={handleConfirmImport}
      />

      {/* Clean Up Unreferenced Images Confirmation */}
      <ConfirmDialog
        open={cleanupImagesOpen}
        onOpenChange={setCleanupImagesOpen}
        tone="destructive"
        icon={DeleteIcon}
        title="Clean up unused images?"
        description="This scans your private image library and permanently deletes any uploaded images that are no longer referenced in any reviewer, flashcard, or question. Images actively in use will not be touched."
        confirmLabel="Remove unused images"
        loadingLabel="Cleaning up..."
        onConfirm={handleCleanupUnusedImages}
      />

      {/* Clear IndexedDB Cache Confirmation */}
      <ConfirmDialog
        open={clearCacheOpen}
        onOpenChange={setClearCacheOpen}
        tone="destructive"
        icon={Database}
        title="Clear cached content?"
        description="This removes cached reviewers and question banks from IndexedDB so fresh copies sync from Supabase. Your bookmarks, mistakes, and quiz history stay intact."
        confirmLabel="Clear cache"
        loadingLabel="Clearing cache..."
        onConfirm={handleClearCache}
      />

      {/* Clear Quiz History Confirmation */}
      <ConfirmDialog
        open={clearQuizHistoryOpen}
        onOpenChange={setClearQuizHistoryOpen}
        tone="destructive"
        icon={DeleteIcon}
        title="Clear quiz history?"
        description={`This removes all ${study.quizHistory.length} saved quiz scores from this browser. Your bookmarks, mistakes, and question bank stay intact.`}
        confirmLabel="Clear quiz history"
        onConfirm={handleClearQuizHistory}
      />

      {/* Reset Local Study Progress Confirmation */}
      <ConfirmDialog
        open={resetProgressOpen}
        onOpenChange={setResetProgressOpen}
        tone="destructive"
        icon={RotateCcw}
        title="Reset local study progress?"
        description="This removes your local bookmarks, mistakes, flashcard progress, recent reviewers, active quiz session, and quiz history on this browser. Your subjects, reviewers, and questions in Supabase remain untouched."
        confirmLabel="Reset local progress"
        onConfirm={handleResetProgress}
      />
    </div>
  );
}
