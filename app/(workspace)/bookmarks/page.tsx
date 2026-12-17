"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import {
  BookmarksIcon,
  DeleteIcon,
  PracticeQuizIcon,
  QuestionsIcon,
  ReviewersIcon,
} from "@/components/icons/folion-icons";
import { useCatalog } from "@/components/providers/workspace-provider";
import { useLocalStudy } from "@/hooks/use-local-study";
import { loadQuestionsByIds } from "@/lib/cache/repository";
import { formatCorrectAnswer } from "@/lib/quiz/checker";
import {
  clearBookmarkedQuestions,
  clearBookmarkedReviewers,
  toggleQuestionBookmark,
  toggleReviewerBookmark,
} from "@/lib/storage/local-store";
import { notifyError, notifySuccess } from "@/lib/ui/toast";
import { QUESTION_TYPE_LABELS, type QuestionRecord } from "@/types/database";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { IconTooltip } from "@/components/ui/tooltip";
import { QuestionBankSkeleton } from "@/components/ui/skeletons";
import { EmptyState } from "@/components/ui/empty-state";
import { AdaptiveMultiSelect } from "@/components/ui/adaptive-multi-select";
import {
  IncrementalListFooter,
  useIncrementalList,
} from "@/components/ui/incremental-list";
import {
  classifySelection,
  resolveSelectedIds,
  selectAllItems,
  type MultiSelectOption,
  type MultiSelectionState,
} from "@/lib/ui/multi-select";
import {
  CARD_GRID_GAP_CLASS,
  PAGE_STACK_CLASS,
  PageHeader,
  PRIMARY_ACTION_BUTTON_CLASS,
} from "@/components/layout/page-header";
import { cn, formatRelativeDate } from "@/lib/utils";
import { stripExplanationSource } from "@/lib/study/explanation";

