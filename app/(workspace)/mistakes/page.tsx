"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Trash2,
} from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { QuestionBankSkeleton } from "@/components/ui/skeletons";
import { EmptyState } from "@/components/ui/empty-state";
import { formatRelativeDate } from "@/lib/utils";

export default function MistakesPage() {
  const { userId, catalog, subjectById, topicById, topicsBySubject } =
    useCatalog();
  const study = useLocalStudy();
  const [selectedSubject, setSelectedSubject] = React.useState<string>("all");
  const [selectedTopic, setSelectedTopic] = React.useState<string>("all");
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

  const topicOptions = React.useMemo(() => {
    if (!catalog) return [];
    if (selectedSubject === "all") return catalog.topics;
    return topicsBySubject.get(selectedSubject) ?? [];
  }, [catalog, selectedSubject, topicsBySubject]);

  const filteredMistakes = React.useMemo(() => {
    return study.mistakes.filter(
      (entry) =>
        (selectedSubject === "all" || entry.subjectId === selectedSubject) &&
        (selectedTopic === "all" || entry.topicId === selectedTopic)
    );
  }, [study.mistakes, selectedSubject, selectedTopic]);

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
    if (selectedSubject !== "all") params.set("subject", selectedSubject);
    if (selectedTopic !== "all") params.set("topic", selectedTopic);
    return `/quiz?${params.toString()}`;
  }, [selectedSubject, selectedTopic]);

  const hasFilter = selectedSubject !== "all" || selectedTopic !== "all";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-[28px] sm:text-[34px] font-semibold tracking-tight text-foreground">
            Mistakes
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Deduplicated questions missed in completed quizzes, filtered by
            subject or topic.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Select
            value={selectedSubject}
            onValueChange={(next) => {
              setSelectedSubject(next);
              setSelectedTopic("all");
            }}
          >
            <SelectTrigger
              className="w-full sm:w-48 rounded-full"
              aria-label="Filter mistakes by subject"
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

          <Select value={selectedTopic} onValueChange={setSelectedTopic}>
            <SelectTrigger
              className="w-full sm:w-48 rounded-full"
              aria-label="Filter mistakes by topic"
            >
              <SelectValue placeholder="All topics" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All topics</SelectItem>
              {topicOptions.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {filteredMistakes.length > 0 ? (
            <Button asChild>
              <Link href={practiceHref} prefetch={false}>
                <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                Retake mistakes ({filteredMistakes.length})
              </Link>
            </Button>
          ) : null}

          {study.mistakes.length > 0 ? (
            <Button
              variant="outline"
              onClick={() => setClearConfirmOpen(true)}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Clear history
            </Button>
          ) : null}
        </div>
      </div>

      {loadingQuestions && questionsMap.size === 0 ? (
        <QuestionBankSkeleton count={3} />
      ) : filteredMistakes.length === 0 ? (
        <EmptyState
          icon={AlertCircle}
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
              <Button
                variant="outline"
                onClick={() => {
                  setSelectedSubject("all");
                  setSelectedTopic("all");
                }}
              >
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
        <div className="space-y-3.5">
          {filteredMistakes.map((entry) => {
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
                      {question.explanation ? (
                        <p className="text-sm text-muted-foreground leading-relaxed break-words">
                          {question.explanation}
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
        </div>
      )}

      <ConfirmDialog
        open={clearConfirmOpen}
        onOpenChange={setClearConfirmOpen}
        tone="destructive"
        icon={Trash2}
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
