"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FolderPlus,
  Loader2,
  Plus,
  Search,
  SkipForward,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { UploadIcon } from "@/components/icons/folion-icons";
import { useCatalog } from "@/components/providers/workspace-provider";
import type {
  ImportDifficulty,
  ImportFormat,
  ImportValidationReport,
  UniversalQuestionDraft,
  UniversalReviewerDraft,
} from "@/lib/import/schema";
import { cleanQuestionDistractors } from "@/lib/import/validator";
import { normalizeDuplicateKey } from "@/lib/validation/duplicates";
import { notifySuccess } from "@/lib/ui/toast";
import { ImportQuestionCard } from "@/components/import/import-question-card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TagInput } from "@/components/ui/tag-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  IncrementalListFooter,
  useIncrementalList,
} from "@/components/ui/incremental-list";
import { cn } from "@/lib/utils";

export type DestinationMode = "create" | "append";
type PreviewFilter =
  | "all"
  | "valid"
  | "mc"
  | "flashcard_only"
  | "duplicates"
  | "invalid";

export interface ImportDestinationState {
  mode: DestinationMode;
  subjectMode: "existing" | "new";
  subjectId: string;
  newSubjectName: string;
  topicMode: "existing" | "new";
  topicId: string;
  newTopicName: string;
  targetReviewerId: string;
  appendSectionTitle: string;
}

interface ImportPreviewEditorProps {
  draft: UniversalReviewerDraft;
  report: ImportValidationReport;
  detectedFormat: ImportFormat;
  parseWarnings: string[];
  destination: ImportDestinationState;
  checkingTargetDuplicates: boolean;
  submitting: boolean;
  onChangeDraft: (updater: (prev: UniversalReviewerDraft) => UniversalReviewerDraft) => void;
  onChangeDestination: (
    updater: (prev: ImportDestinationState) => ImportDestinationState
  ) => void;
  onBackToSource: () => void;
  onConfirmImport: () => Promise<void>;
}

const FORMAT_LABELS: Record<ImportFormat, string> = {
  json: "JSON",
  csv: "CSV",
  text: "Structured Text",
  unknown: "Auto",
};

