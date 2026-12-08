"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Play,
  Plus,
  RefreshCw,
} from "lucide-react";
import {
  BookmarksIcon,
  FlashcardsIcon,
  FOLION_ICON_TONES,
  MemorizeIcon,
  MistakesIcon,
  OfflineIcon,
  PracticeQuizIcon,
  ReviewersIcon,
  SubjectsIcon,
  UploadIcon,
} from "@/components/icons/folion-icons";
import {
  useCatalog,
  useHeaderUtilityActions,
  type HeaderUtilityAction,
} from "@/components/providers/workspace-provider";
import { useLocalStudy } from "@/hooks/use-local-study";
import {
  OVERVIEW_MAX_RECENT_REVIEWERS,
  OVERVIEW_MAX_SUBJECTS,
  selectRecentReviewersPreview,
  selectSubjectOverviewPreview,
} from "@/lib/study/dashboard-overview";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { OverviewBentoSkeleton } from "@/components/ui/skeletons";
import { EmptyState } from "@/components/ui/empty-state";
import { AdaptiveSheet } from "@/components/ui/adaptive-sheet";
import { WorkspaceStatsBar } from "@/components/dashboard/workspace-stats-bar";
import {
  CARD_GRID_GAP_CLASS,
  PAGE_STACK_CLASS,
} from "@/components/layout/page-header";
import { cn, formatRelativeDate } from "@/lib/utils";
import { normalizeSubjectHexColor } from "@/lib/subjects/colors";
import { notifyError, notifySuccess } from "@/lib/ui/toast";

