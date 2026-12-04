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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { IconTooltip } from "@/components/ui/tooltip";
import { QuestionBankSkeleton } from "@/components/ui/skeletons";
import { EmptyState } from "@/components/ui/empty-state";
import {
  CARD_GRID_GAP_CLASS,
  PAGE_STACK_CLASS,
  PageHeader,
  PRIMARY_ACTION_BUTTON_CLASS,
} from "@/components/layout/page-header";
import { cn, formatRelativeDate } from "@/lib/utils";

export default function BookmarksPage() {
  const { userId, catalog, reviewerById, subjectById, topicById } = useCatalog();
  const study = useLocalStudy();
  const [selectedSubject, setSelectedSubject] = React.useState<string>("all");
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

  const filteredReviewers = React.useMemo(
    () =>
      study.bookmarkedReviewers.filter(
        (b) => selectedSubject === "all" || b.subjectId === selectedSubject
      ),
    [study.bookmarkedReviewers, selectedSubject]
  );

  const filteredQuestions = React.useMemo(
    () =>
      study.bookmarkedQuestions.filter(
        (b) => selectedSubject === "all" || b.subjectId === selectedSubject
      ),
    [study.bookmarkedQuestions, selectedSubject]
  );

  return (
    <div className={PAGE_STACK_CLASS}>
      <PageHeader
        title="Bookmarks"
        actions={
          filteredQuestions.length > 0 ? (
            <Button asChild className={PRIMARY_ACTION_BUTTON_CLASS}>
              <Link
                href={`/quiz?source=bookmarks${selectedSubject !== "all" ? `&subject=${selectedSubject}` : ""}`}
                prefetch={false}
              >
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
            <TabsList className="w-full lg:w-auto">
              <TabsTrigger value="reviewers" className="flex-1 lg:flex-none">
                Saved reviewers ({filteredReviewers.length})
              </TabsTrigger>
              <TabsTrigger value="questions" className="flex-1 lg:flex-none">
                Saved questions ({filteredQuestions.length})
              </TabsTrigger>
            </TabsList>

            <div className="flex items-center justify-between gap-2 lg:justify-end">
              <Select value={selectedSubject} onValueChange={setSelectedSubject}>
                <SelectTrigger
                  className="h-10 sm:h-9 min-w-0 flex-1 sm:flex-none sm:w-48 rounded-full px-3.5 text-xs sm:text-[13px]"
                  aria-label="Filter bookmarks by subject"
                >
                  <SelectValue placeholder="All subjects" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All subjects</SelectItem>
                  {(catalog?.subjects ?? []).map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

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
                selectedSubject !== "all" && study.bookmarkedReviewers.length > 0
                  ? "No bookmarked reviewers in this subject"
                  : "No bookmarked reviewers"
              }
              description={
                selectedSubject !== "all" && study.bookmarkedReviewers.length > 0
                  ? "Switch back to All subjects to view your other saved notes."
                  : "Bookmark any of your reviewer notes for one-click return."
              }
              action={
                selectedSubject !== "all" && study.bookmarkedReviewers.length > 0 ? (
                  <Button
                    variant="outline"
                    onClick={() => setSelectedSubject("all")}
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
            <div className={cn("grid grid-cols-1 md:grid-cols-2", CARD_GRID_GAP_CLASS)}>
              {filteredReviewers.map((entry) => {
                const reviewer = reviewerById.get(entry.reviewerId);
                const topic = topicById.get(entry.topicId);
                const subject = subjectById.get(entry.subjectId);

                return (
                  <Card
                    key={entry.reviewerId}
                    className={cn(
                      "group relative isolate overflow-hidden transition-colors duration-150 hover:border-border-strong",
                      reviewer &&
                        "cursor-pointer hover:bg-surface-subtle/35 has-[a.card-stretch-link:focus-visible]:ring-2 has-[a.card-stretch-link:focus-visible]:ring-ring"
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
          )}
        </TabsContent>

        <TabsContent value="questions" className="mt-0">
          {loadingQuestions && questionsMap.size === 0 ? (
            <QuestionBankSkeleton count={3} />
          ) : filteredQuestions.length === 0 ? (
            <EmptyState
              icon={BookmarksIcon}
              title={
                selectedSubject !== "all" && study.bookmarkedQuestions.length > 0
                  ? "No bookmarked questions in this subject"
                  : "No bookmarked questions"
              }
              description={
                selectedSubject !== "all" && study.bookmarkedQuestions.length > 0
                  ? "Switch back to All subjects to view your other saved questions."
                  : "Bookmark challenging questions during quizzes or flashcards to revisit them anytime."
              }
              action={
                selectedSubject !== "all" && study.bookmarkedQuestions.length > 0 ? (
                  <Button
                    variant="outline"
                    onClick={() => setSelectedSubject("all")}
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
              {filteredQuestions.map((entry) => {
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
                          {question.explanation ? (
                            <p className="text-sm text-muted-foreground leading-relaxed break-words">
                              {question.explanation}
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