export function ImportPreviewEditor({
  draft,
  report,
  detectedFormat,
  parseWarnings,
  destination,
  checkingTargetDuplicates,
  submitting,
  onChangeDraft,
  onChangeDestination,
  onBackToSource,
  onConfirmImport,
}: ImportPreviewEditorProps) {
  const { catalog, subjectById, topicById, topicsBySubject } = useCatalog();
  const [searchQuery, setSearchQuery] = React.useState("");
  const deferredSearchQuery = React.useDeferredValue(searchQuery);
  const [filter, setFilter] = React.useState<PreviewFilter>("all");
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  // Add-question modal state (keeps main draft valid until user submits)
  const [addDialogOpen, setAddDialogOpen] = React.useState(false);
  const [newQuestion, setNewQuestion] = React.useState("");
  const [newAnswer, setNewAnswer] = React.useState("");
  const [newDistractors, setNewDistractors] = React.useState<[string, string, string]>(["", "", ""]);
  const [newDifficulty, setNewDifficulty] = React.useState<ImportDifficulty | "">("");
  const [newExplanation, setNewExplanation] = React.useState("");

  const subjects = React.useMemo(
    () => catalog?.subjects ?? [],
    [catalog?.subjects]
  );
  const reviewers = React.useMemo(
    () => catalog?.reviewers ?? [],
    [catalog?.reviewers]
  );
  const topicsForSelectedSubject = React.useMemo(() => {
    if (destination.subjectMode !== "existing" || !destination.subjectId) {
      return [];
    }
    return topicsBySubject.get(destination.subjectId) ?? [];
  }, [destination.subjectMode, destination.subjectId, topicsBySubject]);

  const selectedAppendReviewer = React.useMemo(
    () => reviewers.find((r) => r.id === destination.targetReviewerId) ?? null,
    [reviewers, destination.targetReviewerId]
  );

  // Destination readiness check
  const destinationError = React.useMemo(() => {
    if (destination.mode === "append") {
      if (reviewers.length === 0) {
        return "You do not have any existing reviewers yet. Switch to Create new reviewer.";
      }
      if (!destination.targetReviewerId) {
        return "Select an existing reviewer to append to.";
      }
      return null;
    }

    if (destination.subjectMode === "existing" && !destination.subjectId) {
      return "Select an existing subject or create a new subject.";
    }
    if (
      destination.subjectMode === "new" &&
      destination.newSubjectName.trim().length === 0
    ) {
      return "Enter a name for the new subject.";
    }
    if (destination.topicMode === "existing" && !destination.topicId) {
      return "Select an existing topic or create a new topic.";
    }
    return null;
  }, [destination, reviewers.length]);

  const conflictDistractorCount = React.useMemo(
    () =>
      report.items.filter((item) =>
        item.errors.some(
          (e) =>
            e.code === "distractor_matches_answer" ||
            e.code === "duplicate_distractor" ||
            e.code === "too_many_distractors"
        )
      ).length,
    [report.items]
  );

  const filteredItems = React.useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    return report.items
      .map((item, idx) => ({ item, displayIndex: idx + 1 }))
      .filter(({ item }) => {
        const isDup = item.isDuplicateInBatch || item.isDuplicateInTarget;
        if (filter === "valid" && (item.status === "invalid" || isDup)) return false;
        if (
          filter === "mc" &&
          (!item.isMultipleChoiceCompatible || isDup)
        ) {
          return false;
        }
        if (
          filter === "flashcard_only" &&
          (item.status === "invalid" ||
            isDup ||
            item.isMultipleChoiceCompatible)
        ) {
          return false;
        }
        if (filter === "duplicates" && !isDup) return false;
        if (filter === "invalid" && item.status !== "invalid") return false;

        if (!q) return true;
        const d = item.draft;
        return (
          d.question.toLowerCase().includes(q) ||
          d.answer.toLowerCase().includes(q) ||
          d.distractors.some((dist) => dist.toLowerCase().includes(q)) ||
          d.explanation.toLowerCase().includes(q) ||
          d.sourceReference.toLowerCase().includes(q)
        );
      });
  }, [report.items, filter, deferredSearchQuery]);

  const listState = useIncrementalList(filteredItems, {
    pageSize: 20,
    resetKey: `${filter}|${deferredSearchQuery}|${draft.questions.length}`,
  });

  const handleUpdateQuestion = React.useCallback(
    (draftId: string, next: UniversalQuestionDraft) => {
      onChangeDraft((prev) => ({
        ...prev,
        questions: prev.questions.map((q) =>
          q.draftId === draftId ? next : q
        ),
      }));
    },
    [onChangeDraft]
  );

  const handleRemoveQuestion = React.useCallback(
    (draftId: string) => {
      onChangeDraft((prev) => ({
        ...prev,
        questions: prev.questions.filter((q) => q.draftId !== draftId),
      }));
    },
    [onChangeDraft]
  );

  const handleSkipAllDuplicates = () => {
    const dupIds = new Set(
      report.items
        .filter((item) => item.isDuplicateInBatch || item.isDuplicateInTarget)
        .map((item) => item.draft.draftId)
    );
    onChangeDraft((prev) => ({
      ...prev,
      questions: prev.questions.map((q) =>
        dupIds.has(q.draftId) ? { ...q, skipDuplicate: true } : q
      ),
    }));
  };

  const handleRemoveAllInvalid = () => {
    const invalidIds = new Set(
      report.items
        .filter((item) => item.status === "invalid")
        .map((item) => item.draft.draftId)
    );
    onChangeDraft((prev) => ({
      ...prev,
      questions: prev.questions.filter((q) => !invalidIds.has(q.draftId)),
    }));
  };

  const handleCleanAllConflictDistractors = () => {
    onChangeDraft((prev) => ({
      ...prev,
      questions: prev.questions.map((q) => cleanQuestionDistractors(q)),
    }));
  };

  const resetAddQuestionForm = React.useCallback(() => {
    setNewQuestion("");
    setNewAnswer("");
    setNewDistractors(["", "", ""]);
    setNewDifficulty("");
    setNewExplanation("");
  }, []);

  const openAddQuestionDialog = () => {
    resetAddQuestionForm();
    setAddDialogOpen(true);
  };

  const addFormError = React.useMemo(() => {
    const answerKey = normalizeDuplicateKey(newAnswer.trim());
    const seen = new Set<string>();
    for (const raw of newDistractors) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      const key = normalizeDuplicateKey(trimmed);
      if (answerKey && key === answerKey) {
        return "A wrong choice cannot match the correct answer.";
      }
      if (seen.has(key)) {
        return "Each wrong choice must be distinct.";
      }
      seen.add(key);
    }
    return null;
  }, [newAnswer, newDistractors]);

  const canSaveNewQuestion =
    newQuestion.trim().length > 0 &&
    newAnswer.trim().length > 0 &&
    !addFormError;

  const handleSubmitNewQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSaveNewQuestion) return;

    const newId = `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const cleanedDistractors = newDistractors
      .map((d) => d.trim())
      .filter((d) => d.length > 0);

    onChangeDraft((prev) => ({
      ...prev,
      questions: [
        ...prev.questions,
        {
          draftId: newId,
          sourceIndex: prev.questions.length + 1,
          question: newQuestion.trim(),
          answer: newAnswer.trim(),
          distractors: cleanedDistractors,
          explanation: newExplanation.trim(),
          difficulty: newDifficulty,
          sourceReference: "",
          tags: [],
        },
      ],
    }));

    setFilter("all");
    setSearchQuery("");
    setAddDialogOpen(false);
    resetAddQuestionForm();
    notifySuccess("Question added");
  };

  const canProceed =
    report.canImport &&
    !destinationError &&
    !checkingTargetDuplicates &&
    !submitting;

  const { summary } = report;

  const destinationSummaryText =
    destination.mode === "append" && selectedAppendReviewer
      ? `Append to "${selectedAppendReviewer.title}"`
      : `Create new reviewer "${draft.title.trim() || "Untitled"}"`;

  return (
    <div className="space-y-5">
      {/* Top Bar: Back + Format badge + Warnings */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onBackToSource}
          disabled={submitting}
          className="rounded-full"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to import source
        </Button>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="brand">Format: {FORMAT_LABELS[detectedFormat]}</Badge>
          {checkingTargetDuplicates ? (
            <Badge variant="outline">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              Checking duplicates...
            </Badge>
          ) : null}
        </div>
      </div>

      {parseWarnings.length > 0 ? (
        <div className="rounded-[14px] border border-brand/25 bg-brand-soft/50 px-4 py-3 text-xs text-brand-text space-y-1">
          {parseWarnings.map((w, i) => (
            <p key={i}>• {w}</p>
          ))}
        </div>
      ) : null}

      {/* Top Explicit Confirmation Bar (always immediately accessible above large question banks) */}
      <Card className="border-brand/25 bg-card">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1 min-w-0">
            <p className="text-sm font-semibold text-foreground">
              {canProceed ? (
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2
                    className="h-4 w-4 text-success shrink-0"
                    aria-hidden="true"
                  />
                  Ready to import {summary.readyToImportCount}{" "}
                  {summary.readyToImportCount === 1 ? "question" : "questions"}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-highlight-text">
                  <AlertTriangle
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  Resolve remaining items before confirming
                </span>
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {summary.invalidCount > 0
                ? `${summary.invalidCount} invalid ${summary.invalidCount === 1 ? "question needs" : "questions need"} editing or removal.`
                : summary.unresolvedDuplicateCount > 0
                  ? `${summary.unresolvedDuplicateCount} duplicate ${summary.unresolvedDuplicateCount === 1 ? "question needs" : "questions need"} to be skipped, edited, or removed.`
                  : destinationError
                    ? destinationError
                    : `${summary.multipleChoiceCompatibleCount} Quiz & Exam ready · ${summary.flashcardOnlyCount} Flashcards & Memorize only${
                        summary.skippedDuplicateCount > 0
                          ? ` · ${summary.skippedDuplicateCount} duplicate${summary.skippedDuplicateCount === 1 ? "" : "s"} skipped`
                          : ""
                      }`}
            </p>
          </div>

          <Button
            type="button"
            variant="brand"
            disabled={!canProceed}
            onClick={() => setConfirmOpen(true)}
            className="min-h-[48px] sm:min-h-[44px] w-full sm:w-auto rounded-full px-6 shrink-0"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Importing...
              </>
            ) : (
              <>
                <UploadIcon className="h-4 w-4" aria-hidden="true" />
                Confirm &amp; Import
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {/* Destination & Reviewer Metadata Card */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base font-semibold">
              Destination &amp; reviewer details
            </CardTitle>
            <div
              role="radiogroup"
              aria-label="Import destination mode"
              className="grid w-full grid-cols-2 rounded-full border border-border bg-surface-subtle p-1 sm:inline-flex sm:w-auto"
            >
              <button
                type="button"
                role="radio"
                aria-checked={destination.mode === "create"}
                onClick={() =>
                  onChangeDestination((prev) => ({ ...prev, mode: "create" }))
                }
                className={cn(
                  "rounded-full px-3.5 py-2 sm:py-1.5 text-xs font-medium transition-colors cursor-pointer min-h-[40px] sm:min-h-[34px]",
                  destination.mode === "create"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                New reviewer
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={destination.mode === "append"}
                disabled={reviewers.length === 0}
                onClick={() =>
                  onChangeDestination((prev) => ({
                    ...prev,
                    mode: "append",
                    targetReviewerId:
                      prev.targetReviewerId || reviewers[0]?.id || "",
                  }))
                }
                className={cn(
                  "rounded-full px-3.5 py-2 sm:py-1.5 text-xs font-medium transition-colors cursor-pointer min-h-[40px] sm:min-h-[34px] disabled:opacity-45 disabled:cursor-not-allowed",
                  destination.mode === "append"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Append to existing
              </button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {destination.mode === "create" ? (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Reviewer Title */}
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="import-reviewer-title">Reviewer title</Label>
                  <Input
                    id="import-reviewer-title"
                    value={draft.title}
                    onChange={(e) =>
                      onChangeDraft((prev) => ({
                        ...prev,
                        title: e.target.value,
                      }))
                    }
                    placeholder="e.g., Cell Biology — Cellular Respiration & ATP"
                    maxLength={240}
                  />
                  {report.titleError ? (
                    <p className="text-xs text-destructive-text">
                      {report.titleError}
                    </p>
                  ) : null}
                </div>

                {/* Subject selector or new subject */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="import-subject-select">Subject</Label>
                    {subjects.length > 0 ? (
                      <button
                        type="button"
                        onClick={() =>
                          onChangeDestination((prev) => ({
                            ...prev,
                            subjectMode:
                              prev.subjectMode === "existing" ? "new" : "existing",
                            topicMode:
                              prev.subjectMode === "existing"
                                ? "new"
                                : prev.topicMode,
                          }))
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-brand-text hover:underline cursor-pointer"
                      >
                        <FolderPlus className="h-3 w-3" aria-hidden="true" />
                        {destination.subjectMode === "existing"
                          ? "Create new"
                          : "Use existing"}
                      </button>
                    ) : null}
                  </div>

                  {destination.subjectMode === "existing" && subjects.length > 0 ? (
                    <Select
                      value={destination.subjectId}
                      onValueChange={(val) => {
                        const firstTopic = topicsBySubject.get(val)?.[0]?.id ?? "";
                        onChangeDestination((prev) => ({
                          ...prev,
                          subjectId: val,
                          topicId:
                            prev.topicMode === "existing" ? firstTopic : prev.topicId,
                        }));
                      }}
                    >
                      <SelectTrigger id="import-subject-select" className="h-10">
                        <SelectValue placeholder="Choose a subject" />
                      </SelectTrigger>
                      <SelectContent>
                        {subjects.map((sub) => (
                          <SelectItem key={sub.id} value={sub.id}>
                            {sub.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id="import-subject-select"
                      value={destination.newSubjectName}
                      onChange={(e) =>
                        onChangeDestination((prev) => ({
                          ...prev,
                          subjectMode: "new",
                          topicMode: "new",
                          newSubjectName: e.target.value,
                        }))
                      }
                      placeholder="New subject name (e.g., Biology)"
                      maxLength={160}
                    />
                  )}
                </div>

                {/* Topic selector or new topic */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="import-topic-select">Topic</Label>
                    {destination.subjectMode === "existing" &&
                    topicsForSelectedSubject.length > 0 ? (
                      <button
                        type="button"
                        onClick={() =>
                          onChangeDestination((prev) => ({
                            ...prev,
                            topicMode:
                              prev.topicMode === "existing" ? "new" : "existing",
                            topicId:
                              prev.topicMode === "new"
                                ? topicsForSelectedSubject[0]?.id ?? ""
                                : prev.topicId,
                          }))
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-brand-text hover:underline cursor-pointer"
                      >
                        {destination.topicMode === "existing"
                          ? "Create new topic"
                          : "Use existing topic"}
                      </button>
                    ) : null}
                  </div>

                  {destination.subjectMode === "existing" &&
                  destination.topicMode === "existing" &&
                  topicsForSelectedSubject.length > 0 ? (
                    <Select
                      value={destination.topicId}
                      onValueChange={(val) =>
                        onChangeDestination((prev) => ({ ...prev, topicId: val }))
                      }
                    >
                      <SelectTrigger id="import-topic-select" className="h-10">
                        <SelectValue placeholder="Choose a topic" />
                      </SelectTrigger>
                      <SelectContent>
                        {topicsForSelectedSubject.map((top) => (
                          <SelectItem key={top.id} value={top.id}>
                            {top.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id="import-topic-select"
                      value={destination.newTopicName}
                      onChange={(e) =>
                        onChangeDestination((prev) => ({
                          ...prev,
                          topicMode: "new",
                          newTopicName: e.target.value,
                        }))
                      }
                      placeholder={
                        draft.title.trim()
                          ? `Defaults to "${draft.title.trim().slice(0, 48)}"`
                          : "New topic name"
                      }
                      maxLength={160}
                    />
                  )}
                </div>
              </div>

              {/* Description & Tags */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="import-reviewer-desc">
                    Description <span className="text-muted-foreground font-normal">(optional)</span>
                  </Label>
                  <Textarea
                    id="import-reviewer-desc"
                    rows={2}
                    value={draft.description}
                    onChange={(e) =>
                      onChangeDraft((prev) => ({
                        ...prev,
                        description: e.target.value,
                      }))
                    }
                    placeholder="Short summary of this reviewer..."
                    maxLength={1000}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="import-reviewer-tags">
                    Tags <span className="text-muted-foreground font-normal">(up to 10)</span>
                  </Label>
                  <TagInput
                    id="import-reviewer-tags"
                    value={draft.tags}
                    onChange={(tags) =>
                      onChangeDraft((prev) => ({ ...prev, tags }))
                    }
                  />
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="import-append-reviewer">
                  Existing reviewer
                </Label>
                <Select
                  value={destination.targetReviewerId}
                  onValueChange={(val) =>
                    onChangeDestination((prev) => ({
                      ...prev,
                      targetReviewerId: val,
                    }))
                  }
                >
                  <SelectTrigger id="import-append-reviewer" className="h-10">
                    <SelectValue placeholder="Choose a reviewer to append to..." />
                  </SelectTrigger>
                  <SelectContent>
                    {reviewers.map((rev) => {
                      const top = topicById.get(rev.topic_id);
                      const sub = top ? subjectById.get(top.subject_id) : undefined;
                      return (
                        <SelectItem key={rev.id} value={rev.id}>
                          {rev.title}
                          {sub || top
                            ? ` — ${[sub?.name, top?.name].filter(Boolean).join(" / ")}`
                            : ""}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="import-append-heading">
                    Appended section heading{" "}
                    <span className="text-muted-foreground font-normal">(optional)</span>
                  </Label>
                  <Input
                    id="import-append-heading"
                    value={destination.appendSectionTitle}
                    onChange={(e) =>
                      onChangeDestination((prev) => ({
                        ...prev,
                        appendSectionTitle: e.target.value,
                      }))
                    }
                    placeholder={draft.title || "Imported Study Set"}
                    maxLength={240}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="import-append-tags">
                    Additional tags to merge{" "}
                    <span className="text-muted-foreground font-normal">(optional)</span>
                  </Label>
                  <TagInput
                    id="import-append-tags"
                    value={draft.tags}
                    onChange={(tags) =>
                      onChangeDraft((prev) => ({ ...prev, tags }))
                    }
                  />
                </div>
              </div>

              <div className="rounded-[12px] border border-success/25 bg-success-soft/50 px-3.5 py-2.5 text-xs text-success-text">
                Existing reviewer notes, questions, flashcard intervals, quiz history, and bookmarks will remain completely untouched.
              </div>
            </div>
          )}

          {destinationError ? (
            <p role="alert" className="text-xs text-destructive-text font-medium">
              {destinationError}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {/* Summary Statistics Strip */}
      <section
        aria-label="Import validation summary"
        className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6"
      >
        <div className="rounded-[16px] border border-border bg-card p-3.5">
          <p className="text-[11px] font-medium text-muted-foreground">
            Total detected
          </p>
          <p className="mt-1 text-xl font-semibold text-foreground tabular-nums">
            {summary.totalDetected}
          </p>
        </div>
        <div className="rounded-[16px] border border-border bg-card p-3.5">
          <p className="text-[11px] font-medium text-muted-foreground">
            Ready to import
          </p>
          <p className="mt-1 text-xl font-semibold text-success-text tabular-nums">
            {summary.readyToImportCount}
          </p>
        </div>
        <div className="rounded-[16px] border border-border bg-card p-3.5">
          <p className="text-[11px] font-medium text-muted-foreground">
            Quiz &amp; Exam (MC)
          </p>
          <p className="mt-1 text-xl font-semibold text-brand-text tabular-nums">
            {summary.multipleChoiceCompatibleCount}
          </p>
        </div>
        <div className="rounded-[16px] border border-border bg-card p-3.5">
          <p className="text-[11px] font-medium text-muted-foreground">
            Flashcards &amp; Memorize
          </p>
          <p className="mt-1 text-xl font-semibold text-foreground tabular-nums">
            {summary.flashcardCompatibleCount}
          </p>
        </div>
        <div className="rounded-[16px] border border-border bg-card p-3.5">
          <p className="text-[11px] font-medium text-muted-foreground">
            Duplicates
          </p>
          <p
            className={cn(
              "mt-1 text-xl font-semibold tabular-nums",
              summary.unresolvedDuplicateCount > 0
                ? "text-highlight-text"
                : "text-muted-foreground"
            )}
          >
            {summary.duplicateCount}
          </p>
        </div>
        <div className="rounded-[16px] border border-border bg-card p-3.5">
          <p className="text-[11px] font-medium text-muted-foreground">
            Invalid
          </p>
          <p
            className={cn(
              "mt-1 text-xl font-semibold tabular-nums",
              summary.invalidCount > 0
                ? "text-destructive-text"
                : "text-muted-foreground"
            )}
          >
            {summary.invalidCount}
          </p>
        </div>
      </section>

      {report.batchError ? (
        <div
          role="alert"
          className="rounded-[14px] border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-text"
        >
          {report.batchError}
        </div>
      ) : null}

      {/* Search, Filter & Bulk Resolution Toolbar */}
      <Card>
        <CardContent className="p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="relative w-full min-w-0 sm:min-w-[220px] sm:flex-1 sm:max-w-sm">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search detected questions..."
                aria-label="Search detected questions"
                className="h-10 sm:h-9 w-full rounded-full pl-9 pr-8 text-sm"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear question search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-surface-subtle hover:text-foreground cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              {summary.unresolvedDuplicateCount > 0 ? (
                <Button
                  type="button"
                  variant="soft"
                  size="sm"
                  onClick={handleSkipAllDuplicates}
                  className="min-h-[38px] sm:min-h-[34px] flex-auto sm:flex-initial justify-center rounded-full px-3.5 text-xs whitespace-nowrap"
                >
                  <SkipForward className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Skip duplicates ({summary.unresolvedDuplicateCount})
                </Button>
              ) : null}

              {conflictDistractorCount > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCleanAllConflictDistractors}
                  className="min-h-[38px] sm:min-h-[34px] flex-auto sm:flex-initial justify-center rounded-full px-3.5 text-xs whitespace-nowrap"
                >
                  <Wand2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Clean choices ({conflictDistractorCount})
                </Button>
              ) : null}

              {summary.invalidCount > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleRemoveAllInvalid}
                  className="min-h-[38px] sm:min-h-[34px] flex-auto sm:flex-initial justify-center rounded-full px-3.5 text-xs whitespace-nowrap text-destructive-text border-destructive/30 hover:bg-destructive-soft"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Remove invalid ({summary.invalidCount})
                </Button>
              ) : null}

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={openAddQuestionDialog}
                className="min-h-[38px] sm:min-h-[34px] flex-auto sm:flex-initial justify-center rounded-full px-3.5 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Add question
              </Button>
            </div>
          </div>

          {/* Filter Pills — wrap cleanly so labels never clip mid-word */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: "All", count: summary.totalDetected, alwaysShow: true },
                { id: "valid", label: "Valid", count: summary.readyToImportCount, alwaysShow: true },
                {
                  id: "mc",
                  label: "Quiz & Exam",
                  count: summary.multipleChoiceCompatibleCount,
                  alwaysShow: true,
                },
                {
                  id: "flashcard_only",
                  label: "Flashcard only",
                  count: summary.flashcardOnlyCount,
                  alwaysShow: false,
                },
                {
                  id: "duplicates",
                  label: "Duplicates",
                  count: summary.duplicateCount,
                  alwaysShow: false,
                },
                {
                  id: "invalid",
                  label: "Invalid",
                  count: summary.invalidCount,
                  alwaysShow: false,
                },
              ] as const
            )
              .filter((pill) => pill.alwaysShow || pill.count > 0 || filter === pill.id)
              .map((pill) => {
                const active = filter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setFilter(pill.id)}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer min-h-[36px] sm:min-h-[34px]",
                      active
                        ? "border-brand bg-brand-soft text-brand-text"
                        : "border-border bg-surface-subtle/60 text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <span>{pill.label}</span>
                    <span className="tabular-nums opacity-80">{pill.count}</span>
                  </button>
                );
              })}
          </div>
        </CardContent>
      </Card>

      {/* Editable Question List */}
      <div className="space-y-3">
        {listState.visibleItems.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              No questions match this filter or search query.
            </CardContent>
          </Card>
        ) : (
          listState.visibleItems.map(({ item, displayIndex }) => (
            <ImportQuestionCard
              key={item.draft.draftId}
              item={item}
              displayIndex={displayIndex}
              onUpdate={handleUpdateQuestion}
              onRemove={handleRemoveQuestion}
            />
          ))
        )}

        <IncrementalListFooter
          visibleCount={listState.visibleItems.length}
          totalCount={listState.totalCount}
          remainingCount={listState.remainingCount}
          pageSize={listState.pageSize}
          onShowMore={listState.showMore}
          onShowAll={listState.showAll}
          itemLabel="questions"
        />
      </div>

      {/* Add Question Modal (prevents inserting empty invalid drafts into the preview list) */}
      <Dialog
        open={addDialogOpen}
        onOpenChange={(open) => {
          setAddDialogOpen(open);
          if (!open) resetAddQuestionForm();
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add question</DialogTitle>
            <DialogDescription className="sr-only">
              Create a new question to include in this imported reviewer.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitNewQuestion} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="import-add-question" className="text-xs">
                Question
              </Label>
              <Textarea
                id="import-add-question"
                rows={2}
                value={newQuestion}
                onChange={(e) => setNewQuestion(e.target.value)}
                placeholder="Enter question prompt..."
                className="text-base sm:text-sm"
                autoFocus
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="import-add-answer" className="text-xs">
                Correct answer
              </Label>
              <Input
                id="import-add-answer"
                value={newAnswer}
                onChange={(e) => setNewAnswer(e.target.value)}
                placeholder="Enter the verified correct answer..."
                className="h-11 sm:h-10 text-base sm:text-sm"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">
                Wrong choices{" "}
                <span className="font-normal text-muted-foreground">
                  (optional — add 3 for Quiz &amp; Exam)
                </span>
              </Label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {newDistractors.map((val, idx) => (
                  <Input
                    key={`new-distractor-${idx}`}
                    value={val}
                    onChange={(e) => {
                      const next: [string, string, string] = [...newDistractors];
                      next[idx] = e.target.value;
                      setNewDistractors(next);
                    }}
                    placeholder={`Choice ${idx + 1}`}
                    aria-label={`Wrong choice ${idx + 1}`}
                    className="h-11 sm:h-10 text-base sm:text-sm"
                  />
                ))}
              </div>
              {addFormError ? (
                <p role="alert" className="text-xs text-destructive-text">
                  {addFormError}
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="import-add-difficulty" className="text-xs">
                  Difficulty{" "}
                  <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <Select
                  value={newDifficulty || "none"}
                  onValueChange={(v) =>
                    setNewDifficulty(v === "none" ? "" : (v as ImportDifficulty))
                  }
                >
                  <SelectTrigger
                    id="import-add-difficulty"
                    className="h-11 sm:h-10 text-base sm:text-sm"
                  >
                    <SelectValue placeholder="Unspecified" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Unspecified</SelectItem>
                    <SelectItem value="easy">Easy</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="hard">Hard</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="import-add-explanation" className="text-xs">
                  Explanation{" "}
                  <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <Input
                  id="import-add-explanation"
                  value={newExplanation}
                  onChange={(e) => setNewExplanation(e.target.value)}
                  placeholder="Why this answer is correct..."
                  className="h-11 sm:h-10 text-base sm:text-sm"
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddDialogOpen(false)}
                className="rounded-full"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="brand"
                disabled={!canSaveNewQuestion}
                className="rounded-full"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add question
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Explicit Confirmation Modal Before Saving */}
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        icon={UploadIcon}
        title={
          destination.mode === "append"
            ? "Append questions to reviewer?"
            : "Confirm reviewer import?"
        }
        description={`${destinationSummaryText} with ${summary.readyToImportCount} verified ${
          summary.readyToImportCount === 1 ? "question" : "questions"
        } (${summary.multipleChoiceCompatibleCount} ready for Quiz & Exam, ${
          summary.flashcardOnlyCount
        } for Flashcards & Memorize only${
          summary.skippedDuplicateCount > 0
            ? `, ${summary.skippedDuplicateCount} skipped as duplicate`
            : ""
        }).`}
        cancelLabel="Review again"
        confirmLabel={
          destination.mode === "append" ? "Append & Save" : "Save Reviewer"
        }
        onConfirm={async () => {
          setConfirmOpen(false);
          await onConfirmImport();
        }}
      />
    </div>
  );
}
