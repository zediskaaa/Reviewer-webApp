"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardPaste,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FileUp,
  GraduationCap,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import {
  FlashcardsIcon,
  FOLION_ICON_TONES,
  MemorizeIcon,
  PracticeQuizIcon,
  ReviewersIcon,
  SuccessIcon,
  UploadIcon,
} from "@/components/icons/folion-icons";
import { useCatalog } from "@/components/providers/workspace-provider";
import { useBeforeUnloadWarning } from "@/hooks/use-unsaved-changes";
import {
  invalidateCachedReviewer,
  invalidateCachedTopicQuestions,
  invalidateCatalogCache,
} from "@/lib/cache/indexed-db";
import { playSound } from "@/lib/audio/sound-engine";
import { notifyError, notifySuccess } from "@/lib/ui/toast";
import {
  detectImportFormat,
  parseUniversalImport,
} from "@/lib/import/parser";
import {
  validateImportFileMeta,
  type ImportFormat,
  type UniversalReviewerDraft,
} from "@/lib/import/schema";
import { validateUniversalDraft } from "@/lib/import/validator";
import {
  SAMPLE_UNIVERSAL_REVIEWER_CSV,
  SAMPLE_UNIVERSAL_REVIEWER_JSON,
  SAMPLE_UNIVERSAL_REVIEWER_TXT,
} from "@/lib/import/prompt-generator";
import {
  importUniversalReviewerAction,
  loadExistingTopicQuestionKeysAction,
  type UniversalImportResultData,
} from "@/features/import/actions";
import { AiPromptGenerator } from "@/components/import/ai-prompt-generator";
import {
  ImportPreviewEditor,
  type ImportDestinationState,
} from "@/components/import/import-preview-editor";
import {
  PAGE_STACK_CLASS,
  PageHeader,
} from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

type SourceTab = "upload" | "paste" | "prompt";
type WorkflowStage = "source" | "preview" | "complete";

