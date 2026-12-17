"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import {
  DeleteIcon,
  MistakesIcon,
  PracticeQuizIcon,
} from "@/components/icons/folion-icons";
import { useCatalog } from "@/components/providers/workspace-provider";
import { useLocalStudy } from "@/hooks/use-local-study";
import { loadQuestionsByIds } from "@/lib/cache/repository";
import { formatCorrectAnswer } from "@/lib/quiz/checker";
import { clearMistakes, removeMistake } from "@/lib/storage/local-store";
import { notifyError, notifySuccess } from "@/lib/ui/toast";
import { QUESTION_TYPE_LABELS, type QuestionRecord } from "@/types/database";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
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
  PAGE_STACK_CLASS,
  PageHeader,
  PRIMARY_ACTION_BUTTON_CLASS,
} from "@/components/layout/page-header";
import { formatRelativeDate } from "@/lib/utils";
import { stripExplanationSource } from "@/lib/study/explanation";

export default function MistakesPage() {
  const { userId, catalog, subjectById, topicById, topicsBySubject } =
    useCatalog();
  const study = useLocalStudy();
  const [subjectSelection, setSubjectSelection] =
    React.useState<MultiSelectionState>(() => selectAllItems());
  const [topicSelection, setTopicSelection] =
    React.useState<MultiSelectionState>(() => selectAllItems());
  const [loadedState, setLoadedState] = React.useState<{
    signature: string;
    map: Map<string, QuestionRecord>;
  }>({ signature: "", map: new Map() });
  const [clearConfirmOpen, setClearConfirmOpen] = React.useState(false);

  const mistakeIds = React.useMemo(
    () => study.mistakes.map((m) => m.questionId),
    [study.mistakes]
  );
  const requestSignature = mistakeIds.join(",");

  React.useEffect(() => {
    if (!study.hydrated || mistakeIds.length === 0) return;

    let cancelled = false;
    void loadQuestionsByIds(userId, mistakeIds)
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
        notifyError("Unable to load missed questions", err);
      });

    return () => {
      cancelled = true;
    };
  }, [userId, study.hydrated, mistakeIds, requestSignature]);

  const loadingQuestions =
    study.hydrated &&
    mistakeIds.length > 0 &&
    loadedState.signature !== requestSignature;

  const questionsMap = React.useMemo(
    () =>
      mistakeIds.length === 0
        ? new Map<string, QuestionRecord>()
        : loadedState.map,
    [mistakeIds.length, loadedState.map]
  );

  const subjectOptions = React.useMemo<MultiSelectOption[]>(() => {
    const counts = new Map<string, number>();
    for (const m of study.mistakes) {
      counts.set(m.subjectId, (counts.get(m.subjectId) ?? 0) + 1);
    }
    return (catalog?.subjects ?? []).map((s) => {
      const count = counts.get(s.id) ?? 0;
      return {
        id: s.id,
        label: s.name,
        meta: `${count}`,
      };
    });
  }, [catalog, study.mistakes]);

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

  const topicOptions = React.useMemo<MultiSelectOption[]>(() => {
    if (!catalog) return [];
    const counts = new Map<string, number>();
    for (const m of study.mistakes) {
      counts.set(m.topicId, (counts.get(m.topicId) ?? 0) + 1);
    }
    const topics =
      subjectStatus === "all"
        ? catalog.topics
        : effectiveSubjectIds.flatMap((id) => topicsBySubject.get(id) ?? []);
    return topics.map((t) => {
      const count = counts.get(t.id) ?? 0;
      return {
        id: t.id,
        label: t.name,
        groupId: t.subject_id,
        groupLabel: subjectById.get(t.subject_id)?.name ?? "Other",
        meta: `${count}`,
      };
    });
  }, [catalog, study.mistakes, subjectStatus, effectiveSubjectIds, topicsBySubject, subjectById]);

  const topicEligibleIds = React.useMemo(
    () => topicOptions.map((o) => o.id),
    [topicOptions]
  );

  const topicStatus = React.useMemo(
    () => classifySelection(topicSelection, topicEligibleIds),
    [topicSelection, topicEligibleIds]
  );

  const effectiveTopicIds = React.useMemo(
    () => resolveSelectedIds(topicSelection, topicEligibleIds),
    [topicSelection, topicEligibleIds]
  );

  const filteredMistakes = React.useMemo(() => {
    if (subjectEligibleIds.length > 0 && subjectStatus === "none") return [];
    if (topicEligibleIds.length > 0 && topicStatus === "none") return [];
    const subjectSet = new Set(effectiveSubjectIds);
    const topicSet = new Set(effectiveTopicIds);
    return study.mistakes.filter((entry) => {
      if (subjectStatus === "partial" && !subjectSet.has(entry.subjectId)) {
        return false;
      }
      if (topicStatus === "partial" && !topicSet.has(entry.topicId)) {
        return false;
      }
      return true;
    });
  }, [
    study.mistakes,
    subjectEligibleIds.length,
    topicEligibleIds.length,
    subjectStatus,
    topicStatus,
    effectiveSubjectIds,
    effectiveTopicIds,
  ]);

  const listResetKey = `${subjectSelection.mode}:${
    subjectSelection.mode === "custom" ? subjectSelection.ids.join(",") : ""
  }|${topicSelection.mode}:${
    topicSelection.mode === "custom" ? topicSelection.ids.join(",") : ""
  }`;
  const mistakesList = useIncrementalList(filteredMistakes, {
    pageSize: 20,
    resetKey: listResetKey,
  });

  const handleMarkMastered = (questionId: string) => {
    removeMistake(userId, questionId);
    notifySuccess("Marked as mastered", {
      description: "Removed from your mistake review list.",
    });
  };

  const handleClearAll = () => {
    clearMistakes(userId);
    notifySuccess("Mistake history cleared");
  };

  const practiceHref = React.useMemo(() => {
    const params = new URLSearchParams({ source: "mistakes" });
    if (subjectStatus === "partial" && effectiveSubjectIds.length === 1) {
      params.set("subject", effectiveSubjectIds[0]!);
    }
    if (topicStatus === "partial" && effectiveTopicIds.length === 1) {
      params.set("topic", effectiveTopicIds[0]!);
    }
    return `/quiz?${params.toString()}`;
  }, [subjectStatus, effectiveSubjectIds, topicStatus, effectiveTopicIds]);

  const hasFilter =
    (subjectEligibleIds.length > 0 && subjectStatus !== "all") ||
    (topicEligibleIds.length > 0 && topicStatus !== "all");

  const resetFilters = () => {
    setSubjectSelection(selectAllItems());
    setTopicSelection(selectAllItems());
  };

  return (
    <div className={PAGE_STACK_CLASS}>
      <PageHeader
        title="Mistakes"
        actions={
          filteredMistakes.length > 0 ? (
            <Button asChild className={PRIMARY_ACTION_BUTTON_CLASS}>
              <Link href={practiceHref} prefetch={false}>
                <PracticeQuizIcon className="h-4 w-4" aria-hidden="true" />
                Retake mistakes ({filteredMistakes.length})
              </Link>
            </Button>
          ) : undefined
        }
      />

      <Card>
        <CardContent className="flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-4">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <AdaptiveMultiSelect
              variant="pill"
              sheetTitle="Filter by subjects"
              options={subjectOptions}
              value={subjectSelection}
              onApply={(next) => {
                setSubjectSelection(next);
                setTopicSelection(selectAllItems());
              }}
              allLabel="All subjects"
              emptyLabel="No subjects"
              singularNoun="subject"
              pluralNoun="subjects"
              searchPlaceholder="Search subjects..."
              ariaLabel="Filter mistakes by subject"
              className="w-full min-w-0 sm:w-48"
            />

            <AdaptiveMultiSelect
              variant="pill"
              sheetTitle="Filter by topics"
              options={topicOptions}
              value={topicSelection}
              onApply={setTopicSelection}
              grouped={effectiveSubjectIds.length > 1}
              allLabel="All topics"
              emptyLabel="No topics"
              singularNoun="topic"
              pluralNoun="topics"
              searchPlaceholder="Search topics or subjects..."
              ariaLabel="Filter mistakes by topic"
              className="w-full min-w-0 sm:w-48"
              disabled={topicOptions.length === 0}
            />

            {hasFilter ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={resetFilters}
                className="col-span-2 sm:col-span-1 h-9 rounded-full px-2.5 text-xs text-muted-foreground hover:text-foreground"
              >
                Reset
              </Button>
            ) : null}
          </div>

          {study.mistakes.length > 0 ? (
            <div className="flex items-center justify-end shrink-0">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setClearConfirmOpen(true)}
                className="h-9 rounded-full px-3 text-xs font-medium text-destructive-text hover:bg-destructive-soft hover:text-destructive-text"
              >
                <DeleteIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Clear history
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {loadingQuestions && questionsMap.size === 0 ? (
        <QuestionBankSkeleton count={3} />
      ) : filteredMistakes.length === 0 ? (
        <EmptyState
          icon={MistakesIcon}
          title={
            hasFilter && study.mistakes.length > 0
              ? "No mistakes match this filter"
              : "No mistakes to review"
          }
          description={
            hasFilter && study.mistakes.length > 0
              ? "Try switching back to All subjects and All topics."
              : "Questions you miss during a completed Practice Quiz will automatically appear here."
          }
          action={
            hasFilter && study.mistakes.length > 0 ? (
              <Button variant="outline" onClick={resetFilters}>
                Reset filters
              </Button>
            ) : (
              <Button asChild>
                <Link href="/quiz" prefetch={false}>
                  Start a practice quiz
                </Link>
              </Button>
            )
          }
        />
      ) : (
        <div className={PAGE_STACK_CLASS}>
          {mistakesList.visibleItems.map((entry) => {
            const question = questionsMap.get(entry.questionId);
            const topic = topicById.get(entry.topicId);
            const subject = subjectById.get(entry.subjectId);

            return (
              <Card key={entry.questionId}>
                <CardContent className="space-y-4 p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {question ? (
                        <Badge variant="brand">
                          {QUESTION_TYPE_LABELS[question.type]}
                        </Badge>
                      ) : null}
                      {subject ? (
                        <Badge variant="default">{subject.name}</Badge>
                      ) : null}
                      {topic ? (
                        <Badge variant="outline">{topic.name}</Badge>
                      ) : null}
                      <Badge variant="highlight" className="tabular-nums">
                        Missed {entry.wrongCount}x
                      </Badge>
                      <span className="text-xs text-subtle-foreground">
                        ·{" "}
                        {formatRelativeDate(
                          new Date(entry.lastMissedAt).toISOString()
                        )}
                      </span>
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleMarkMastered(entry.questionId)}
                    >
                      <CheckCircle2
                        className="h-3.5 w-3.5 text-success"
                        aria-hidden="true"
                      />
                      {question ? "Mark mastered" : "Remove"}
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
                      This question was deleted from your question bank or is
                      unavailable offline. You can safely remove this record.
                    </p>
                  )}
                </CardContent>
              </Card>
            );
          })}
          <IncrementalListFooter
            visibleCount={mistakesList.visibleItems.length}
            totalCount={mistakesList.totalCount}
            remainingCount={mistakesList.remainingCount}
            pageSize={mistakesList.pageSize}
            itemLabel="mistakes"
            onShowMore={mistakesList.showMore}
            onShowAll={mistakesList.showAll}
          />
        </div>
      )}

      <ConfirmDialog
        open={clearConfirmOpen}
        onOpenChange={setClearConfirmOpen}
        tone="destructive"
        icon={DeleteIcon}
        title="Clear mistake history?"
        description={`This permanently removes all ${study.mistakes.length} saved mistake ${
          study.mistakes.length === 1 ? "record" : "records"
        } for your account on this device. Your question bank remains intact.`}
        confirmLabel="Clear mistakes"
        onConfirm={handleClearAll}
      />
    </div>
  );
}
