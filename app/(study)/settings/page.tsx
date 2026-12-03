"use client";

import * as React from "react";
import {
  Database,
  Download,
  Monitor,
  Moon,
  RotateCcw,
  Sun,
  Trash2,
  Upload,
} from "lucide-react";
import { useTheme } from "@/components/providers/theme-provider";
import { useCatalog } from "@/components/providers/catalog-provider";
import { useLocalStudy } from "@/hooks/use-local-study";
import {
  clearAllContentCache,
  getCacheStats,
  type CacheStats,
} from "@/lib/cache/indexed-db";
import {
  exportLocalStudyData,
  importLocalStudyData,
  resetLocalStudyProgress,
  setQuizPreferences,
} from "@/lib/storage/local-store";
import type { QuizPreferences, ThemePreference } from "@/types/storage";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { cn, formatRelativeDate } from "@/lib/utils";
import { toast } from "sonner";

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
  const { refreshCatalog } = useCatalog();
  const study = useLocalStudy();

  const prefs = study.quizPreferences;
  const [cacheStats, setCacheStats] = React.useState<CacheStats | null>(null);
  const [clearingCache, setClearingCache] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const loadStats = React.useCallback(async () => {
    const stats = await getCacheStats();
    setCacheStats(stats);
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    void getCacheStats().then((stats) => {
      if (!cancelled) setCacheStats(stats);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const updatePref = <K extends keyof QuizPreferences>(
    key: K,
    value: QuizPreferences[K]
  ) => {
    const next = { ...prefs, [key]: value };
    setQuizPreferences(next);
    toast.success("Default quiz preferences saved");
  };

  const handleExport = () => {
    const payload = exportLocalStudyData();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `folio-study-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success("Local study data exported");
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      toast.error("Backup file is too large (maximum 2 MB).");
      return;
    }

    try {
      const text = await file.text();
      const result = importLocalStudyData(text);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setTheme(result.data.theme);
      toast.success("Study progress imported and restored");
    } catch {
      toast.error("Unable to read the selected file.");
    }
  };

  const handleClearCache = async () => {
    setClearingCache(true);
    try {
      await clearAllContentCache();
      await loadStats();
      toast.success("Cached reviewer content cleared");
      void refreshCatalog().then(loadStats).catch(() => {});
    } finally {
      setClearingCache(false);
    }
  };

  const handleResetProgress = () => {
    resetLocalStudyProgress();
    toast.success("Local study progress has been reset");
  };

  return (
    <div className="mx-auto max-w-[880px] space-y-6">
      <div>
        <h1 className="text-[28px] sm:text-[34px] font-semibold tracking-tight text-foreground">
          Settings
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage display preferences, quiz defaults, offline cache, and local study backups.
        </p>
      </div>

      {/* Appearance */}
      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>
            Choose light, dark, or match your operating system theme.
          </CardDescription>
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
                  onClick={() => setTheme(opt.value)}
                  aria-pressed={active}
                  className={cn(
                    "flex items-center justify-center gap-2.5 rounded-[16px] border px-4 py-3.5 text-sm font-medium transition-colors cursor-pointer min-h-[48px]",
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

      {/* Default Quiz Preferences */}
      <Card>
        <CardHeader>
          <CardTitle>Default quiz preferences</CardTitle>
          <CardDescription>
            Pre-fill new Practice Quiz sessions with your preferred study settings.
          </CardDescription>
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
                <SelectTrigger id="pref-mode">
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
                onValueChange={(v) => updatePref("defaultQuestionCount", Number(v))}
              >
                <SelectTrigger id="pref-count">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[5, 10, 15, 20, 30, 50].map((n) => (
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
                <SelectTrigger id="pref-timer">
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
              <div>
                <Label htmlFor="pref-randomize" className="cursor-pointer">
                  Randomize question order
                </Label>
                <p className="text-xs text-muted-foreground">
                  Shuffle selected questions when generating a quiz.
                </p>
              </div>
              <Switch
                id="pref-randomize"
                checked={prefs.randomizeOrder}
                onCheckedChange={(checked) => updatePref("randomizeOrder", checked)}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <Label htmlFor="pref-shuffle" className="cursor-pointer">
                  Shuffle answer choices
                </Label>
                <p className="text-xs text-muted-foreground">
                  Randomize multiple-choice options and matching pairs.
                </p>
              </div>
              <Switch
                id="pref-shuffle"
                checked={prefs.shuffleChoices}
                onCheckedChange={(checked) => updatePref("shuffleChoices", checked)}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Local Study Data Export & Import */}
      <Card>
        <CardHeader>
          <CardTitle>Local study data</CardTitle>
          <CardDescription>
            Export or restore your bookmarks, mistakes, flashcard progress, recent reviewers, and quiz history as a validated JSON file.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={handleExport}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Export study data
          </Button>

          <Button
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Import study data
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="sr-only"
            aria-label="Import study data JSON file"
          />
        </CardContent>
      </Card>

      {/* Cache & Destructive Actions */}
      <Card>
        <CardHeader>
          <CardTitle>Storage &amp; cache management</CardTitle>
          <CardDescription>
            Reviewer notes and question banks are cached in IndexedDB to minimize network usage and keep previously opened content usable offline.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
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
          ) : null}

          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" disabled={clearingCache}>
                  <Database className="h-4 w-4" aria-hidden="true" />
                  Clear cached content
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Clear cached reviewer content?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This clears locally cached reviewers and question banks in IndexedDB so fresh copies are fetched on next open. Your bookmarks, mistakes, and quiz history will remain intact.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={handleClearCache}>
                    Clear cache
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>

            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructiveOutline">
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Reset study progress
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Reset all local study progress?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This permanently deletes your bookmarks, mistakes, flashcard progress, recent reviewers, active quiz session, and quiz history from this browser. Consider exporting a backup first.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction destructive onClick={handleResetProgress}>
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    Reset progress
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
