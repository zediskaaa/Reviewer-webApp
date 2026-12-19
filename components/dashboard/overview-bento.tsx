"use client";

import * as React from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { OfflineIcon } from "@/components/icons/folion-icons";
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
import {
  FeatureCard,
  HeroCard,
  type LineArtName,
} from "@/components/ui/spotlight";
import { Badge } from "@/components/ui/badge";
import { OverviewBentoSkeleton } from "@/components/ui/skeletons";
import { EmptyState } from "@/components/ui/empty-state";
import { AdaptiveSheet } from "@/components/ui/adaptive-sheet";
import { SECTION_STACK_CLASS } from "@/components/layout/page-header";
import { cn, formatRelativeDate } from "@/lib/utils";
import { normalizeSubjectHexColor } from "@/lib/subjects/colors";
import { notifyError, notifySuccess } from "@/lib/ui/toast";

const STUDY_MODE_LINKS: ReadonlyArray<{
  href: string;
  title: string;
  description: string;
  art: LineArtName;
}> = [
  { href: "/quiz", title: "Practice Quiz", description: "Practice or Exam", art: "orbit" },
  { href: "/flashcards", title: "Flashcards", description: "Active recall cards", art: "cards" },
  { href: "/memorize", title: "Memorize", description: "Guided recall", art: "quill" },
];

const ROW_CLASS =
  "group flex items-center justify-between gap-5 py-5 transition-colors duration-200 hover:bg-surface-subtle/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

