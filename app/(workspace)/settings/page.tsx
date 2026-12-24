"use client";

import * as React from "react";
import {
  Bug,
  Check,
  Database,
  Download,
  History,
  Image as ImageIcon,
  Lightbulb,
  Monitor,
  Moon,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from "lucide-react";
import {
  DeleteIcon,
  LegalDocumentIcon,
  PrivacyDocIcon,
  SoundIcon,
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
import { exportTextFileWithFallback } from "@/lib/import/clipboard";
import { SoundSettingsCard } from "@/components/settings/sound-settings-card";
import { OfflineAccessCard } from "@/components/settings/offline-access-card";
import { SupportEmailSheet } from "@/components/settings/support-email-sheet";
import type {
  LocalStudyExportPayload,
  QuizPreferences,
  ThemePreference,
} from "@/types/storage";
import { deleteOwnAccountAction } from "@/features/auth/actions";
import { PasswordInput } from "@/components/auth/password-input";
import { clearServiceWorkerCaches } from "@/components/pwa/pwa-runtime";
import { navigateAcrossAuthBoundary } from "@/lib/routing/auth-navigation";
import { Input } from "@/components/ui/input";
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
import { AdaptiveSheet } from "@/components/ui/adaptive-sheet";
import { ConfigRow, ConfigRowGroup } from "@/components/ui/config-row";
import { ModalActionFooter } from "@/components/ui/modal-action-footer";
import { PAGE_STACK_CLASS, PageHeader } from "@/components/layout/page-header";
import { cn, formatRelativeDate } from "@/lib/utils";
import { SUPPORT_EMAIL, type SupportTopic } from "@/lib/support";

const THEME_OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

type ActiveSettingsSheet =
  | "appearance"
  | "sound"
  | "study"
  | "backup"
  | "storage"
  | "cache"
  | "support"
  | "delete-account"
  | null;

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { userId, refreshCatalog } = useCatalog();
  const { legalConsent } = useWorkspaceAuth();
  const study = useLocalStudy();
  const [activeSheet, setActiveSheet] =
    React.useState<ActiveSettingsSheet>(null);
  const [supportTopic, setSupportTopic] = React.useState<SupportTopic>("bug");
  const [legalOpen, setLegalOpen] = React.useState(false);
  const [legalDoc, setLegalDoc] = React.useState<LegalDocId>("terms");
  const [deletePassword, setDeletePassword] = React.useState("");
  const [deleteConfirmText, setDeleteConfirmText] = React.useState("");
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const [isDeletingAccount, setIsDeletingAccount] = React.useState(false);
  const deleteLockRef = React.useRef(false);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("deleteAccount") !== "1") return;
    const frame = window.requestAnimationFrame(() => {
      setActiveSheet("delete-account");
    });
    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, []);

  const openSupport = (topic: SupportTopic) => {
    setSupportTopic(topic);
    setActiveSheet("support");
  };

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
      // Needs the server; offline the local numbers still show.
      getMyStorageUsageAction().catch(() => null),
    ]);
    setCacheStats(stats);
    setImageCacheStats(imgCache);
    if (usageRes?.ok && usageRes.data) {
      setStorageUsage(usageRes.data);
    }
  }, [userId]);

  React.useEffect(() => {
    let cancelled = false;
    void Promise.all([
      getCacheStats(userId),
      getImageCacheStats(userId),
      getMyStorageUsageAction().catch(() => null),
    ]).then(([stats, imgCache, usageRes]) => {
      if (cancelled) return;
      setCacheStats(stats);
      setImageCacheStats(imgCache);
      if (usageRes?.ok && usageRes.data) {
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

  const handleExport = async () => {
    const payload = exportLocalStudyData(userId);
    // The native apps ignore blob downloads, so they use the share sheet.
    const result = await exportTextFileWithFallback(
      `folionz-study-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
      "application/json"
    );
    if (result.ok) {
      notifySuccess("Study backup exported", {
        description:
          result.method === "copy-fallback"
            ? "Copied as JSON. Paste it into a file to keep it."
            : "Saved as a validated JSON file on your device.",
      });
    } else if (result.method !== "share") {
      playSound("error");
      notifyError("Export failed", "Your backup couldn't be saved. Try again.");
    }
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

  const resetDeleteAccountForm = () => {
    setDeletePassword("");
    setDeleteConfirmText("");
    setDeleteError(null);
  };

  const handleDeleteAccount = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (deleteLockRef.current) return;
    deleteLockRef.current = true;
    setIsDeletingAccount(true);
    setDeleteError(null);

    try {
      const res = await deleteOwnAccountAction({
        password: deletePassword,
        confirmation: deleteConfirmText,
      });

      if (!res.ok) {
        deleteLockRef.current = false;
        setIsDeletingAccount(false);
        playSound("error");
        setDeleteError(res.error ?? "Unable to delete your account.");
        return;
      }

      // Wipe local device data & caches before leaving the authenticated boundary
      resetLocalStudyProgress(userId);
      revokeAllStudyImageObjectUrls();
      await Promise.allSettled([
        clearAllContentCache(),
        clearServiceWorkerCaches(),
      ]);

      navigateAcrossAuthBoundary("/login?deleted=1");
    } catch {
      deleteLockRef.current = false;
      setIsDeletingAccount(false);
      playSound("error");
      setDeleteError(
        "Unable to reach the server right now. Check your connection and try again."
      );
    }
  };

  const pendingImportBookmarks = pendingImport
    ? pendingImport.bookmarkedReviewers.length +
      pendingImport.bookmarkedQuestions.length
    : 0;

  const themeLabel =
    THEME_OPTIONS.find((opt) => opt.value === theme)?.label ?? "System";
  const ThemeIcon =
    THEME_OPTIONS.find((opt) => opt.value === theme)?.icon ?? Monitor;

  const soundPrefs = study.soundPreferences;
  const soundSummary =
    !soundPrefs.enabled || soundPrefs.volume === 0
      ? "Muted"
      : `On · ${soundPrefs.volume}%`;

  const studySummary = `${
    prefs.defaultMode === "exam" ? "Exam" : "Practice"
  } · ${prefs.defaultQuestionCount} Qs${
    prefs.defaultTimeLimitMinutes ? ` · ${prefs.defaultTimeLimitMinutes}m` : ""
  }`;

  const totalLocalBookmarks =
    study.bookmarkedReviewers.length + study.bookmarkedQuestions.length;
  const localProgressSummary = `${totalLocalBookmarks} saved · ${study.quizHistory.length} ${
    study.quizHistory.length === 1 ? "quiz" : "quizzes"
  }`;

  const storageSummary = storageUsage
    ? `${formatBytes(storageUsage.usedBytes)} / ${formatBytes(
        storageUsage.quotaBytes || getUserImageQuotaBytes()
      )}`
    : "Loading...";

  const cacheSummary = cacheStats
    ? `${cacheStats.reviewerCount} notes · ${cacheStats.totalCachedQuestions} Qs`
    : "Loading...";

  return (
    <div className={cn("mx-auto w-full max-w-[760px]", PAGE_STACK_CLASS)}>
      <PageHeader title="Settings" />

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        onChange={handleImportFile}
        className="sr-only"
        aria-label="Import local study progress JSON file"
      />

      {/* Preferences Group */}
      <ConfigRowGroup heading="Preferences">
        <ConfigRow
          label="Appearance"
          value={themeLabel}
          icon={ThemeIcon}
          onClick={() => setActiveSheet("appearance")}
        />
        <ConfigRow
          label="Sound & feedback"
          value={soundSummary}
          icon={SoundIcon}
          tone={soundPrefs.enabled && soundPrefs.volume > 0 ? "accent" : "default"}
          onClick={() => setActiveSheet("sound")}
        />
        <ConfigRow
          label="Default study preferences"
          value={studySummary}
          icon={SlidersHorizontal}
          onClick={() => setActiveSheet("study")}
        />
      </ConfigRowGroup>

      {/* Data & Storage Group */}
      <ConfigRowGroup heading="Data & storage">
        <ConfigRow
          label="Local study progress"
          hint="Export or restore bookmarks, mistakes, and history"
          value={localProgressSummary}
          icon={Download}
          onClick={() => setActiveSheet("backup")}
        />
        <ConfigRow
          label="Private Cloudflare R2 storage"
          hint={
            storageUsage
              ? `${storageUsage.imageCount} uploaded ${
                  storageUsage.imageCount === 1 ? "image" : "images"
                }`
              : "Account image quota and cleanup"
          }
          value={storageSummary}
          icon={ImageIcon}
          onClick={() => setActiveSheet("storage")}
        />
        <ConfigRow
          label="Cache & device storage"
          hint="Offline IndexedDB cache and reset controls"
          value={cacheSummary}
          icon={Database}
          onClick={() => setActiveSheet("cache")}
        />
      </ConfigRowGroup>

      {/* Help & Feedback Group */}
      <ConfigRowGroup heading="Help & feedback">
        <ConfigRow
          label="Report a bug"
          hint={SUPPORT_EMAIL}
          value="Email"
          icon={Bug}
          onClick={() => openSupport("bug")}
        />
        <ConfigRow
          label="Send a suggestion"
          hint={SUPPORT_EMAIL}
          value="Email"
          icon={Lightbulb}
          onClick={() => openSupport("suggestion")}
        />
      </ConfigRowGroup>

      {/* Legal & Privacy Group */}
      <ConfigRowGroup heading="Legal & privacy">
        <ConfigRow
          label="Terms & Conditions"
          hint={`Effective ${LEGAL_DATES.effectiveDate}`}
          value={`v${LEGAL_VERSIONS.terms}`}
          icon={LegalDocumentIcon}
          onClick={() => openLegal("terms")}
        />
        <ConfigRow
          label="Privacy Policy"
          hint="Data storage, cookies & privacy rights"
          value={`v${LEGAL_VERSIONS.privacy}`}
          icon={PrivacyDocIcon}
          onClick={() => openLegal("privacy")}
        />
      </ConfigRowGroup>

      {/* Account Management Group (needs the server, so hidden offline) */}
      <div data-requires-online>
      <ConfigRowGroup heading="Account">
        <ConfigRow
          label="Delete account"
          hint="Permanently remove your account, study materials, and uploaded images"
          value="Permanent"
          icon={DeleteIcon}
          tone="destructive"
          onClick={() => {
            resetDeleteAccountForm();
            setActiveSheet("delete-account");
          }}
        />
      </ConfigRowGroup>
      </div>

      {legalConsent ? (
        <p className="px-1 text-xs text-subtle-foreground tabular-nums">
          Accepted Terms v{legalConsent.termsVersion} &amp; Privacy v
          {legalConsent.privacyVersion} on{" "}
          {new Date(legalConsent.acceptedAt).toLocaleDateString(undefined, {
            year: "numeric",
            month: "short",
            day: "numeric",
          })}
          .
        </p>
      ) : null}

      <SupportEmailSheet
        open={activeSheet === "support"}
        topic={supportTopic}
        onClose={() => setActiveSheet(null)}
      />

      {/* Appearance Selection Sheet */}
      <AdaptiveSheet
        open={activeSheet === "appearance"}
        onOpenChange={(open) => setActiveSheet(open ? "appearance" : null)}
        title="Appearance"
        description="Choose how Folionz looks on this device."
        size="sm"
      >
        <div className="space-y-2">
          {THEME_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = theme === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={(event) => {
                  if (!active) {
                    playSound("themeSwitch");
                  }
                  const origin = extractElementOrigin(event.currentTarget, {
                    clientX: event.clientX,
                    clientY: event.clientY,
                  });
                  setTheme(opt.value, origin);
                }}
                aria-pressed={active}
                className={cn(
                  "flex w-full min-h-[52px] items-center justify-between gap-3 rounded-[12px] border px-4 py-3 text-sm font-medium transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.99] cursor-pointer",
                  active
                    ? "border-brand text-brand-text"
                    : "border-border bg-surface-subtle/50 text-foreground hover:border-border-strong hover:bg-surface-subtle"
                )}
              >
                <span className="inline-flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{opt.label}</span>
                </span>
                {active ? (
                  <Check className="h-4 w-4 shrink-0 text-brand-text" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>
      </AdaptiveSheet>

      {/* Sound & Feedback Sheet */}
      <AdaptiveSheet
        open={activeSheet === "sound"}
        onOpenChange={(open) => setActiveSheet(open ? "sound" : null)}
        title="Sound & feedback"
        description="Adjust Folionz's audio volume, startup chime, study feedback, and interface cues."
        size="md"
      >
        <SoundSettingsCard embedded />
      </AdaptiveSheet>

      {/* Default Study Preferences Sheet */}
      <AdaptiveSheet
        open={activeSheet === "study"}
        onOpenChange={(open) => setActiveSheet(open ? "study" : null)}
        title="Default study preferences"
        description="Defaults for quizzes and exams, and how flashcards are shown."
        size="md"
        footer={
          <ModalActionFooter layout="single">
            <Button type="button" onClick={() => setActiveSheet(null)}>
              Done
            </Button>
          </ModalActionFooter>
        }
      >
        <div className="space-y-5">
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

            <div className="flex items-center justify-between gap-4 pt-1 border-t border-border/75">
              <div className="min-w-0">
                <Label htmlFor="pref-smart-autoscroll" className="cursor-pointer">
                  Smart auto-scroll
                </Label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Automatically bring revealed answers, rating controls, and
                  active study questions into view.
                </p>
              </div>
              <Switch
                id="pref-smart-autoscroll"
                checked={prefs.smartAutoScroll}
                onCheckedChange={(checked) =>
                  updatePref("smartAutoScroll", checked)
                }
              />
            </div>

            <div className="flex items-center justify-between gap-4 pt-3 border-t border-border/75">
              <div className="min-w-0">
                <Label htmlFor="pref-flashcard-choices" className="cursor-pointer">
                  Multiple choice on flashcards
                </Label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Show the answer choices on the card. When off, the question is
                  on the front and the answer on the back.
                </p>
              </div>
              <Switch
                id="pref-flashcard-choices"
                checked={prefs.flashcardChoices}
                onCheckedChange={(checked) =>
                  updatePref("flashcardChoices", checked)
                }
              />
            </div>

            <div className="flex items-center justify-between gap-4 pt-3 border-t border-border/75">
              <div className="min-w-0">
                <Label
                  htmlFor="pref-flashcard-explanations"
                  className="cursor-pointer"
                >
                  Explanations on flashcards
                </Label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Show the explanation or card notes with the answer.
                </p>
              </div>
              <Switch
                id="pref-flashcard-explanations"
                checked={prefs.flashcardExplanations}
                onCheckedChange={(checked) =>
                  updatePref("flashcardExplanations", checked)
                }
              />
            </div>
          </div>
        </div>
      </AdaptiveSheet>

      {/* Local Backup & Restore Sheet */}
      <AdaptiveSheet
        open={activeSheet === "backup"}
        onOpenChange={(open) => setActiveSheet(open ? "backup" : null)}
        title="Local study progress"
        description="Back up or restore bookmarks, mistakes, and quiz history as JSON."
        size="sm"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
            <div className="rounded-[12px] border border-border bg-surface-subtle/55 p-3">
              <p className="text-base font-medium text-foreground">
                {totalLocalBookmarks}
              </p>
              <p className="text-xs text-muted-foreground">Bookmarks</p>
            </div>
            <div className="rounded-[12px] border border-border bg-surface-subtle/55 p-3">
              <p className="text-base font-medium text-foreground">
                {study.mistakes.length}
              </p>
              <p className="text-xs text-muted-foreground">Mistakes</p>
            </div>
            <div className="rounded-[12px] border border-border bg-surface-subtle/55 p-3">
              <p className="text-base font-medium text-foreground">
                {study.quizHistory.length}
              </p>
              <p className="text-xs text-muted-foreground">Quizzes</p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            <Button
              variant="outline"
              onClick={handleExport}
              className="h-11 w-full"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Export local progress
            </Button>

            <Button
              variant="outline"
              onClick={() => {
                setActiveSheet(null);
                fileInputRef.current?.click();
              }}
              className="h-11 w-full"
            >
              <UploadIcon className="h-4 w-4" aria-hidden="true" />
              Import local progress
            </Button>
          </div>
        </div>
      </AdaptiveSheet>

      {/* Private Cloudflare R2 Storage Sheet */}
      <AdaptiveSheet
        open={activeSheet === "storage"}
        onOpenChange={(open) => setActiveSheet(open ? "storage" : null)}
        title="Private Cloudflare R2 storage"
        description="Account image quota and browser cache usage."
        size="sm"
      >
        <div className="space-y-4">
          {storageUsage ? (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">
                    Account quota ({storageUsage.imageCount}{" "}
                    {storageUsage.imageCount === 1 ? "image" : "images"}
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
                <div className="h-0.5 w-full overflow-hidden rounded-full bg-border">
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

              <div className="rounded-[12px] border border-border bg-surface-subtle/55 px-3.5 py-3 text-xs text-muted-foreground">
                Local browser image cache:{" "}
                <strong className="font-medium text-foreground">
                  {imageCacheStats?.count ?? 0} images (
                  {formatBytes(imageCacheStats?.totalBytes ?? 0)})
                </strong>
              </div>

              <Button data-requires-online
                variant="destructiveOutline"
                onClick={() => {
                  setActiveSheet(null);
                  setCleanupImagesOpen(true);
                }}
                disabled={
                  storageUsage.imageCount === 0 &&
                  storageUsage.pendingBytes === 0
                }
                className="h-11 w-full"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Clean up unused images
              </Button>
            </>
          ) : (
            <Skeleton className="h-20 w-full rounded-[12px]" />
          )}
        </div>
      </AdaptiveSheet>

      {/* Cache & Device Data Sheet */}
      <AdaptiveSheet
        open={activeSheet === "cache"}
        onOpenChange={(open) => setActiveSheet(open ? "cache" : null)}
        title="Cache & device storage"
        description="Download your reviewers for offline study and manage what is saved on this device."
        size="md"
      >
        <div className="space-y-5">
          {cacheStats ? (
            <div className="grid grid-cols-3 gap-2.5 tabular-nums">
              <div className="rounded-[12px] border border-border bg-surface-subtle/55 p-3">
                <p className="text-xs text-muted-foreground">Reviewers</p>
                <p className="mt-1 text-lg font-medium text-foreground">
                  {cacheStats.reviewerCount}
                </p>
              </div>
              <div className="rounded-[12px] border border-border bg-surface-subtle/55 p-3">
                <p className="text-xs text-muted-foreground">Questions</p>
                <p className="mt-1 text-lg font-medium text-foreground">
                  {cacheStats.totalCachedQuestions}
                </p>
              </div>
              <div className="rounded-[12px] border border-border bg-surface-subtle/55 p-3">
                <p className="text-xs text-muted-foreground">Synced</p>
                <p className="mt-1 text-xs font-medium text-foreground">
                  {cacheStats.catalogCachedAt
                    ? formatRelativeDate(
                        new Date(cacheStats.catalogCachedAt).toISOString()
                      )
                    : "Not cached"}
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2.5">
              <Skeleton className="h-[68px] rounded-[12px]" />
              <Skeleton className="h-[68px] rounded-[12px]" />
              <Skeleton className="h-[68px] rounded-[12px]" />
            </div>
          )}

          <OfflineAccessCard onDownloaded={() => void loadStats()} />

          <div className="flex flex-col gap-2.5 border-t border-border pt-4">
            <Button
              variant="destructiveOutline"
              onClick={() => {
                setActiveSheet(null);
                setClearCacheOpen(true);
              }}
              className="h-11 w-full"
            >
              <Database className="h-4 w-4" aria-hidden="true" />
              Clear cached content
            </Button>

            {study.quizHistory.length > 0 ? (
              <Button
                variant="destructiveOutline"
                onClick={() => {
                  setActiveSheet(null);
                  setClearQuizHistoryOpen(true);
                }}
                className="h-11 w-full"
              >
                <History className="h-4 w-4" aria-hidden="true" />
                Clear quiz history ({study.quizHistory.length})
              </Button>
            ) : null}

            <Button
              variant="destructiveOutline"
              onClick={() => {
                setActiveSheet(null);
                setResetProgressOpen(true);
              }}
              className="h-11 w-full"
            >
              <DeleteIcon className="h-4 w-4" aria-hidden="true" />
              Reset local study progress
            </Button>
          </div>
        </div>
      </AdaptiveSheet>

      {/* Delete Account Sheet */}
      <AdaptiveSheet
        open={activeSheet === "delete-account"}
        onOpenChange={(open) => {
          if (isDeletingAccount) return;
          if (!open) {
            resetDeleteAccountForm();
          }
          setActiveSheet(open ? "delete-account" : null);
        }}
        title="Delete your account?"
        description="This permanently deletes your Folionz account and cannot be undone."
        size="sm"
      >
        <form onSubmit={handleDeleteAccount} className="space-y-4" noValidate>
          <div className="rounded-[12px] border border-destructive/40 px-3.5 py-3 text-xs leading-relaxed text-destructive-text">
            <p className="font-medium">What will be permanently deleted:</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>Your account credentials and authentication record</li>
              <li>
                All subjects, topics, reviewer notes, quiz questions, and
                flashcards
              </li>
              <li>
                All private images uploaded to Cloudflare R2 and legacy storage
              </li>
              <li>
                Local study progress, drafts, and offline caches on this device
              </li>
            </ul>
          </div>

          {deleteError ? (
            <div
              role="alert"
              className="rounded-[12px] border border-destructive/40 px-3.5 py-2.5 text-xs text-destructive-text"
            >
              {deleteError}
            </div>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="delete-account-password">Current password</Label>
            <PasswordInput
              id="delete-account-password"
              autoComplete="current-password"
              placeholder="Enter your current password"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              disabled={isDeletingAccount}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="delete-account-confirm">
              Type <span className="font-medium text-foreground">DELETE</span>{" "}
              to confirm
            </Label>
            <Input
              id="delete-account-confirm"
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              placeholder="DELETE"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              disabled={isDeletingAccount}
              required
            />
          </div>

          <ModalActionFooter layout="pair">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                resetDeleteAccountForm();
                setActiveSheet(null);
              }}
              disabled={isDeletingAccount}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="destructive"
              loading={isDeletingAccount}
              loadingText="Deleting account..."
              disabled={
                isDeletingAccount ||
                deletePassword.length === 0 ||
                deleteConfirmText.trim() !== "DELETE"
              }
            >
              Delete permanently
            </Button>
          </ModalActionFooter>
        </form>
      </AdaptiveSheet>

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
