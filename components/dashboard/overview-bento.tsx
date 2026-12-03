"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  BookOpen,
  ClipboardCheck,
  Clock,
  FileText,
  HelpCircle,
  Layers,
  Play,
  Plus,
  RefreshCw,
  WifiOff,
} from "lucide-react";
import { useCatalog } from "@/components/providers/workspace-provider";
import { useLocalStudy } from "@/hooks/use-local-study";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { formatRelativeDate } from "@/lib/utils";
import { toast } from "sonner";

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

  const handleRefresh = async () => {
    try {
      await refreshCatalog();
      toast.success("Workspace synced");
    } catch {
      toast.error("Could not refresh workspace. Showing cached data.");
    }
  };

  if (loading && !catalog) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Skeleton className="h-9 w-44" />
          <Skeleton className="h-10 w-28 rounded-full" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Skeleton className="h-32 rounded-[22px]" />
          <Skeleton className="h-32 rounded-[22px]" />
          <Skeleton className="h-32 rounded-[22px]" />
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Skeleton className="h-60 rounded-[22px] lg:col-span-7" />
          <Skeleton className="h-60 rounded-[22px] lg:col-span-5" />
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Skeleton className="h-72 rounded-[22px] lg:col-span-7" />
          <Skeleton className="h-72 rounded-[22px] lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (error && !catalog) {
    return (
      <EmptyState
        icon={WifiOff}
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

  const validRecentReviewers = study.recentReviewers
    .filter((entry) =>
      catalog?.reviewers.some((r) => r.id === entry.reviewerId)
    )
    .slice(0, 5);

  const lastReviewer = validRecentReviewers[0] ?? null;
  const totalBookmarks =
    study.bookmarkedReviewers.length + study.bookmarkedQuestions.length;
  const activeQuizAnswered = study.activeQuiz
    ? Object.keys(study.activeQuiz.answers).length
    : 0;

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[28px] sm:text-[34px] font-semibold leading-tight tracking-tight text-foreground">
            Overview
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your private subjects, Markdown reviewers, flashcards, and practice quizzes.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          {source === "offline-cache" ? (
            <Badge variant="highlight" className="gap-1.5 py-1 px-3">
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              Offline cache
            </Badge>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={refreshing}
            className="h-9"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            {refreshing ? "Syncing..." : "Refresh"}
          </Button>
        </div>
      </div>

      {/* Row 1: Summary Metric Cards */}
      <section aria-label="Workspace totals" className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:gap-4">
        <Link href="/subjects" prefetch={false} className="group block focus-visible:outline-none">
          <Card className="h-full transition-colors duration-150 group-hover:border-border-strong group-focus-visible:ring-2 group-focus-visible:ring-ring">
            <CardContent className="flex items-start justify-between p-5 sm:p-6">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Total subjects</p>
                <p className="mt-2.5 text-[32px] sm:text-[38px] font-semibold leading-none tracking-tight tabular-nums text-foreground">
                  {totals.subjects}
                </p>
                <p className="mt-2 text-xs text-subtle-foreground">
                  {totals.topics} organized {totals.topics === 1 ? "topic" : "topics"}
                </p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-soft text-brand-text">
                <BookOpen className="h-5 w-5" aria-hidden="true" />
              </span>
            </CardContent>
          </Card>
        </Link>

        <Link href="/reviewers" prefetch={false} className="group block focus-visible:outline-none">
          <Card className="h-full transition-colors duration-150 group-hover:border-border-strong group-focus-visible:ring-2 group-focus-visible:ring-ring">
            <CardContent className="flex items-start justify-between p-5 sm:p-6">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Total reviewers</p>
                <p className="mt-2.5 text-[32px] sm:text-[38px] font-semibold leading-none tracking-tight tabular-nums text-foreground">
                  {totals.reviewers}
                </p>
                <p className="mt-2 text-xs text-subtle-foreground">
                  Personal study notes
                </p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-soft text-brand-text">
                <FileText className="h-5 w-5" aria-hidden="true" />
              </span>
            </CardContent>
          </Card>
        </Link>

        <Link href="/quiz" prefetch={false} className="group block focus-visible:outline-none">
          <Card className="h-full transition-colors duration-150 group-hover:border-border-strong group-focus-visible:ring-2 group-focus-visible:ring-ring">
            <CardContent className="flex items-start justify-between p-5 sm:p-6">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Total questions</p>
                <p className="mt-2.5 text-[32px] sm:text-[38px] font-semibold leading-none tracking-tight tabular-nums text-foreground">
                  {totals.questions}
                </p>
                <p className="mt-2 text-xs text-subtle-foreground">
                  Shared across quiz &amp; flashcards
                </p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-soft text-brand-text">
                <HelpCircle className="h-5 w-5" aria-hidden="true" />
              </span>
            </CardContent>
          </Card>
        </Link>
      </section>

      {/* Row 2: Continue Reviewing + Mistakes & Bookmarks */}
      <section aria-label="Study actions" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7 flex flex-col justify-between">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-lg sm:text-xl font-semibold">
                Continue reviewing
              </CardTitle>
              {study.activeQuiz ? (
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
              <div className="rounded-[18px] border border-border bg-surface-subtle p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <p className="text-base font-medium text-foreground">
                      Start building your study workspace
                    </p>
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      Create your first subject, add topics, write Markdown reviewer notes, and build your personal question bank.
                    </p>
                  </div>
                  <Button asChild className="shrink-0">
                    <Link href="/subjects?new=1" prefetch={false}>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      New subject
                    </Link>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="rounded-[18px] border border-border bg-surface-subtle p-4 sm:p-5">
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Open a reviewer note or launch a Practice Quiz from your question bank. Study progress stays stored locally on your device.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Link
                href="/quiz"
                prefetch={false}
                className="group flex items-center justify-between rounded-[18px] border border-border bg-card p-4 transition-colors duration-150 hover:border-border-strong hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                    <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-foreground">Practice Quiz</p>
                    <p className="text-xs text-muted-foreground">Practice or Exam mode</p>
                  </div>
                </div>
                <ArrowRight
                  className="h-4 w-4 text-subtle-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground"
                  aria-hidden="true"
                />
              </Link>

              <Link
                href="/flashcards"
                prefetch={false}
                className="group flex items-center justify-between rounded-[18px] border border-border bg-card p-4 transition-colors duration-150 hover:border-border-strong hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
                    <Layers className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-foreground">Flashcards</p>
                    <p className="text-xs text-muted-foreground">Active recall cards</p>
                  </div>
                </div>
                <ArrowRight
                  className="h-4 w-4 text-subtle-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground"
                  aria-hidden="true"
                />
              </Link>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1">
          <Link href="/mistakes" prefetch={false} className="group block focus-visible:outline-none">
            <Card className="h-full transition-colors duration-150 group-hover:border-border-strong group-focus-visible:ring-2 group-focus-visible:ring-ring">
              <CardContent className="flex items-center justify-between gap-4 p-5 sm:p-6">
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-highlight-soft text-highlight-text">
                    <AlertCircle className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-base font-medium text-foreground">Mistakes</p>
                    <p className="truncate text-sm text-muted-foreground">
                      {study.hydrated && study.mistakes.length > 0
                        ? `${study.mistakes.length} ${
                            study.mistakes.length === 1 ? "question" : "questions"
                          } to review`
                        : "Incorrect quiz questions appear here"}
                    </p>
                  </div>
                </div>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors group-hover:bg-surface-subtle group-hover:text-foreground">
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </CardContent>
            </Card>
          </Link>

          <Link href="/bookmarks" prefetch={false} className="group block focus-visible:outline-none">
            <Card className="h-full transition-colors duration-150 group-hover:border-border-strong group-focus-visible:ring-2 group-focus-visible:ring-ring">
              <CardContent className="flex items-center justify-between gap-4 p-5 sm:p-6">
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand-text">
                    <Bookmark className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-base font-medium text-foreground">Bookmarks</p>
                    <p className="truncate text-sm text-muted-foreground">
                      {study.hydrated && totalBookmarks > 0
                        ? `${study.bookmarkedReviewers.length} reviewers · ${study.bookmarkedQuestions.length} questions`
                        : "Save reviewers and tricky questions"}
                    </p>
                  </div>
                </div>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors group-hover:bg-surface-subtle group-hover:text-foreground">
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </CardContent>
            </Card>
          </Link>
        </div>
      </section>

      {/* Row 3: Subject Overview + Recently Opened */}
      <section aria-label="Subjects and recent notes" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-4">
            <CardTitle className="text-lg font-semibold">Subject overview</CardTitle>
            <Button asChild variant="ghost" size="sm">
              <Link href="/subjects" prefetch={false}>
                Manage subjects
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {!catalog || catalog.subjects.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-[16px] border border-dashed border-border px-5 py-10 text-center">
                <BookOpen className="mb-2.5 h-5 w-5 text-subtle-foreground" aria-hidden="true" />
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
              <div className="space-y-2.5">
                {catalog.subjects.slice(0, 5).map((subject) => {
                  const topicCount = topicsBySubject.get(subject.id)?.length ?? 0;
                  const reviewerCount = reviewerCountBySubject.get(subject.id) ?? 0;
                  const questionCount = questionCountBySubject.get(subject.id) ?? 0;
                  return (
                    <Link
                      key={subject.id}
                      href={`/subjects/${subject.id}`}
                      prefetch={false}
                      className="group flex flex-col gap-2 rounded-[16px] border border-border bg-surface-subtle/60 p-4 transition-colors duration-150 hover:border-border-strong hover:bg-surface-subtle sm:flex-row sm:items-center sm:justify-between"
                    >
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
                      <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground tabular-nums">
                        <Badge variant="default">{topicCount} topics</Badge>
                        <Badge variant="default">{reviewerCount} notes</Badge>
                        <Badge variant="brand">{questionCount} Qs</Badge>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-4">
            <CardTitle className="text-lg font-semibold">Recently opened</CardTitle>
            <Button asChild variant="ghost" size="sm">
              <Link href="/reviewers" prefetch={false}>
                All notes
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {validRecentReviewers.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-[16px] border border-dashed border-border px-5 py-10 text-center">
                <Clock className="mb-2.5 h-5 w-5 text-subtle-foreground" aria-hidden="true" />
                <p className="text-sm font-medium text-foreground">No recent reviewers yet</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Notes you open will appear here for one-click return.
                </p>
              </div>
            ) : (
              <ul className="space-y-2">
                {validRecentReviewers.map((entry) => (
                  <li key={entry.reviewerId}>
                    <Link
                      href={`/reviewers/${entry.reviewerId}`}
                      prefetch={false}
                      className="group flex items-start justify-between gap-3 rounded-[16px] border border-border p-3.5 transition-colors duration-150 hover:border-border-strong hover:bg-surface-subtle"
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
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