function SectionHeading({
  title,
  shown,
  total,
  href,
  linkLabel,
  ariaLabel,
}: {
  title: string;
  shown: number;
  total: number;
  href: string;
  linkLabel: string;
  ariaLabel?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border pb-4">
      <div className="flex min-w-0 items-baseline gap-3">
        <h2 className="truncate font-editorial text-[28px] leading-[1.1] text-foreground sm:text-[36px]">
          {title}
        </h2>
        {total > shown ? (
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {shown} of {total}
          </span>
        ) : null}
      </div>
      <Link
        href={href}
        prefetch={false}
        aria-label={ariaLabel}
        className="folio-link shrink-0 text-sm"
      >
        {linkLabel}
      </Link>
    </div>
  );
}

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

  const activeQuizAnswered = study.activeQuiz
    ? Object.keys(study.activeQuiz.answers).length
    : 0;
  const activeMemorizeSession = study.activeMemorizeSession;

  const quizMode =
    study.activeQuiz?.config.mode === "exam" ? "Exam" : "Practice";

  // One hero per screen: resume what is open, else begin.
  let hero: React.ReactNode;
  let heroIsQuiz = false;
  if (study.activeQuiz) {
    hero = (
      <HeroCard
        label={`Unfinished ${quizMode} Quiz`}
        title={
          <span className="font-sans text-[28px] font-semibold leading-[1.2] sm:text-[40px]">
            {study.activeQuiz.sourceLabel || "Active Practice Session"}
          </span>
        }
        description={
          <span className="tabular-nums">
            {activeQuizAnswered} of {study.activeQuiz.questions.length} answered
          </span>
        }
        art="orbit"
        action={
          <Button asChild>
            <Link href="/quiz" prefetch={false}>Resume quiz</Link>
          </Button>
        }
      />
    );
  } else if (activeMemorizeSession) {
    hero = (
      <HeroCard
        label="Unfinished Memorize Session"
        title={
          <span className="font-sans text-[28px] font-semibold leading-[1.2] sm:text-[40px]">
            {activeMemorizeSession.sourceLabel || "Active Memorize Session"}
          </span>
        }
        description={
          <span className="tabular-nums">
            {activeMemorizeSession.completedItemIds.length} of{" "}
            {activeMemorizeSession.items.length} items practiced
          </span>
        }
        art="quill"
        action={
          <Button asChild>
            <Link href="/memorize" prefetch={false}>Resume memorizing</Link>
          </Button>
        }
      />
    );
  } else if (totals.subjects === 0) {
    hero = (
      <HeroCard
        label="Begin"
        title={
          <>
            Start your study <em>workspace</em>
          </>
        }
        description="Create your first subject to add notes and questions."
        art="stack"
        action={
          <div data-requires-online className="flex flex-wrap items-center gap-2.5">
            <Button asChild>
              <Link href="/import" prefetch={false}>Smart Import</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/subjects?new=1" prefetch={false}>New subject</Link>
            </Button>
          </div>
        }
      />
    );
  } else {
    heroIsQuiz = true;
    hero = (
      <HeroCard
        label="Practice or Exam"
        title={
          <>
            Practice <em>Quiz</em>
          </>
        }
        description="Practice with instant feedback, or sit a full Exam."
        art="orbit"
        action={
          <Button asChild>
            <Link href="/quiz" prefetch={false}>Start quiz</Link>
          </Button>
        }
      />
    );
  }

  const studyModes = STUDY_MODE_LINKS.filter(
    (mode) => !(heroIsQuiz && mode.href === "/quiz")
  );

  return (
    <div className={SECTION_STACK_CLASS}>
      <h1 className="sr-only">Overview</h1>

      {source === "offline-cache" ? (
        <div className="flex items-center">
          <Badge variant="highlight">
            <OfflineIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Offline
          </Badge>
        </div>
      ) : null}

      <section
        aria-label="Study actions"
        className="grid grid-cols-1 gap-4 lg:grid-cols-[1.35fr_1fr]"
      >
        {hero}
        <nav aria-label="Study modes" className="flex min-w-0 flex-col gap-4">
          {studyModes.map((mode) => (
            <FeatureCard key={mode.href} {...mode} />
          ))}
        </nav>
      </section>

      <section
        aria-label="Subjects and recent notes"
        className="grid grid-cols-1 gap-12 pt-6 lg:grid-cols-[1.35fr_1fr] lg:gap-16"
      >
        <div className="min-w-0">
          <SectionHeading
            title="Subjects"
            shown={subjectOverviewPreview.items.length}
            total={subjectOverviewPreview.totalCount}
            href="/subjects"
            linkLabel="Manage"
            ariaLabel="Manage subjects"
          />
          {subjectOverviewPreview.items.length === 0 ? (
            <div className="py-8">
              <p className="font-editorial text-2xl text-foreground">No subjects yet</p>
              <p className="mt-2 max-w-[44ch] text-sm leading-relaxed text-muted-foreground">
                Create your first subject to organize topics, notes, and practice questions.
              </p>
              <Button data-requires-online asChild variant="outline" className="mt-5">
                <Link href="/subjects?new=1" prefetch={false}>New subject</Link>
              </Button>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {subjectOverviewPreview.items.map((subject) => {
                const topicCount = topicsBySubject.get(subject.id)?.length ?? 0;
                const reviewerCount = reviewerCountBySubject.get(subject.id) ?? 0;
                const questionCount = questionCountBySubject.get(subject.id) ?? 0;
                const subjectColor = normalizeSubjectHexColor(subject.color);
                return (
                  <li key={subject.id}>
                    <Link
                      href={`/subjects/${subject.id}`}
                      prefetch={false}
                      className={ROW_CLASS}
                    >
                      <span className="min-w-0">
                        <span className="flex items-center gap-3">
                          {subjectColor ? (
                            <span
                              aria-hidden="true"
                              style={{ backgroundColor: subjectColor }}
                              className="h-2 w-2 shrink-0 rounded-full"
                            />
                          ) : null}
                          <span className="truncate text-foreground font-sans text-[17px] font-medium leading-[1.4] tracking-[-0.005em]">
                            {subject.name}
                          </span>
                        </span>
                        {subject.description ? (
                          <span className="mt-1 line-clamp-1 text-sm text-muted-foreground">
                            {subject.description}
                          </span>
                        ) : null}
                        <span className="mt-1.5 block text-sm text-muted-foreground tabular-nums">
                          {topicCount} {topicCount === 1 ? "topic" : "topics"} ·{" "}
                          {reviewerCount} {reviewerCount === 1 ? "note" : "notes"} ·{" "}
                          {questionCount}{" "}
                          {questionCount === 1 ? "question" : "questions"}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="min-w-0">
          <SectionHeading
            title="Recently opened"
            shown={recentReviewersPreview.items.length}
            total={recentReviewersPreview.totalCount}
            href="/reviewers"
            linkLabel="All notes"
          />
          {recentReviewersPreview.items.length === 0 ? (
            <div className="py-8">
              <p className="font-editorial text-2xl text-foreground">
                No recent reviewers yet
              </p>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Notes you open will appear here for one-click return.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {recentReviewersPreview.items.map((entry) => (
                <li key={entry.reviewerId}>
                  <Link
                    href={`/reviewers/${entry.reviewerId}`}
                    prefetch={false}
                    className={ROW_CLASS}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-foreground font-sans text-[17px] font-medium leading-[1.4] tracking-[-0.005em]">
                        {entry.title}
                      </span>
                      <span className="mt-1 block truncate text-sm text-muted-foreground">
                        {[
                          subjectById.get(entry.subjectId)?.name,
                          topicById.get(entry.topicId)?.name,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {formatRelativeDate(new Date(entry.openedAt).toISOString())}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* On-Demand Detailed Study Insights Sheet */}
      <AdaptiveSheet
        open={insightsOpen}
        onOpenChange={setInsightsOpen}
        title="Study insights"
        description="On-demand overview of your workspace coverage and local study progress."
        size="md"
      >
        <div className="space-y-8">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-6 tabular-nums sm:grid-cols-4">
            {[
              {
                label: "Avg accuracy",
                value:
                  studyInsights.avgAccuracy !== null
                    ? `${studyInsights.avgAccuracy}%`
                    : "—",
                tone: "text-brand-text",
              },
              { label: "Quiz runs", value: studyInsights.quizCount, tone: "text-foreground" },
              { label: "Cards mastered", value: studyInsights.masteredCards, tone: "text-foreground" },
              { label: "Mistakes open", value: study.mistakes.length, tone: "text-foreground" },
            ].map((stat) => (
              <div key={stat.label} className="flex flex-col-reverse justify-end gap-1">
                <dt className="text-sm text-muted-foreground">{stat.label}</dt>
                <dd className={cn("font-editorial text-[40px] leading-none", stat.tone)}>
                  {stat.value}
                </dd>
              </div>
            ))}
          </dl>

          <div>
            <p className="folio-label">Library breakdown</p>
            <dl className="mt-3 divide-y divide-border border-y border-border text-sm tabular-nums">
              {[
                { label: "Subjects", value: totals.subjects },
                { label: "Topics", value: totals.topics },
                { label: "Reviewer notes", value: totals.reviewers },
                { label: "Questions", value: totals.questions },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between py-3">
                  <dt className="text-muted-foreground">{row.label}</dt>
                  <dd className="font-medium text-foreground">{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          {studyInsights.topSubjects.length > 0 ? (
            <div className="space-y-2.5">
              <p className="folio-label">
                Top subjects by coverage
              </p>
              <ul className="divide-y divide-border border-y border-border">
                {studyInsights.topSubjects.map((s) => (
                  <li
                    key={s.id}
                    className="flex items-center justify-between gap-3 py-3 text-sm"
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