export function OverviewBento() {
  const {
    catalog,
    source,
    loading,
    refreshing,
    error,
    refreshCatalog,
    topicsBySubject,
    questionCountBySubject,
    reviewerCountBySubject,
    subjectById,
    topicById,
  } = useCatalog();
  const study = useLocalStudy();
  const [insightsOpen, setInsightsOpen] = React.useState(false);

  const studyInsights = React.useMemo(() => {
    const history = study.quizHistory;
    const avgAccuracy =
      history.length > 0
        ? Math.round(
            history.reduce((sum, h) => sum + h.percentage, 0) / history.length
          )
        : null;

    const srsEntries = Object.values(study.srsProgress);
    let mastered = 0;
    let learning = 0;
    for (const s of srsEntries) {
      if (s.mastery === "mastered") mastered += 1;
      else learning += 1;
    }

    const topSubjects = [...(catalog?.subjects ?? [])]
      .map((s) => ({
        id: s.id,
        name: s.name,
        questions: questionCountBySubject.get(s.id) ?? 0,
        reviewers: reviewerCountBySubject.get(s.id) ?? 0,
      }))
      .sort((a, b) => b.questions - a.questions || b.reviewers - a.reviewers)
      .slice(0, 5);

    return {
      quizCount: history.length,
      avgAccuracy,
      masteredCards: mastered,
      inProgressCards: learning,
      topSubjects,
    };
  }, [
    study.quizHistory,
    study.srsProgress,
    catalog?.subjects,
    questionCountBySubject,
    reviewerCountBySubject,
  ]);

  const existingReviewerIds = React.useMemo(
    () => new Set((catalog?.reviewers ?? []).map((r) => r.id)),
    [catalog?.reviewers]
  );

  const recentReviewersPreview = React.useMemo(
    () =>
      selectRecentReviewersPreview(
        study.recentReviewers,
        existingReviewerIds,
        OVERVIEW_MAX_RECENT_REVIEWERS
      ),
    [study.recentReviewers, existingReviewerIds]
  );

  const subjectOverviewPreview = React.useMemo(
    () =>
      selectSubjectOverviewPreview(catalog?.subjects ?? [], {
        recentSubjects: study.recentSubjects,
        recentReviewers: study.recentReviewers,
        limit: OVERVIEW_MAX_SUBJECTS,
      }),
    [catalog?.subjects, study.recentSubjects, study.recentReviewers]
  );

  const handleRefresh = React.useCallback(async () => {
    try {
      await refreshCatalog();
      notifySuccess("Workspace synced", {
        description: "Subjects, reviewers, and counts are up to date.",
      });
    } catch (err) {
      notifyError("Unable to sync workspace", err);
    }
  }, [refreshCatalog]);

  const handleOpenInsights = React.useCallback(() => {
    setInsightsOpen(true);
  }, []);

  const isCatalogReady = Boolean(catalog);

  const headerUtilityActions = React.useMemo<HeaderUtilityAction[]>(
    () => [
      {
        id: "overview-insights",
        ariaLabel: "Open study insights",
        tooltip: "Detailed study insights",
        icon: "insights",
        onClick: handleOpenInsights,
        disabled: !isCatalogReady,
        accent: "brand",
      },
      {
        id: "overview-refresh",
        ariaLabel: refreshing ? "Syncing workspace" : "Refresh workspace",
        tooltip: refreshing ? "Syncing workspace..." : "Refresh workspace",
        icon: "refresh",
        onClick: () => {
          void handleRefresh();
        },
        disabled: refreshing || (loading && !isCatalogReady),
        spinning: refreshing,
      },
    ],
    [handleOpenInsights, handleRefresh, isCatalogReady, loading, refreshing]
  );

  useHeaderUtilityActions(headerUtilityActions);

  if (loading && !catalog) {
    return <OverviewBentoSkeleton />;
  }

  if (error && !catalog) {
    return (
      <EmptyState
        icon={OfflineIcon}
        title="Unable to load your workspace"
        description={error}
        action={
          <Button onClick={handleRefresh}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </Button>
        }
      />
    );
  }

  const totals = catalog?.totals ?? {
    subjects: 0,
    topics: 0,
    reviewers: 0,
    questions: 0,
  };

  const lastReviewer = recentReviewersPreview.items[0] ?? null;
  const totalBookmarks =
    study.bookmarkedReviewers.length + study.bookmarkedQuestions.length;
  const activeQuizAnswered = study.activeQuiz
    ? Object.keys(study.activeQuiz.answers).length
    : 0;
  const activeMemorizeSession = study.activeMemorizeSession;
  const hasActiveSession = Boolean(study.activeQuiz || activeMemorizeSession);

  return (
    <div className={PAGE_STACK_CLASS}>
      <h1 className="sr-only">Overview</h1>

      {source === "offline-cache" ? (
        <div className="-mt-1 -mb-1.5 flex items-center">
          <Badge variant="highlight" className="gap-1.5 py-0.5 px-2.5 text-[11px]">
            <OfflineIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Offline
          </Badge>
        </div>
      ) : null}

      {/* Row 1: Unified Compact Statistics Strip */}
      <WorkspaceStatsBar
        subjects={totals.subjects}
        topics={totals.topics}
        reviewers={totals.reviewers}
        questions={totals.questions}
      />

      {/* Row 2: Continue Reviewing + Mistakes & Bookmarks */}
      <section aria-label="Study actions" className={cn("grid grid-cols-1 lg:grid-cols-12", CARD_GRID_GAP_CLASS)}>
        <Card className="lg:col-span-7 flex flex-col justify-between">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-lg sm:text-xl font-semibold">
                Continue reviewing
              </CardTitle>
              {hasActiveSession ? (
                <Badge variant="brand">Session in progress</Badge>
              ) : null}
            </div>
          </CardHeader>

          <CardContent className="space-y-5">
            {study.activeQuiz ? (
              <div className="rounded-[18px] border border-brand/25 bg-brand-soft/60 p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <p className="text-xs font-medium uppercase tracking-wide text-brand-text">
                      Unfinished {study.activeQuiz.config.mode === "exam" ? "Exam" : "Practice"} Quiz
                    </p>
                    <p className="text-base font-medium text-foreground">
                      {study.activeQuiz.sourceLabel || "Active Practice Session"}
                    </p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {activeQuizAnswered} of {study.activeQuiz.questions.length} answered
                    </p>
                  </div>
                  <Button asChild size="default" className="shrink-0">
                    <Link href="/quiz" prefetch={false}>
                      <Play className="h-4 w-4" aria-hidden="true" />
                      Resume quiz
                    </Link>
                  </Button>
                </div>
              </div>
            ) : activeMemorizeSession ? (
              <div className="rounded-[18px] border border-brand/25 bg-brand-soft/60 p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-medium uppercase tracking-wide text-brand-text">
                      Unfinished Memorize Session
                    </p>
                    <p className="truncate text-base font-medium text-foreground">
                      {activeMemorizeSession.sourceLabel || "Active Memorize Session"}
                    </p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {activeMemorizeSession.completedItemIds.length} of{" "}
                      {activeMemorizeSession.items.length} items practiced
                    </p>
                  </div>
                  <Button asChild size="default" className="shrink-0">
                    <Link href="/memorize" prefetch={false}>
                      <Play className="h-4 w-4" aria-hidden="true" />
                      Resume memorizing
                    </Link>
                  </Button>
                </div>
              </div>
            ) : lastReviewer ? (
              <div className="rounded-[18px] border border-border bg-surface-subtle p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">
                      Last opened reviewer ·{" "}
                      {formatRelativeDate(new Date(lastReviewer.openedAt).toISOString())}
                    </p>
                    <p className="truncate text-base font-medium text-foreground">
                      {lastReviewer.title}
                    </p>
                    <p className="truncate text-xs text-subtle-foreground">
                      {[
                        subjectById.get(lastReviewer.subjectId)?.name,
                        topicById.get(lastReviewer.topicId)?.name,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <Button asChild size="default" className="shrink-0">
                    <Link href={`/reviewers/${lastReviewer.reviewerId}`} prefetch={false}>
                      Open notes
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
              </div>
            ) : totals.subjects === 0 ? (
              <div className="rounded-[18px] border border-border bg-surface-subtle p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <p className="text-base font-medium text-foreground">
                      Start your study workspace
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Create your first subject to add notes and questions.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button asChild variant="brand">
                      <Link href="/import" prefetch={false}>
                        <UploadIcon className="h-4 w-4" aria-hidden="true" />
                        Smart Import
                      </Link>
                    </Button>
                    <Button asChild variant="outline">
                      <Link href="/subjects?new=1" prefetch={false}>
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        New subject
                      </Link>
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Link
                href="/quiz"
                prefetch={false}
                className="group flex items-center justify-between gap-3 rounded-[18px] border border-border bg-card px-4 py-4 transition-colors duration-150 hover:border-border-strong hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <PracticeQuizIcon
                    className={cn(
                      "h-[24px] w-[24px] shrink-0 transition-transform duration-200 ease-out group-hover:scale-[1.06] group-active:scale-95 motion-reduce:transform-none",
                      FOLION_ICON_TONES.quiz
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">Practice Quiz</p>
                    <p className="truncate text-xs text-muted-foreground">Practice or Exam</p>
                  </div>
                </div>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-subtle-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground"
                  aria-hidden="true"
                />
              </Link>

              <Link
                href="/flashcards"
                prefetch={false}
                className="group flex items-center justify-between gap-3 rounded-[18px] border border-border bg-card px-4 py-4 transition-colors duration-150 hover:border-border-strong hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FlashcardsIcon
                    className={cn(
                      "h-[24px] w-[24px] shrink-0 transition-transform duration-200 ease-out group-hover:scale-[1.06] group-active:scale-95 motion-reduce:transform-none",
                      FOLION_ICON_TONES.flashcards
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">Flashcards</p>
                    <p className="truncate text-xs text-muted-foreground">Active recall cards</p>
                  </div>
                </div>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-subtle-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground"
                  aria-hidden="true"
                />
              </Link>

              <Link
                href="/memorize"
                prefetch={false}
                className="group flex items-center justify-between gap-3 rounded-[18px] border border-border bg-card px-4 py-4 transition-colors duration-150 hover:border-border-strong hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <MemorizeIcon
                    className={cn(
                      "h-[24px] w-[24px] shrink-0 transition-transform duration-200 ease-out group-hover:scale-[1.06] group-active:scale-95 motion-reduce:transform-none",
                      FOLION_ICON_TONES.memorize
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">Memorize</p>
                    <p className="truncate text-xs text-muted-foreground">Guided recall</p>
                  </div>
                </div>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-subtle-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground"
                  aria-hidden="true"
                />
              </Link>
            </div>
          </CardContent>
        </Card>

        <div className={cn("grid grid-cols-1 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1", CARD_GRID_GAP_CLASS)}>
          <Link href="/mistakes" prefetch={false} className="group block focus-visible:outline-none">
            <Card className="h-full transition-colors duration-150 group-hover:border-border-strong group-focus-visible:ring-2 group-focus-visible:ring-ring">
              <CardContent className="flex items-center justify-between gap-4 p-5 sm:p-6">
                <div className="flex items-center gap-4 min-w-0">
                  <MistakesIcon
                    className={cn(
                      "h-7 w-7 shrink-0 transition-transform duration-200 ease-out group-hover:scale-[1.06] group-active:scale-95 motion-reduce:transform-none",
                      FOLION_ICON_TONES.mistakes
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-base font-medium text-foreground">Mistakes</p>
                    <p className="truncate text-sm text-muted-foreground">
                      {study.hydrated && study.mistakes.length > 0
                        ? `${study.mistakes.length} ${
                            study.mistakes.length === 1 ? "question" : "questions"
                          } to review`
                        : "No missed questions yet"}
                    </p>
                  </div>
                </div>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-subtle-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground"
                  aria-hidden="true"
                />
              </CardContent>
            </Card>
          </Link>

          <Link href="/bookmarks" prefetch={false} className="group block focus-visible:outline-none">
            <Card className="h-full transition-colors duration-150 group-hover:border-border-strong group-focus-visible:ring-2 group-focus-visible:ring-ring">
              <CardContent className="flex items-center justify-between gap-4 p-5 sm:p-6">
                <div className="flex items-center gap-4 min-w-0">
                  <BookmarksIcon
                    className={cn(
                      "h-7 w-7 shrink-0 transition-transform duration-200 ease-out group-hover:scale-[1.06] group-active:scale-95 motion-reduce:transform-none",
                      FOLION_ICON_TONES.bookmarks
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-base font-medium text-foreground">Bookmarks</p>
                    <p className="truncate text-sm text-muted-foreground">
                      {study.hydrated && totalBookmarks > 0
                        ? `${study.bookmarkedReviewers.length} reviewers · ${study.bookmarkedQuestions.length} questions`
                        : "No saved items yet"}
                    </p>
                  </div>
                </div>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-subtle-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground"
                  aria-hidden="true"
                />
              </CardContent>
            </Card>
          </Link>
        </div>
      </section>

      {/* Row 3: Subject Overview (max 3, recency-prioritized) + Recently Opened (max 3) */}
      <section aria-label="Subjects and recent notes" className={cn("grid grid-cols-1 lg:grid-cols-12", CARD_GRID_GAP_CLASS)}>
        <Card className="lg:col-span-7 flex flex-col">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-x-2 gap-y-1.5 space-y-0 pb-3.5">
            <div className="flex items-center gap-2 min-w-0">
              <CardTitle className="whitespace-nowrap text-base sm:text-lg font-semibold">
                Subject overview
              </CardTitle>
              {subjectOverviewPreview.remainingCount > 0 ? (
                <span className="shrink-0 rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-subtle-foreground tabular-nums">
                  {subjectOverviewPreview.items.length} of{" "}
                  {subjectOverviewPreview.totalCount}
                </span>
              ) : null}
            </div>
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="shrink-0 px-2.5 text-xs sm:px-3 sm:text-sm"
            >
              <Link href="/subjects" prefetch={false} aria-label="Manage subjects">
                <span>
                  Manage<span className="hidden sm:inline"> subjects</span>
                </span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col justify-between">
            {subjectOverviewPreview.items.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-[16px] border border-dashed border-border px-5 py-10 text-center">
                <SubjectsIcon className={cn("mb-3 h-8 w-8", FOLION_ICON_TONES.subjects)} aria-hidden="true" />
                <p className="text-sm font-medium text-foreground">No subjects yet</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Create your first subject to organize topics, notes, and practice questions.
                </p>
                <Button asChild size="sm" className="mt-4">
                  <Link href="/subjects?new=1" prefetch={false}>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    New subject
                  </Link>
                </Button>
              </div>
            ) : (
              <>
                <div className="space-y-2.5">
                  {subjectOverviewPreview.items.map((subject) => {
                    const topicCount = topicsBySubject.get(subject.id)?.length ?? 0;
                    const reviewerCount = reviewerCountBySubject.get(subject.id) ?? 0;
                    const questionCount = questionCountBySubject.get(subject.id) ?? 0;
                    const subjectColor = normalizeSubjectHexColor(subject.color);
                    return (
                      <Link
                        key={subject.id}
                        href={`/subjects/${subject.id}`}
                        prefetch={false}
                        className="group flex flex-col gap-2 rounded-[16px] border border-border bg-surface-subtle/60 p-3.5 sm:p-4 transition-colors duration-150 hover:border-border-strong hover:bg-surface-subtle sm:flex-row sm:items-center sm:justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div className="flex min-w-0 items-start gap-2.5">
                          {subjectColor ? (
                            <span
                              aria-hidden="true"
                              style={{ backgroundColor: subjectColor }}
                              className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-background"
                            />
                          ) : null}
                          <div className="min-w-0">
                            <p className="truncate text-[15px] font-medium text-foreground group-hover:text-brand-text transition-colors">
                              {subject.name}
                            </p>
                            {subject.description ? (
                              <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                                {subject.description}
                              </p>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                          <Badge variant="default">
                            {topicCount} {topicCount === 1 ? "topic" : "topics"}
                          </Badge>
                          <Badge variant="default">
                            {reviewerCount} {reviewerCount === 1 ? "note" : "notes"}
                          </Badge>
                          <Badge variant="brand">
                            {questionCount} {questionCount === 1 ? "Q" : "Qs"}
                          </Badge>
                        </div>
                      </Link>
                    );
                  })}
                </div>

                {subjectOverviewPreview.remainingCount > 0 ? (
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/65 pt-2.5 text-xs text-subtle-foreground">
                    <span className="tabular-nums">
                      +{subjectOverviewPreview.remainingCount} more{" "}
                      {subjectOverviewPreview.remainingCount === 1
                        ? "subject"
                        : "subjects"}{" "}
                      in library
                    </span>
                    <Link
                      href="/subjects"
                      prefetch={false}
                      className="inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-brand-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                    >
                      View all subjects
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  </div>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5 flex flex-col">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-x-2 gap-y-1.5 space-y-0 pb-3.5">
            <div className="flex items-center gap-2 min-w-0">
              <CardTitle className="whitespace-nowrap text-base sm:text-lg font-semibold">
                Recently opened
              </CardTitle>
              {recentReviewersPreview.remainingCount > 0 ? (
                <span className="shrink-0 rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-subtle-foreground tabular-nums">
                  {recentReviewersPreview.items.length} of{" "}
                  {recentReviewersPreview.totalCount}
                </span>
              ) : null}
            </div>
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="shrink-0 px-2.5 text-xs sm:px-3 sm:text-sm"
            >
              <Link href="/reviewers" prefetch={false}>
                All notes
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col justify-between">
            {recentReviewersPreview.items.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-[16px] border border-dashed border-border px-5 py-10 text-center">
                <ReviewersIcon className={cn("mb-3 h-8 w-8", FOLION_ICON_TONES.reviewers)} aria-hidden="true" />
                <p className="text-sm font-medium text-foreground">No recent reviewers yet</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Notes you open will appear here for one-click return.
                </p>
              </div>
            ) : (
              <>
                <ul className="space-y-2.5">
                  {recentReviewersPreview.items.map((entry) => (
                    <li key={entry.reviewerId}>
                      <Link
                        href={`/reviewers/${entry.reviewerId}`}
                        prefetch={false}
                        className="group flex items-start justify-between gap-3 rounded-[16px] border border-border p-3.5 transition-colors duration-150 hover:border-border-strong hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div className="min-w-0">
                          <p className="line-clamp-1 text-sm font-medium text-foreground group-hover:text-brand-text transition-colors">
                            {entry.title}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-muted-foreground">
                            {[
                              subjectById.get(entry.subjectId)?.name,
                              topicById.get(entry.topicId)?.name,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        </div>
                        <span className="shrink-0 text-[11px] text-subtle-foreground">
                          {formatRelativeDate(new Date(entry.openedAt).toISOString())}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>

                {recentReviewersPreview.remainingCount > 0 ? (
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/65 pt-2.5 text-xs text-subtle-foreground">
                    <span className="tabular-nums">
                      +{recentReviewersPreview.remainingCount} more recent{" "}
                      {recentReviewersPreview.remainingCount === 1
                        ? "note"
                        : "notes"}
                    </span>
                    <Link
                      href="/reviewers"
                      prefetch={false}
                      className="inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-brand-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                    >
                      View all notes
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  </div>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>
      </section>
      {/* On-Demand Detailed Study Insights Sheet */}
      <AdaptiveSheet
        open={insightsOpen}
        onOpenChange={setInsightsOpen}
        title="Study insights"
        description="On-demand overview of your workspace coverage and local study progress."
        size="md"
      >
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 tabular-nums">
            <div className="rounded-[16px] border border-border bg-surface-subtle/55 p-3">
              <p className="text-[11px] text-muted-foreground">Avg accuracy</p>
              <p className="mt-1 text-lg font-semibold text-foreground">
                {studyInsights.avgAccuracy !== null
                  ? `${studyInsights.avgAccuracy}%`
                  : "—"}
              </p>
            </div>
            <div className="rounded-[16px] border border-border bg-surface-subtle/55 p-3">
              <p className="text-[11px] text-muted-foreground">Quiz runs</p>
              <p className="mt-1 text-lg font-semibold text-foreground">
                {studyInsights.quizCount}
              </p>
            </div>
            <div className="rounded-[16px] border border-border bg-surface-subtle/55 p-3">
              <p className="text-[11px] text-muted-foreground">Cards mastered</p>
              <p className="mt-1 text-lg font-semibold text-success-text">
                {studyInsights.masteredCards}
              </p>
            </div>
            <div className="rounded-[16px] border border-border bg-surface-subtle/55 p-3">
              <p className="text-[11px] text-muted-foreground">Mistakes open</p>
              <p className="mt-1 text-lg font-semibold text-highlight-text">
                {study.mistakes.length}
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-subtle-foreground">
              Library breakdown
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
              <div className="flex items-center justify-between rounded-[14px] border border-border px-3 py-2.5">
                <span className="text-muted-foreground">Subjects</span>
                <span className="font-semibold text-foreground">{totals.subjects}</span>
              </div>
              <div className="flex items-center justify-between rounded-[14px] border border-border px-3 py-2.5">
                <span className="text-muted-foreground">Topics</span>
                <span className="font-semibold text-foreground">{totals.topics}</span>
              </div>
              <div className="flex items-center justify-between rounded-[14px] border border-border px-3 py-2.5">
                <span className="text-muted-foreground">Reviewer notes</span>
                <span className="font-semibold text-foreground">{totals.reviewers}</span>
              </div>
              <div className="flex items-center justify-between rounded-[14px] border border-border px-3 py-2.5">
                <span className="text-muted-foreground">Questions</span>
                <span className="font-semibold text-foreground">{totals.questions}</span>
              </div>
            </div>
          </div>

          {studyInsights.topSubjects.length > 0 ? (
            <div className="space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-subtle-foreground">
                Top subjects by coverage
              </p>
              <ul className="space-y-2">
                {studyInsights.topSubjects.map((s) => (
                  <li
                    key={s.id}
                    className="flex items-center justify-between gap-3 rounded-[14px] border border-border bg-surface-subtle/40 px-3.5 py-2.5 text-sm"
                  >
                    <span className="truncate font-medium text-foreground">
                      {s.name}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {s.reviewers} {s.reviewers === 1 ? "note" : "notes"} ·{" "}
                      {s.questions} {s.questions === 1 ? "Q" : "Qs"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </AdaptiveSheet>
    </div>
  );
}