interface UploadedFileInfo {
  name: string;
  sizeBytes: number;
  detectedFormat: ImportFormat;
  status: "parsing" | "parsed" | "error";
  statusMessage: string;
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function createClientUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

const FORMAT_DISPLAY: Record<ImportFormat, string> = {
  json: "JSON",
  csv: "CSV",
  text: "Structured Text",
  unknown: "Auto-detect",
};

const WORKFLOW_STEPS = [
  { id: "source", label: "Import Method" },
  { id: "validate", label: "Parse & Validate" },
  { id: "preview", label: "Preview & Edit" },
  { id: "complete", label: "Start Reviewing" },
] as const;

export function UniversalImportStudio() {
  const searchParams = useSearchParams();
  const initialTabParam = searchParams.get("tab");
  const initialSubjectParam = searchParams.get("subject") ?? "";
  const initialTopicParam = searchParams.get("topic") ?? "";
  const initialAppendReviewerParam = searchParams.get("appendReviewer") ?? "";

  const {
    userId,
    catalog,
    refreshCatalog,
    subjectById,
    topicById,
    reviewerById,
  } = useCatalog();

  const [sourceTab, setSourceTab] = React.useState<SourceTab>(() => {
    if (initialTabParam === "prompt") return "prompt";
    if (initialTabParam === "paste") return "paste";
    return "upload";
  });
  const [stage, setStage] = React.useState<WorkflowStage>("source");

  // Source step state
  const [pasteText, setPasteText] = React.useState("");
  const [isDragging, setIsDragging] = React.useState(false);
  const [uploadedFile, setUploadedFile] = React.useState<UploadedFileInfo | null>(
    null
  );
  const [parsing, setParsing] = React.useState(false);
  const [parseError, setParseError] = React.useState<string | null>(null);
  const [parseSuggestion, setParseSuggestion] = React.useState<string | null>(
    null
  );
  const [parseWarnings, setParseWarnings] = React.useState<string[]>([]);
  const [detectedFormat, setDetectedFormat] =
    React.useState<ImportFormat>("unknown");
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // Preview & destination state
  const [draft, setDraft] = React.useState<UniversalReviewerDraft | null>(null);
  const [clientImportId, setClientImportId] = React.useState<string>(() =>
    createClientUuid()
  );
  const [destination, setDestination] = React.useState<ImportDestinationState>(
    () => ({
      mode: initialAppendReviewerParam ? "append" : "create",
      subjectMode: initialSubjectParam ? "existing" : "existing",
      subjectId: initialSubjectParam,
      newSubjectName: "",
      topicMode: initialTopicParam ? "existing" : "new",
      topicId: initialTopicParam,
      newTopicName: "",
      targetReviewerId: initialAppendReviewerParam,
      appendSectionTitle: "",
    })
  );

  const [existingKeysByTopic, setExistingKeysByTopic] = React.useState<
    Record<string, string[]>
  >({});
  const [submitting, setSubmitting] = React.useState(false);
  const [completedImport, setCompletedImport] =
    React.useState<UniversalImportResultData | null>(null);

  const hasUnsavedWork =
    stage === "preview" || (stage === "source" && pasteText.trim().length > 0);
  useBeforeUnloadWarning(hasUnsavedWork && !submitting);

  // Derive effective destination with catalog & URL fallbacks without setState-in-effect
  const effectiveDestination = React.useMemo<ImportDestinationState>(() => {
    if (!catalog) return destination;
    const next = { ...destination };

    if (
      initialAppendReviewerParam &&
      reviewerById.has(initialAppendReviewerParam) &&
      !next.targetReviewerId
    ) {
      next.mode = "append";
      next.targetReviewerId = initialAppendReviewerParam;
    }

    if (initialTopicParam && topicById.has(initialTopicParam)) {
      const t = topicById.get(initialTopicParam)!;
      if (!next.topicId) {
        next.topicMode = "existing";
        next.topicId = t.id;
      }
      if (!next.subjectId) {
        next.subjectMode = "existing";
        next.subjectId = t.subject_id;
      }
    } else if (initialSubjectParam && subjectById.has(initialSubjectParam)) {
      if (!next.subjectId) {
        next.subjectMode = "existing";
        next.subjectId = initialSubjectParam;
      }
    } else if (catalog.subjects.length === 0) {
      next.subjectMode = "new";
      next.topicMode = "new";
    } else if (
      next.subjectMode === "existing" &&
      !next.subjectId &&
      catalog.subjects[0]
    ) {
      next.subjectId = catalog.subjects[0].id;
    }

    return next;
  }, [
    catalog,
    destination,
    initialAppendReviewerParam,
    initialSubjectParam,
    initialTopicParam,
    reviewerById,
    subjectById,
    topicById,
  ]);

  // Resolve active existing topicId for live duplicate detection
  const activeExistingTopicId = React.useMemo(() => {
    if (effectiveDestination.mode === "append") {
      const rev = reviewerById.get(effectiveDestination.targetReviewerId);
      return rev?.topic_id ?? null;
    }
    if (
      effectiveDestination.topicMode === "existing" &&
      effectiveDestination.topicId
    ) {
      return effectiveDestination.topicId;
    }
    return null;
  }, [effectiveDestination, reviewerById]);

  const checkingTargetDuplicates =
    stage === "preview" &&
    Boolean(activeExistingTopicId) &&
    existingKeysByTopic[activeExistingTopicId!] === undefined;

  React.useEffect(() => {
    if (stage !== "preview" || !activeExistingTopicId) return;
    if (existingKeysByTopic[activeExistingTopicId] !== undefined) return;

    let cancelled = false;
    void loadExistingTopicQuestionKeysAction(activeExistingTopicId)
      .then((res) => {
        if (cancelled) return;
        setExistingKeysByTopic((prev) => ({
          ...prev,
          [activeExistingTopicId]: res.ok ? res.data.keys : [],
        }));
      })
      .catch(() => {
        if (cancelled) return;
        setExistingKeysByTopic((prev) => ({
          ...prev,
          [activeExistingTopicId]: [],
        }));
      });

    return () => {
      cancelled = true;
    };
  }, [stage, activeExistingTopicId, existingKeysByTopic]);

  const targetExistingKeySet = React.useMemo(() => {
    if (!activeExistingTopicId) return new Set<string>();
    return new Set(existingKeysByTopic[activeExistingTopicId] ?? []);
  }, [activeExistingTopicId, existingKeysByTopic]);

  const validationReport = React.useMemo(() => {
    if (!draft) return null;
    return validateUniversalDraft(draft, {
      existingQuestionKeys: targetExistingKeySet,
      requireTitle: effectiveDestination.mode === "create",
    });
  }, [draft, targetExistingKeySet, effectiveDestination.mode]);

  const livePasteFormat = React.useMemo(
    () => (pasteText.trim() ? detectImportFormat(pasteText) : "unknown"),
    [pasteText]
  );

  // Sync subject match from parsed draft metadata when creating a new reviewer
  const applyParsedDraftToWorkspace = React.useCallback(
    (
      parsedDraft: UniversalReviewerDraft,
      format: ImportFormat,
      warnings: string[]
    ) => {
      setDraft(parsedDraft);
      setDetectedFormat(format);
      setParseWarnings(warnings);
      setParseError(null);
      setParseSuggestion(null);
      setClientImportId(createClientUuid());

      setDestination((prev) => {
        if (prev.mode === "append") {
          return {
            ...prev,
            appendSectionTitle: prev.appendSectionTitle || parsedDraft.title,
          };
        }
        const next = { ...prev };
        const suggestedSub = parsedDraft.subject.trim();
        const catalogSubjects = catalog?.subjects ?? [];

        if (suggestedSub && !initialSubjectParam && !initialTopicParam) {
          const matchedSubject = catalogSubjects.find(
            (s) => s.name.trim().toLowerCase() === suggestedSub.toLowerCase()
          );
          if (matchedSubject) {
            next.subjectMode = "existing";
            next.subjectId = matchedSubject.id;
          } else {
            next.subjectMode = "new";
            next.newSubjectName = suggestedSub;
            next.topicMode = "new";
          }
        } else if (catalogSubjects.length === 0) {
          next.subjectMode = "new";
          next.newSubjectName = suggestedSub || next.newSubjectName || "General";
          next.topicMode = "new";
        }

        if (next.topicMode === "new" && !next.newTopicName && parsedDraft.title) {
          next.newTopicName = parsedDraft.title.slice(0, 160);
        }
        return next;
      });

      setStage("preview");
      playSound("success");
    },
    [catalog?.subjects, initialSubjectParam, initialTopicParam]
  );

  const runParse = React.useCallback(
    (rawContent: string, fileName?: string, preferredFormat?: ImportFormat) => {
      setParsing(true);
      setParseError(null);
      setParseSuggestion(null);

      try {
        const result = parseUniversalImport(rawContent, {
          fileName,
          preferredFormat,
        });

        setDetectedFormat(result.detectedFormat);

        if (!result.ok || !result.draft) {
          setParseError(result.parseError ?? "Unable to parse the provided content.");
          setParseSuggestion(result.parseSuggestion);
          setParseWarnings(result.parseWarnings);
          if (fileName) {
            setUploadedFile((prev) =>
              prev
                ? {
                    ...prev,
                    detectedFormat: result.detectedFormat,
                    status: "error",
                    statusMessage: result.parseError ?? "Parsing failed",
                  }
                : null
            );
          }
          playSound("error");
          return;
        }

        if (fileName) {
          setUploadedFile((prev) =>
            prev
              ? {
                  ...prev,
                  detectedFormat: result.detectedFormat,
                  status: "parsed",
                  statusMessage: `Parsed ${result.draft!.questions.length} ${
                    result.draft!.questions.length === 1 ? "question" : "questions"
                  }`,
                }
              : null
          );
        }

        applyParsedDraftToWorkspace(
          result.draft,
          result.detectedFormat,
          result.parseWarnings
        );
      } finally {
        setParsing(false);
      }
    },
    [applyParsedDraftToWorkspace]
  );

  const handleSelectedFile = async (file: File) => {
    setParseError(null);
    setParseSuggestion(null);

    const fileValidation = validateImportFileMeta({
      name: file.name,
      size: file.size,
      type: file.type,
    });

    if (!fileValidation.ok) {
      setUploadedFile({
        name: file.name,
        sizeBytes: file.size,
        detectedFormat: "unknown",
        status: "error",
        statusMessage: fileValidation.error,
      });
      setParseError(fileValidation.error);
      setParseSuggestion(fileValidation.suggestion);
      playSound("error");
      return;
    }

    const initialFormat: ImportFormat =
      fileValidation.extension === ".json"
        ? "json"
        : fileValidation.extension === ".csv"
          ? "csv"
          : "text";

    setUploadedFile({
      name: file.name,
      sizeBytes: file.size,
      detectedFormat: initialFormat,
      status: "parsing",
      statusMessage: "Reading and parsing file...",
    });

    try {
      const text = await file.text();
      setPasteText(text);
      runParse(text, file.name);
    } catch {
      const msg = "Could not read the selected file.";
      setUploadedFile({
        name: file.name,
        sizeBytes: file.size,
        detectedFormat: initialFormat,
        status: "error",
        statusMessage: msg,
      });
      setParseError(msg);
      setParseSuggestion("Verify the file is readable and try selecting it again.");
      playSound("error");
    }
  };

  const handleFileInputChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    await handleSelectedFile(file);
  };