export default function BookmarksPage() {
  const { userId, catalog, reviewerById, subjectById, topicById } = useCatalog();
  const study = useLocalStudy();
  const [subjectSelection, setSubjectSelection] =
    React.useState<MultiSelectionState>(() => selectAllItems());
  const [activeTab, setActiveTab] = React.useState<"reviewers" | "questions">(
    "reviewers"
  );
  const [clearTarget, setClearTarget] = React.useState<
    "reviewers" | "questions" | null
  >(null);
  const [loadedState, setLoadedState] = React.useState<{
    signature: string;
    map: Map<string, QuestionRecord>;
  }>({ signature: "", map: new Map() });

  const bookmarkedQIds = React.useMemo(
    () => study.bookmarkedQuestions.map((b) => b.questionId),
    [study.bookmarkedQuestions]
  );
  const requestSignature = bookmarkedQIds.join(",");

  React.useEffect(() => {
    if (!study.hydrated || bookmarkedQIds.length === 0) return;

    let cancelled = false;
    void loadQuestionsByIds(userId, bookmarkedQIds)
      .then(({ questions }) => {
        if (cancelled) return;
        setLoadedState({
          signature: requestSignature,
          map: new Map(questions.map((q) => [q.id, q])),
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadedState((prev) => ({
          signature: requestSignature,
          map: prev.map,
        }));
        notifyError("Unable to load saved questions", err);
      });

    return () => {
      cancelled = true;
    };
  }, [userId, study.hydrated, bookmarkedQIds, requestSignature]);

  const loadingQuestions =
    study.hydrated &&
    bookmarkedQIds.length > 0 &&
    loadedState.signature !== requestSignature;

  const questionsMap = React.useMemo(
    () =>
      bookmarkedQIds.length === 0
        ? new Map<string, QuestionRecord>()
        : loadedState.map,
    [bookmarkedQIds.length, loadedState.map]
  );

  const subjectOptions = React.useMemo<MultiSelectOption[]>(() => {
    const counts = new Map<string, number>();
    const activeEntries =
      activeTab === "reviewers"
        ? study.bookmarkedReviewers
        : study.bookmarkedQuestions;
    for (const entry of activeEntries) {
      counts.set(entry.subjectId, (counts.get(entry.subjectId) ?? 0) + 1);
    }
    return (catalog?.subjects ?? []).map((s) => ({
      id: s.id,
      label: s.name,
      meta: `${counts.get(s.id) ?? 0}`,
    }));
  }, [catalog, activeTab, study.bookmarkedReviewers, study.bookmarkedQuestions]);

  const subjectEligibleIds = React.useMemo(
    () => subjectOptions.map((o) => o.id),
    [subjectOptions]
  );

  const subjectStatus = React.useMemo(
    () => classifySelection(subjectSelection, subjectEligibleIds),
    [subjectSelection, subjectEligibleIds]
  );

  const effectiveSubjectIds = React.useMemo(
    () => resolveSelectedIds(subjectSelection, subjectEligibleIds),
    [subjectSelection, subjectEligibleIds]
  );

  const effectiveSubjectSet = React.useMemo(
    () => new Set(effectiveSubjectIds),
    [effectiveSubjectIds]
  );

  const filteredReviewers = React.useMemo(() => {
    if (subjectEligibleIds.length > 0 && subjectStatus === "none") return [];
    if (subjectStatus === "all") return study.bookmarkedReviewers;
    return study.bookmarkedReviewers.filter((b) =>
      effectiveSubjectSet.has(b.subjectId)
    );
  }, [
    study.bookmarkedReviewers,
    subjectEligibleIds.length,
    subjectStatus,
    effectiveSubjectSet,
  ]);

  const filteredQuestions = React.useMemo(() => {
    if (subjectEligibleIds.length > 0 && subjectStatus === "none") return [];
    if (subjectStatus === "all") return study.bookmarkedQuestions;
    return study.bookmarkedQuestions.filter((b) =>
      effectiveSubjectSet.has(b.subjectId)
    );
  }, [
    study.bookmarkedQuestions,
    subjectEligibleIds.length,
    subjectStatus,
    effectiveSubjectSet,
  ]);

  const subjectResetKey = `${subjectSelection.mode}:${
    subjectSelection.mode === "custom" ? subjectSelection.ids.join(",") : ""
  }`;
  const reviewersList = useIncrementalList(filteredReviewers, {
    pageSize: 18,
    resetKey: subjectResetKey,
  });
  const questionsList = useIncrementalList(filteredQuestions, {
    pageSize: 20,
    resetKey: subjectResetKey,
  });

  const hasSubjectFilter =
    subjectEligibleIds.length > 0 && subjectStatus !== "all";
  const quizSavedHref =
    subjectStatus === "partial" && effectiveSubjectIds.length === 1
      ? `/quiz?source=bookmarks&subject=${effectiveSubjectIds[0]}`
      : "/quiz?source=bookmarks";

  return (
    <div className={PAGE_STACK_CLASS}>
      <PageHeader
        title="Bookmarks"
        actions={
          filteredQuestions.length > 0 ? (
            <Button asChild className={PRIMARY_ACTION_BUTTON_CLASS}>
              <Link href={quizSavedHref} prefetch={false}>
                <PracticeQuizIcon className="h-4 w-4" aria-hidden="true" />
                Quiz saved questions
              </Link>
            </Button>
          ) : undefined
        }
      />

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "reviewers" | "questions")}
        className={PAGE_STACK_CLASS}
      >
        <Card>
          <CardContent className="flex flex-col gap-2.5 p-3.5 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
            <TabsList className="grid w-full grid-cols-2 lg:inline-flex lg:w-auto">
              <TabsTrigger
                value="reviewers"
                className="min-w-0 px-2.5 text-xs sm:px-4 sm:text-sm"
              >
                <span className="truncate">
                  Saved reviewers ({filteredReviewers.length})
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="questions"
                className="min-w-0 px-2.5 text-xs sm:px-4 sm:text-sm"
              >
                <span className="truncate">
                  Saved questions ({filteredQuestions.length})
                </span>
              </TabsTrigger>
            </TabsList>

            <div className="flex items-center justify-between gap-2 lg:justify-end">
              <AdaptiveMultiSelect
                variant="pill"
                sheetTitle="Filter by subjects"
                options={subjectOptions}
                value={subjectSelection}
                onApply={setSubjectSelection}
                allLabel="All subjects"
                emptyLabel="No subjects"
                singularNoun="subject"
                pluralNoun="subjects"
                searchPlaceholder="Search subjects..."
                ariaLabel="Filter bookmarks by subject"
                className="min-w-0 flex-1 sm:flex-none sm:w-48"
              />

              {activeTab === "reviewers" && study.bookmarkedReviewers.length > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9 shrink-0 rounded-full px-3 text-xs font-medium text-destructive-text hover:bg-destructive-soft hover:text-destructive-text"
                  onClick={() => setClearTarget("reviewers")}
                >
                  <DeleteIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Clear all reviewers</span>
                  <span className="sm:hidden">Clear all</span>
                </Button>
              ) : null}

              {activeTab === "questions" && study.bookmarkedQuestions.length > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9 shrink-0 rounded-full px-3 text-xs font-medium text-destructive-text hover:bg-destructive-soft hover:text-destructive-text"
                  onClick={() => setClearTarget("questions")}
                >
                  <DeleteIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Clear all questions</span>
                  <span className="sm:hidden">Clear all</span>
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <TabsContent value="reviewers" className="mt-0">
          {filteredReviewers.length === 0 ? (
            <EmptyState
              icon={ReviewersIcon}
              title={
                hasSubjectFilter && study.bookmarkedReviewers.length > 0
                  ? "No bookmarked reviewers in selected subjects"
                  : "No bookmarked reviewers"
              }
              description={
                hasSubjectFilter && study.bookmarkedReviewers.length > 0
                  ? "Switch back to All subjects to view your other saved notes."
                  : "Bookmark any of your reviewer notes for one-click return."
              }
              action={
                hasSubjectFilter && study.bookmarkedReviewers.length > 0 ? (
                  <Button
                    variant="outline"
                    onClick={() => setSubjectSelection(selectAllItems())}
                  >
                    Show all subjects
                  </Button>
                ) : (
                  <Button asChild variant="outline">
                    <Link href="/reviewers" prefetch={false}>
                      Browse reviewers
                    </Link>
                  </Button>
                )
              }
            />
          ) : (
            <div className="space-y-4">
              <div className={cn("grid grid-cols-1 md:grid-cols-2", CARD_GRID_GAP_CLASS)}>
                {reviewersList.visibleItems.map((entry) => {
                const reviewer = reviewerById.get(entry.reviewerId);
                const topic = topicById.get(entry.topicId);
                const subject = subjectById.get(entry.subjectId);

                return (
                  <Card
                    key={entry.reviewerId}
                    className={cn(
                      "relative isolate overflow-hidden",
                      reviewer &&
                        "group cursor-pointer transition-colors duration-150 hover:border-border-strong hover:bg-surface-subtle/35 has-[a.card-stretch-link:focus-visible]:ring-2 has-[a.card-stretch-link:focus-visible]:ring-ring"
                    )}
                  >
                    {reviewer ? (
                      <Link
                        href={`/reviewers/${entry.reviewerId}`}
                        prefetch={false}
                        aria-label={`Open ${reviewer.title}`}
                        className="card-stretch-link absolute inset-0 z-[2] rounded-[22px] focus-visible:outline-none"
                      />
                    ) : null}
                    <CardContent className="flex h-full flex-col justify-between gap-4 p-5">
                      <div className="space-y-2 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap gap-1.5 min-w-0">
                            {subject ? (
                              <Badge variant="brand">{subject.name}</Badge>
                            ) : null}
                            {topic ? (
                              <Badge variant="default">{topic.name}</Badge>
                            ) : null}
                          </div>
                          <IconTooltip label="Remove bookmark">
                            <Button
                              variant="ghost"
                              size="iconSm"
                              className="relative z-10 text-destructive-text hover:bg-destructive-soft hover:text-destructive-text"
                              aria-label="Remove reviewer bookmark"
                              onClick={() => {
                                toggleReviewerBookmark(userId, {
                                  reviewerId: entry.reviewerId,
                                  topicId: entry.topicId,
                                  subjectId: entry.subjectId,
                                });
                                notifySuccess("Bookmark removed");
                              }}
                            >
                              <DeleteIcon
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                            </Button>
                          </IconTooltip>
                        </div>

                        {reviewer ? (
                          <p className="text-base font-medium text-foreground group-hover:text-brand-text transition-colors break-words">
                            {reviewer.title}
                          </p>
                        ) : (
                          <p className="text-base font-medium text-foreground break-words">
                            Reviewer removed
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between border-t border-border pt-3">
                        <span className="text-xs text-subtle-foreground">
                          Saved{" "}
                          {formatRelativeDate(
                            new Date(entry.savedAt).toISOString()
                          )}
                        </span>
                        {reviewer ? (
                          <span
                            aria-hidden="true"
                            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors group-hover:border-border-strong group-hover:bg-surface-subtle"
                          >
                            Open notes
                            <ArrowRight
                              className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                              aria-hidden="true"
                            />
                          </span>
                        ) : null}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
              </div>
              <IncrementalListFooter
                visibleCount={reviewersList.visibleItems.length}
                totalCount={reviewersList.totalCount}
                remainingCount={reviewersList.remainingCount}
                pageSize={reviewersList.pageSize}
                itemLabel="reviewers"
                onShowMore={reviewersList.showMore}
                onShowAll={reviewersList.showAll}
              />
            </div>
          )}
        </TabsContent>

        <TabsContent value="questions" className="mt-0">
          {loadingQuestions && questionsMap.size === 0 ? (
            <QuestionBankSkeleton count={3} />
          ) : filteredQuestions.length === 0 ? (
            <EmptyState
              icon={BookmarksIcon}
              title={
                hasSubjectFilter && study.bookmarkedQuestions.length > 0
                  ? "No bookmarked questions in selected subjects"
                  : "No bookmarked questions"
              }
              description={
                hasSubjectFilter && study.bookmarkedQuestions.length > 0
                  ? "Switch back to All subjects to view your other saved questions."
                  : "Bookmark challenging questions during quizzes or flashcards to revisit them anytime."
              }
              action={
                hasSubjectFilter && study.bookmarkedQuestions.length > 0 ? (
                  <Button
                    variant="outline"
                    onClick={() => setSubjectSelection(selectAllItems())}
                  >
                    Show all subjects
                  </Button>
                ) : (
                  <Button asChild variant="outline">
                    <Link href="/quiz" prefetch={false}>
                      Go to practice quiz
                    </Link>
                  </Button>
                )
              }
            />
          ) : (
            <div className={PAGE_STACK_CLASS}>
              {questionsList.visibleItems.map((entry) => {
                const question = questionsMap.get(entry.questionId);
                const topic = topicById.get(entry.topicId);
                const subject = subjectById.get(entry.subjectId);

                return (
                  <Card key={entry.questionId}>
                    <CardContent className="space-y-3.5 p-5 sm:p-6">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {question ? (
                            <Badge variant="brand">
                              {QUESTION_TYPE_LABELS[question.type]}
                            </Badge>
                          ) : (
                            <Badge variant="outline">
                              <QuestionsIcon
                                className="h-3.5 w-3.5 mr-1"
                                aria-hidden="true"
                              />
                              Question
                            </Badge>
                          )}
                          {subject ? (
                            <Badge variant="default">{subject.name}</Badge>
                          ) : null}
                          {topic ? (
                            <Badge variant="outline">{topic.name}</Badge>
                          ) : null}
                        </div>

                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive-text hover:bg-destructive-soft hover:text-destructive-text"
                          onClick={() => {
                            toggleQuestionBookmark(userId, {
                              questionId: entry.questionId,
                              topicId: entry.topicId,
                              subjectId: entry.subjectId,
                            });
                            notifySuccess("Bookmark removed");
                          }}
                        >
                          <DeleteIcon className="h-3.5 w-3.5" aria-hidden="true" />
                          Remove
                        </Button>
                      </div>

                      {question ? (
                        <>
                          <p className="text-[15px] sm:text-base font-medium leading-relaxed text-foreground break-words">
                            {question.question}
                          </p>
                          <div className="rounded-[14px] border border-border bg-surface-subtle p-3.5 text-sm break-words">
                            <span className="font-medium text-muted-foreground">
                              Correct answer:{" "}
                            </span>
                            <span className="font-medium text-foreground">
                              {formatCorrectAnswer(question)}
                            </span>
                          </div>
                          {stripExplanationSource(question.explanation) ? (
                            <p className="text-sm text-muted-foreground leading-relaxed break-words">
                              {stripExplanationSource(question.explanation)}
                            </p>
                          ) : null}
                        </>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          This question was removed or is unavailable offline.
                        </p>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
              <IncrementalListFooter
                visibleCount={questionsList.visibleItems.length}
                totalCount={questionsList.totalCount}
                remainingCount={questionsList.remainingCount}
                pageSize={questionsList.pageSize}
                itemLabel="questions"
                onShowMore={questionsList.showMore}
                onShowAll={questionsList.showAll}
              />
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Bulk Delete Bookmarks Confirmation */}
      <ConfirmDialog
        open={clearTarget !== null}
        onOpenChange={(open) => {
          if (!open) setClearTarget(null);
        }}
        tone="destructive"
        icon={DeleteIcon}
        title={
          clearTarget === "reviewers"
            ? "Clear all bookmarked reviewers?"
            : "Clear all bookmarked questions?"
        }
        description={
          clearTarget === "reviewers"
            ? `This removes all ${study.bookmarkedReviewers.length} saved reviewer bookmarks on this device. Your reviewer notes themselves will not be deleted.`
            : `This removes all ${study.bookmarkedQuestions.length} saved question bookmarks on this device. Your question bank remains intact.`
        }
        confirmLabel={
          clearTarget === "reviewers"
            ? "Clear reviewer bookmarks"
            : "Clear question bookmarks"
        }
        onConfirm={() => {
          if (clearTarget === "reviewers") {
            clearBookmarkedReviewers(userId);
            notifySuccess("Bookmarked reviewers cleared");
          } else if (clearTarget === "questions") {
            clearBookmarkedQuestions(userId);
            notifySuccess("Bookmarked questions cleared");
          }
        }}
      />
    </div>
  );
}