  const handleDrop = async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    await handleSelectedFile(file);
  };

  const handleLoadSample = (content: string, format: "json" | "csv" | "text") => {
    setPasteText(content);
    setSourceTab("paste");
    runParse(content, undefined, format);
  };

  const handleConfirmImport = async () => {
    if (!draft || !validationReport || !validationReport.canImport || submitting) {
      return;
    }

    const readyQuestions = validationReport.items
      .filter((item) => {
        const isDup = item.isDuplicateInBatch || item.isDuplicateInTarget;
        if (item.status === "invalid") return false;
        if (isDup && item.draft.skipDuplicate) return false;
        return !isDup;
      })
      .map((item) => ({
        question: item.draft.question,
        answer: item.draft.answer,
        distractors: item.validDistractors,
        explanation: item.draft.explanation,
        difficulty: item.draft.difficulty,
        sourceReference: item.draft.sourceReference,
        tags: item.draft.tags,
      }));

    if (readyQuestions.length === 0) {
      notifyError("Nothing to import", "Include at least one valid question.");
      return;
    }

    setSubmitting(true);
    try {
      const payload =
        effectiveDestination.mode === "append"
          ? {
              mode: "append" as const,
              clientImportId,
              targetReviewerId: effectiveDestination.targetReviewerId,
              appendSectionTitle:
                effectiveDestination.appendSectionTitle.trim() ||
                draft.title.trim(),
              tags: draft.tags,
              questions: readyQuestions,
            }
          : {
              mode: "create" as const,
              clientImportId,
              subjectMode: effectiveDestination.subjectMode,
              subjectId:
                effectiveDestination.subjectMode === "existing"
                  ? effectiveDestination.subjectId
                  : undefined,
              newSubjectName:
                effectiveDestination.subjectMode === "new"
                  ? effectiveDestination.newSubjectName
                  : undefined,
              topicMode: effectiveDestination.topicMode,
              topicId:
                effectiveDestination.topicMode === "existing"
                  ? effectiveDestination.topicId
                  : undefined,
              newTopicName:
                effectiveDestination.topicMode === "new"
                  ? effectiveDestination.newTopicName.trim() ||
                    draft.title.trim()
                  : undefined,
              title: draft.title,
              description: draft.description,
              tags: draft.tags,
              questions: readyQuestions,
            };

      const res = await importUniversalReviewerAction(payload);
      if (!res.ok) {
        playSound("error");
        notifyError("Import failed", res.error);
        return;
      }

      // Synchronize client IndexedDB caches immediately so all study modes reflect saved data
      await invalidateCatalogCache(userId);
      await invalidateCachedTopicQuestions(userId, res.data.topicId);
      await invalidateCachedReviewer(userId, res.data.reviewerId);
      await refreshCatalog();

      setCompletedImport(res.data);
      setStage("complete");
      playSound("success");
      notifySuccess(
        res.data.mode === "append"
          ? `Appended ${res.data.insertedTotal} ${
              res.data.insertedTotal === 1 ? "question" : "questions"
            }`
          : `Imported "${res.data.reviewerTitle}"`,
        {
          description: `${res.data.insertedTotal} study ${
            res.data.insertedTotal === 1 ? "item" : "items"
          } saved and ready across your study modes.`,
        }
      );
    } catch (err) {
      playSound("error");
      notifyError("Import failed", err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetAll = () => {
    setStage("source");
    setDraft(null);
    setPasteText("");
    setUploadedFile(null);
    setParseError(null);
    setParseSuggestion(null);
    setParseWarnings([]);
    setDetectedFormat("unknown");
    setCompletedImport(null);
    setClientImportId(createClientUuid());
  };

  const activeStepIndex =
    stage === "source" ? 0 : stage === "preview" ? 2 : 3;

  const subjectHintForPrompt =
    (effectiveDestination.subjectMode === "existing"
      ? subjectById.get(effectiveDestination.subjectId)?.name
      : effectiveDestination.newSubjectName) ?? "";

  return (
    <div className={PAGE_STACK_CLASS}>
      <PageHeader
        title="Smart Import"
        actions={
          stage === "source" && sourceTab !== "prompt" ? (
            <Button
              type="button"
              variant="soft"
              onClick={() => setSourceTab("prompt")}
              className="min-h-[40px] rounded-full px-4"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Copy AI Prompt
            </Button>
          ) : stage === "complete" ? (
            <Button
              type="button"
              variant="outline"
              onClick={handleResetAll}
              className="min-h-[40px] rounded-full px-4"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Import another
            </Button>
          ) : undefined
        }
      />

      {/* Workflow Stepper */}
      <nav aria-label="Import workflow progress">
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {WORKFLOW_STEPS.map((step, idx) => {
            const done = idx < activeStepIndex || stage === "complete";
            const current = idx === activeStepIndex && stage !== "complete";
            return (
              <li
                key={step.id}
                aria-current={current ? "step" : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-[14px] border px-3 py-2.5 text-xs transition-colors",
                  current
                    ? "border-brand bg-brand-soft/70 text-brand-text font-semibold"
                    : done
                      ? "border-success/30 bg-success-soft/50 text-success-text font-medium"
                      : "border-border bg-card text-muted-foreground"
                )}
              >
                <span
                  className={cn(
                    "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums",
                    current
                      ? "bg-brand text-white"
                      : done
                        ? "bg-success text-white"
                        : "bg-surface-subtle text-muted-foreground border border-border"
                  )}
                >
                  {done ? <Check className="h-3 w-3" aria-hidden="true" /> : idx + 1}
                </span>
                <span className="truncate">{step.label}</span>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* STAGE 1: IMPORT METHOD OR COPY AI PROMPT */}
      {stage === "source" ? (
        <div className="space-y-5">
          <Tabs
            value={sourceTab}
            onValueChange={(v) => {
              setSourceTab(v as SourceTab);
              setParseError(null);
              setParseSuggestion(null);
            }}
          >
            <TabsList className="grid w-full grid-cols-3 p-1 sm:inline-flex sm:w-auto">
              <TabsTrigger
                value="upload"
                className="min-h-[40px] sm:min-h-[36px] px-3 sm:px-4 gap-1.5 text-xs sm:text-sm"
              >
                <FileUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Upload File</span>
              </TabsTrigger>
              <TabsTrigger
                value="paste"
                className="min-h-[40px] sm:min-h-[36px] px-3 sm:px-4 gap-1.5 text-xs sm:text-sm"
              >
                <ClipboardPaste className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Paste Text</span>
              </TabsTrigger>
              <TabsTrigger
                value="prompt"
                className="min-h-[40px] sm:min-h-[36px] px-3 sm:px-4 gap-1.5 text-xs sm:text-sm"
              >
                <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Copy AI Prompt</span>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {sourceTab === "upload" ? (
            <Card>
              <CardContent className="p-5 sm:p-6 space-y-5">
                <div
                  role="region"
                  aria-label="File upload dropzone"
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={cn(
                    "flex flex-col items-center justify-center rounded-[20px] border-2 border-dashed px-5 py-10 text-center transition-colors",
                    isDragging
                      ? "border-brand bg-brand-soft/50"
                      : "border-border-strong bg-surface-subtle/50 hover:border-brand/50"
                  )}
                >
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                    <UploadIcon className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <p className="text-base font-semibold text-foreground">
                    Drop your reviewer file here
                  </p>
                  <p className="mt-1 max-w-md text-xs sm:text-sm text-muted-foreground">
                    Supports Folionz <strong>.json</strong>, <strong>.csv</strong>, and structured{" "}
                    <strong>.txt</strong> files up to 2 MB (max 500 questions).
                  </p>

                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                    <Button
                      type="button"
                      variant="brand"
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-[44px] rounded-full px-5"
                    >
                      <FileUp className="h-4 w-4" aria-hidden="true" />
                      Choose file
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        handleLoadSample(SAMPLE_UNIVERSAL_REVIEWER_JSON, "json")
                      }
                      className="min-h-[44px] rounded-full px-4"
                    >
                      Try sample JSON
                    </Button>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,.csv,.txt,application/json,text/csv,text/plain"
                    onChange={handleFileInputChange}
                    className="sr-only"
                    aria-label="Upload JSON, CSV, or TXT reviewer file"
                  />
                </div>

                {/* Uploaded File Status Bar */}
                {uploadedFile ? (
                  <div
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-3 rounded-[14px] border px-4 py-3 text-xs sm:text-sm",
                      uploadedFile.status === "error"
                        ? "border-destructive/35 bg-destructive-soft/50"
                        : "border-border bg-surface-subtle/70"
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-foreground truncate">
                        {uploadedFile.name}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {formatByteSize(uploadedFile.sizeBytes)} ·{" "}
                        {FORMAT_DISPLAY[uploadedFile.detectedFormat]} ·{" "}
                        {uploadedFile.statusMessage}
                      </p>
                    </div>
                    <Badge
                      variant={
                        uploadedFile.status === "error"
                          ? "destructive"
                          : uploadedFile.status === "parsed"
                            ? "success"
                            : "brand"
                      }
                    >
                      {uploadedFile.status === "parsing" ? (
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                      ) : null}
                      {uploadedFile.status === "parsing"
                        ? "Parsing"
                        : uploadedFile.status === "parsed"
                          ? "Parsed"
                          : "Error"}
                    </Badge>
                  </div>
                ) : null}

                {parseError ? (
                  <div
                    role="alert"
                    className="rounded-[14px] border border-destructive/30 bg-destructive-soft p-4 text-sm text-destructive-text space-y-1.5"
                  >
                    <p className="font-semibold">{parseError}</p>
                    {parseSuggestion ? (
                      <p className="text-xs opacity-90">{parseSuggestion}</p>
                    ) : null}
                  </div>
                ) : null}

                {/* Unobtrusive AI Prompt Callout */}
                <div className="flex flex-col gap-3 rounded-[16px] border border-border bg-surface-subtle/60 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      Have a PDF, PowerPoint, or lecture notes instead?
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Copy Folionz&apos;s AI prompt, attach your files in ChatGPT, Gemini, or Claude, and import the JSON here — zero API costs.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSourceTab("prompt")}
                    className="min-h-[40px] rounded-full shrink-0"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                    Open AI Prompt Generator
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {sourceTab === "paste" ? (
            <Card>
              <CardContent className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <Label htmlFor="universal-paste-input" className="text-sm font-semibold">
                      Paste AI-generated reviewer content
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Accepts raw JSON, Markdown <code className="font-mono">```json</code> blocks, CSV, or numbered Q&amp;A text.
                    </p>
                  </div>

                  {livePasteFormat !== "unknown" ? (
                    <Badge variant="brand">
                      Detected: {FORMAT_DISPLAY[livePasteFormat]}
                    </Badge>
                  ) : null}
                </div>

                <Textarea
                  id="universal-paste-input"
                  rows={12}
                  value={pasteText}
                  onChange={(e) => {
                    setPasteText(e.target.value);
                    setParseError(null);
                    setParseSuggestion(null);
                  }}
                  placeholder={`Paste ChatGPT / Gemini / Claude JSON output here...\n\nOr paste structured text:\n1. Which organelle produces most cellular ATP?\nA) Golgi apparatus\nB) Mitochondrion\nC) Lysosome\nD) Peroxisome\nAnswer: B`}
                  className="font-mono text-xs sm:text-[13px] leading-relaxed"
                />

                {parseError ? (
                  <div
                    role="alert"
                    className="rounded-[14px] border border-destructive/30 bg-destructive-soft p-4 text-sm text-destructive-text space-y-1.5"
                  >
                    <p className="font-semibold">{parseError}</p>
                    {parseSuggestion ? (
                      <p className="text-xs opacity-90">{parseSuggestion}</p>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-muted-foreground mr-1">
                      Load sample:
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPasteText(SAMPLE_UNIVERSAL_REVIEWER_JSON)}
                      className="rounded-full text-xs"
                    >
                      <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
                      JSON
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPasteText(SAMPLE_UNIVERSAL_REVIEWER_CSV)}
                      className="rounded-full text-xs"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                      CSV
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPasteText(SAMPLE_UNIVERSAL_REVIEWER_TXT)}
                      className="rounded-full text-xs"
                    >
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      Text
                    </Button>
                    {pasteText.trim() ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setPasteText("");
                          setParseError(null);
                          setParseSuggestion(null);
                        }}
                        className="rounded-full text-xs text-muted-foreground"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        Clear
                      </Button>
                    ) : null}
                  </div>

                  <Button
                    type="button"
                    variant="brand"
                    disabled={!pasteText.trim() || parsing}
                    onClick={() => runParse(pasteText)}
                    className="min-h-[44px] rounded-full px-6"
                  >
                    {parsing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        Parsing...
                      </>
                    ) : (
                      <>
                        Parse &amp; Preview
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {sourceTab === "prompt" ? (
            <AiPromptGenerator
              defaultSubjectHint={subjectHintForPrompt}
              onLoadSample={handleLoadSample}
              onGoToPaste={() => setSourceTab("paste")}
            />
          ) : null}
        </div>
      ) : null}

      {/* STAGE 2 & 3: PREVIEW, VALIDATE & INLINE EDIT */}
      {stage === "preview" && draft && validationReport ? (
        <ImportPreviewEditor
          draft={draft}
          report={validationReport}
          detectedFormat={detectedFormat}
          parseWarnings={parseWarnings}
          destination={effectiveDestination}
          checkingTargetDuplicates={checkingTargetDuplicates}
          submitting={submitting}
          onChangeDraft={(updater) => {
            setDraft((prev) => (prev ? updater(prev) : prev));
            setClientImportId(createClientUuid());
          }}
          onChangeDestination={(updater) =>
            setDestination(() => updater(effectiveDestination))
          }
          onBackToSource={() => setStage("source")}
          onConfirmImport={handleConfirmImport}
        />
      ) : null}

      {/* STAGE 4: SAVED & START REVIEWING */}
      {stage === "complete" && completedImport ? (
        <div className="space-y-5">
          <Card className="border-success/35 bg-card">
            <CardContent className="p-6 sm:p-7 space-y-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-success-soft text-success-text">
                    <SuccessIcon className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <Badge variant="success">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      {completedImport.mode === "append"
                        ? "Appended & synced"
                        : "Saved & synced"}
                    </Badge>
                    <h2 className="text-xl font-semibold text-foreground tracking-tight">
                      {completedImport.reviewerTitle}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      Saved{" "}
                      <strong className="text-foreground">
                        {completedImport.insertedTotal}
                      </strong>{" "}
                      unified study{" "}
                      {completedImport.insertedTotal === 1 ? "item" : "items"} (
                      {completedImport.insertedMultipleChoice} Multiple Choice ·{" "}
                      {completedImport.insertedFlashcardOnly} Flashcards &amp; Memorize only
                      {completedImport.skippedDuplicates > 0
                        ? ` · ${completedImport.skippedDuplicates} duplicate${
                            completedImport.skippedDuplicates === 1 ? "" : "s"
                          } skipped`
                        : ""}
                      ).
                    </p>
                  </div>
                </div>

                <Button
                  asChild
                  variant="outline"
                  className="min-h-[40px] rounded-full shrink-0"
                >
                  <Link href={`/reviewers/${completedImport.reviewerId}`}>
                    <ReviewersIcon className="h-4 w-4" aria-hidden="true" />
                    Open reviewer notes
                  </Link>
                </Button>
              </div>

              {/* Direct Study Mode Launch Cards */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Link
                  href={`/flashcards?topic=${completedImport.topicId}`}
                  className="group flex flex-col justify-between rounded-[18px] border border-border bg-surface-subtle/60 p-4 transition-colors hover:border-brand/45 hover:bg-brand-soft/35 min-h-[112px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <FlashcardsIcon
                      className={cn("h-5 w-5", FOLION_ICON_TONES.flashcards)}
                      aria-hidden="true"
                    />
                    <Badge variant="success" className="text-[11px]">
                      {completedImport.insertedTotal} cards
                    </Badge>
                  </div>
                  <div className="mt-3">
                    <p className="text-sm font-semibold text-foreground group-hover:text-brand-text">
                      Flashcards
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Spaced repetition Q&amp;A review
                    </p>
                  </div>
                </Link>

                <Link
                  href={`/memorize?reviewer=${completedImport.reviewerId}`}
                  className="group flex flex-col justify-between rounded-[18px] border border-border bg-surface-subtle/60 p-4 transition-colors hover:border-brand/45 hover:bg-brand-soft/35 min-h-[112px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <MemorizeIcon
                      className={cn("h-5 w-5", FOLION_ICON_TONES.memorize)}
                      aria-hidden="true"
                    />
                    <Badge variant="brand" className="text-[11px]">
                      Ready
                    </Badge>
                  </div>
                  <div className="mt-3">
                    <p className="text-sm font-semibold text-foreground group-hover:text-brand-text">
                      Memorize
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Progressive &amp; active recall
                    </p>
                  </div>
                </Link>

                {completedImport.insertedMultipleChoice > 0 ? (
                  <Link
                    href={`/quiz?topic=${completedImport.topicId}&mode=practice`}
                    className="group flex flex-col justify-between rounded-[18px] border border-border bg-surface-subtle/60 p-4 transition-colors hover:border-brand/45 hover:bg-brand-soft/35 min-h-[112px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <PracticeQuizIcon
                        className={cn("h-5 w-5", FOLION_ICON_TONES.quiz)}
                        aria-hidden="true"
                      />
                      <Badge variant="success" className="text-[11px]">
                        {completedImport.insertedMultipleChoice} MC
                      </Badge>
                    </div>
                    <div className="mt-3">
                      <p className="text-sm font-semibold text-foreground group-hover:text-brand-text">
                        Practice Quiz
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Shuffled choices &amp; feedback
                      </p>
                    </div>
                  </Link>
                ) : (
                  <div className="flex flex-col justify-between rounded-[18px] border border-dashed border-border bg-surface-subtle/40 p-4 opacity-70 min-h-[112px]">
                    <div className="flex items-center justify-between gap-2">
                      <PracticeQuizIcon
                        className="h-5 w-5 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <Badge variant="outline" className="text-[11px]">
                        Needs distractors
                      </Badge>
                    </div>
                    <div className="mt-3">
                      <p className="text-sm font-semibold text-foreground">
                        Practice Quiz
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Add 3 distractors to unlock MC
                      </p>
                    </div>
                  </div>
                )}

                {completedImport.insertedMultipleChoice > 0 ? (
                  <Link
                    href={`/quiz?topic=${completedImport.topicId}&mode=exam`}
                    className="group flex flex-col justify-between rounded-[18px] border border-border bg-surface-subtle/60 p-4 transition-colors hover:border-brand/45 hover:bg-brand-soft/35 min-h-[112px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <GraduationCap
                        className="h-5 w-5 text-brand"
                        aria-hidden="true"
                      />
                      <Badge variant="brand" className="text-[11px]">
                        {completedImport.insertedMultipleChoice} MC
                      </Badge>
                    </div>
                    <div className="mt-3">
                      <p className="text-sm font-semibold text-foreground group-hover:text-brand-text">
                        Exam Mode
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Timed scoring &amp; full report
                      </p>
                    </div>
                  </Link>
                ) : (
                  <div className="flex flex-col justify-between rounded-[18px] border border-dashed border-border bg-surface-subtle/40 p-4 opacity-70 min-h-[112px]">
                    <div className="flex items-center justify-between gap-2">
                      <GraduationCap
                        className="h-5 w-5 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <Badge variant="outline" className="text-[11px]">
                        Needs distractors
                      </Badge>
                    </div>
                    <div className="mt-3">
                      <p className="text-sm font-semibold text-foreground">
                        Exam Mode
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Add 3 distractors to unlock Exam
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
