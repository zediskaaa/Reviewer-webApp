"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clipboard,
  ClipboardPaste,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FileUp,
  GraduationCap,
  History,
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
import { useLocalStudy } from "@/hooks/use-local-study";
import { useBeforeUnloadWarning } from "@/hooks/use-unsaved-changes";
import { setImportPromptPreferences } from "@/lib/storage/local-store";
import {
  invalidateCachedReviewer,
  invalidateCachedTopicQuestions,
  invalidateCatalogCache,
} from "@/lib/cache/indexed-db";
import { playSound } from "@/lib/audio/sound-engine";
import { notifyError, notifyInfo, notifySuccess } from "@/lib/ui/toast";
import {
  detectImportFormat,
  parseUniversalImportAsync,
} from "@/lib/import/parser";
import {
  inspectUploadedFileBytes,
  validateImportFileMeta,
  type ImportFormat,
  type UniversalReviewerDraft,
} from "@/lib/import/schema";
import { validateUniversalDraft } from "@/lib/import/validator";
import {
  SAMPLE_UNIVERSAL_REVIEWER_CSV,
  SAMPLE_UNIVERSAL_REVIEWER_JSON,
  SAMPLE_UNIVERSAL_REVIEWER_TXT,
  sanitizeOutputFormats,
  type AiPromptConfig,
} from "@/lib/import/prompt-generator";
import { readClipboardTextWithFallback } from "@/lib/import/clipboard";
import {
  clearSmartImportDraft,
  loadSmartImportDraft,
  saveSmartImportDraft,
  type PersistedSmartImportDraft,
} from "@/lib/import/draft-persistence";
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
  PRIMARY_ACTION_BUTTON_CLASS,
} from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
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

const DESKTOP_FILE_ACCEPT =
  ".json,.csv,.txt,application/json,text/csv,text/comma-separated-values,text/plain";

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

function detectTouchOrMobileFilePicker(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  const ua = navigator.userAgent || "";
  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  // iPadOS Safari in desktop mode identifies as Macintosh with touch points > 1
  const isIpadDesktopMode =
    /Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
  const isCoarsePointer =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;
  return isMobileUa || isIpadDesktopMode || isCoarsePointer;
}

const emptySubscribe = () => () => {};
function useIsTouchPickerDevice(): boolean {
  return React.useSyncExternalStore(
    emptySubscribe,
    detectTouchOrMobileFilePicker,
    () => false
  );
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
  const fileInputId = React.useId();

  const isTouchPicker = useIsTouchPickerDevice();

  const {
    userId,
    catalog,
    refreshCatalog,
    subjectById,
    topicById,
    reviewerById,
  } = useCatalog();
  const localStudy = useLocalStudy();

  const [sourceTab, setSourceTab] = React.useState<SourceTab>(() => {
    if (initialTabParam === "prompt") return "prompt";
    if (initialTabParam === "paste") return "paste";
    return "upload";
  });
  const [stage, setStage] = React.useState<WorkflowStage>("source");

  // Source step state
  const [pasteText, setPasteText] = React.useState("");
  const [clipboardPasteHint, setClipboardPasteHint] = React.useState(false);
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
  const [sessionPromptConfig, setSessionPromptConfig] =
    React.useState<AiPromptConfig | null>(null);
  const pasteTextareaRef = React.useRef<HTMLTextAreaElement>(null);

  // Preview & destination state
  const [draft, setDraft] = React.useState<UniversalReviewerDraft | null>(null);
  const [clientImportId, setClientImportId] = React.useState<string>(() =>
    createClientUuid()
  );
  const [destination, setDestination] = React.useState<ImportDestinationState>(
    () => ({
      mode: initialAppendReviewerParam ? "append" : "create",
      subjectMode: "existing",
      subjectId: initialSubjectParam,
      newSubjectName: "",
      topicMode: initialTopicParam ? "existing" : "new",
      topicId: initialTopicParam,
      newTopicName: "",
      targetReviewerId: initialAppendReviewerParam,
      appendSectionTitle: "",
    })
  );

  // Cross-tab / app-switch recovery banner state
  const [restoredDraftBanner, setRestoredDraftBanner] = React.useState(false);
  const restoredCheckedUserRef = React.useRef<string | null>(null);

  const [existingKeysByTopic, setExistingKeysByTopic] = React.useState<
    Record<string, string[]>
  >({});
  const [submitting, setSubmitting] = React.useState(false);
  const [completedImport, setCompletedImport] =
    React.useState<UniversalImportResultData | null>(null);

  const hasUnsavedWork =
    stage === "preview" || (stage === "source" && pasteText.trim().length > 0);
  useBeforeUnloadWarning(hasUnsavedWork && !submitting);

  // Restore saved import draft after returning from another app or mobile tab suspension
  React.useEffect(() => {
    if (!userId || restoredCheckedUserRef.current === userId) return;
    restoredCheckedUserRef.current = userId;

    // Respect explicit deep-link append intent without clobbering it
    if (initialAppendReviewerParam) return;

    const saved = loadSmartImportDraft(userId);
    if (!saved) return;

    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      if (saved.pasteText) setPasteText(saved.pasteText);
      if (saved.draft) setDraft(saved.draft);
      setDetectedFormat(saved.detectedFormat);
      setParseWarnings(saved.parseWarnings ?? []);
      if (saved.destination) setDestination(saved.destination);
      if (saved.promptConfig) {
        setSessionPromptConfig({
          ...saved.promptConfig,
          outputFormats: sanitizeOutputFormats(saved.promptConfig.outputFormats),
        });
      }
      if (!initialTabParam) setSourceTab(saved.sourceTab);
      if (saved.stage === "preview" && saved.draft) {
        setStage("preview");
      }
      setRestoredDraftBanner(true);
    });

    return () => {
      cancelled = true;
    };
  }, [userId, initialAppendReviewerParam, initialTabParam]);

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

  const subjectHintForPrompt =
    (effectiveDestination.subjectMode === "existing"
      ? subjectById.get(effectiveDestination.subjectId)?.name
      : effectiveDestination.newSubjectName) ?? "";

  const effectivePromptConfig = React.useMemo<AiPromptConfig>(() => {
    if (sessionPromptConfig) return sessionPromptConfig;
    const prefs = localStudy.importPromptPreferences;
    return {
      questionCount: prefs.questionCount,
      difficulty: prefs.difficulty,
      language: prefs.language,
      coverage: prefs.coverage,
      questionStyle: prefs.questionStyle,
      includeExplanations: prefs.includeExplanations,
      includeDistractors: prefs.includeDistractors,
      outputFormats: sanitizeOutputFormats(prefs.outputFormats),
      subjectHint: subjectHintForPrompt,
    };
  }, [sessionPromptConfig, localStudy.importPromptPreferences, subjectHintForPrompt]);

  const handlePromptConfigChange = React.useCallback(
    (next: AiPromptConfig) => {
      const normalizedNext: AiPromptConfig = {
        ...next,
        outputFormats: sanitizeOutputFormats(next.outputFormats),
      };
      setSessionPromptConfig(normalizedNext);
      if (userId) {
        setImportPromptPreferences(userId, {
          questionCount: normalizedNext.questionCount,
          difficulty: normalizedNext.difficulty,
          language: normalizedNext.language,
          coverage: normalizedNext.coverage,
          questionStyle: normalizedNext.questionStyle,
          includeExplanations: normalizedNext.includeExplanations,
          includeDistractors: normalizedNext.includeDistractors,
          outputFormats: normalizedNext.outputFormats,
        });
      }
    },
    [userId]
  );

  // Keep latest draft snapshot ref for immediate visibilitychange/pagehide persistence
  const latestSnapshotRef = React.useRef<PersistedSmartImportDraft | null>(null);
  React.useEffect(() => {
    if (stage === "complete") {
      latestSnapshotRef.current = null;
      return;
    }
    latestSnapshotRef.current = {
      version: 1,
      savedAt: Date.now(),
      sourceTab,
      stage,
      pasteText,
      detectedFormat,
      parseWarnings,
      draft,
      destination: effectiveDestination,
      promptConfig: effectivePromptConfig,
    };
  }, [
    stage,
    sourceTab,
    pasteText,
    detectedFormat,
    parseWarnings,
    draft,
    effectiveDestination,
    effectivePromptConfig,
  ]);

  // Debounced auto-save + immediate flush when switching apps / mobile tabs
  React.useEffect(() => {
    if (!userId || stage === "complete") return;
    const timer = window.setTimeout(() => {
      if (latestSnapshotRef.current) {
        saveSmartImportDraft(userId, latestSnapshotRef.current);
      }
    }, 450);

    return () => window.clearTimeout(timer);
  }, [
    userId,
    stage,
    sourceTab,
    pasteText,
    detectedFormat,
    parseWarnings,
    draft,
    effectiveDestination,
    effectivePromptConfig,
  ]);

  React.useEffect(() => {
    if (!userId || typeof document === "undefined" || typeof window === "undefined") {
      return;
    }
    const flushNow = () => {
      if (latestSnapshotRef.current) {
        saveSmartImportDraft(userId, {
          ...latestSnapshotRef.current,
          savedAt: Date.now(),
        });
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") flushNow();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", flushNow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", flushNow);
    };
  }, [userId]);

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
    async (
      rawContent: string,
      fileName?: string,
      preferredFormat?: ImportFormat
    ) => {
      setParsing(true);
      setParseError(null);
      setParseSuggestion(null);

      try {
        const result = await parseUniversalImportAsync(rawContent, {
          fileName,
          preferredFormat,
        });

        setDetectedFormat(result.detectedFormat);

        if (!result.ok || !result.draft) {
          setParseError(
            result.parseError ?? "Unable to parse the provided content."
          );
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
                    result.draft!.questions.length === 1
                      ? "question"
                      : "questions"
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
          : fileValidation.extension === ".txt"
            ? "text"
            : "unknown";

    setUploadedFile({
      name: file.name,
      sizeBytes: file.size,
      detectedFormat: initialFormat,
      status: "parsing",
      statusMessage: "Validating and parsing file...",
    });

    try {
      // Sniff first 4KB bytes BEFORE full UTF-8 decode to catch mislabeled binary files
      const headBuffer = await file.slice(0, 4096).arrayBuffer();
      const sniff = inspectUploadedFileBytes(new Uint8Array(headBuffer), file.name);
      if (!sniff.ok) {
        setUploadedFile({
          name: file.name,
          sizeBytes: file.size,
          detectedFormat: "unknown",
          status: "error",
          statusMessage: sniff.error,
        });
        setParseError(sniff.error);
        setParseSuggestion(sniff.suggestion);
        playSound("error");
        return;
      }

      const text = await file.text();
      setPasteText(text);
      setRestoredDraftBanner(false);
      await runParse(
        text,
        fileValidation.extension === "auto" ? undefined : file.name
      );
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
      setParseSuggestion(
        "Verify the file is downloaded locally (e.g., from iCloud Drive or Downloads) and try selecting it again."
      );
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

  const handlePasteFromClipboard = async () => {
    setClipboardPasteHint(false);
    const res = await readClipboardTextWithFallback();
    if (res.ok && res.text.trim().length > 0) {
      setPasteText(res.text);
      setParseError(null);
      setParseSuggestion(null);
      setRestoredDraftBanner(false);
      playSound("success");
      notifySuccess("Pasted from clipboard", {
        description: "Review detected format and tap Parse & Preview.",
      });
      return;
    }

    if (res.ok && res.text.trim().length === 0) {
      notifyInfo("Your clipboard is empty", {
        description: "Copy the AI-generated JSON or text first, then paste here.",
      });
      return;
    }

    // Browser restricts navigator.clipboard.readText (e.g., iOS Safari) -> guide manual paste
    setClipboardPasteHint(true);
    pasteTextareaRef.current?.focus({ preventScroll: false });
  };

  const handleLoadSample = (content: string, format: "json" | "csv" | "text") => {
    setPasteText(content);
    setSourceTab("paste");
    setRestoredDraftBanner(false);
    void runParse(content, undefined, format);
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

      // Clear persisted draft & sync IndexedDB caches immediately across all study modes
      clearSmartImportDraft(userId);
      setRestoredDraftBanner(false);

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
    clearSmartImportDraft(userId);
    setRestoredDraftBanner(false);
    setStage("source");
    setDraft(null);
    setPasteText("");
    setClipboardPasteHint(false);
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

  const pastedByteSize = React.useMemo(
    () => (pasteText.length > 0 ? new Blob([pasteText]).size : 0),
    [pasteText]
  );

  return (
    <div
      data-folion-import-studio="true"
      className={cn(PAGE_STACK_CLASS, "min-w-0 max-w-full")}
    >
      <PageHeader
        title="Smart Import"
        actions={
          stage === "source" && sourceTab !== "prompt" ? (
            <Button
              type="button"
              variant="soft"
              onClick={() => setSourceTab("prompt")}
              className={cn(PRIMARY_ACTION_BUTTON_CLASS, "rounded-full px-4")}
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Copy AI Prompt
            </Button>
          ) : stage === "complete" ? (
            <Button
              type="button"
              variant="outline"
              onClick={handleResetAll}
              className={cn(PRIMARY_ACTION_BUTTON_CLASS, "rounded-full px-4")}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Import another
            </Button>
          ) : undefined
        }
      />

      {/* Restored App-Switch Draft Notice */}
      {restoredDraftBanner && stage !== "complete" ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-brand/25 bg-brand-soft/50 px-3.5 py-2.5 text-xs text-brand-text"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Your unsaved import draft was preserved across app/tab switches.</span>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleResetAll}
            className="h-8 rounded-full px-2.5 text-xs text-brand-text hover:bg-brand-soft"
          >
            Discard draft
          </Button>
        </div>
      ) : null}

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
                  "flex items-center gap-2 rounded-[14px] border px-3 py-2.5 text-xs transition-colors min-w-0",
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
        <div className="space-y-5 min-w-0">
          <Tabs
            value={sourceTab}
            onValueChange={(v) => {
              setSourceTab(v as SourceTab);
              setParseError(null);
              setParseSuggestion(null);
              setClipboardPasteHint(false);
            }}
          >
            <TabsList className="grid w-full grid-cols-3 gap-1 p-1 sm:inline-flex sm:w-auto">
              <TabsTrigger
                value="upload"
                className="min-h-[42px] sm:min-h-[36px] min-w-0 px-2 sm:px-4 gap-1.5 text-xs sm:text-sm justify-center"
              >
                <FileUp className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" aria-hidden="true" />
                <span className="truncate sm:hidden">Upload</span>
                <span className="hidden sm:inline">Upload File</span>
              </TabsTrigger>
              <TabsTrigger
                value="paste"
                className="min-h-[42px] sm:min-h-[36px] min-w-0 px-2 sm:px-4 gap-1.5 text-xs sm:text-sm justify-center"
              >
                <ClipboardPaste className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" aria-hidden="true" />
                <span className="truncate sm:hidden">Paste</span>
                <span className="hidden sm:inline">Paste Text</span>
              </TabsTrigger>
              <TabsTrigger
                value="prompt"
                className="min-h-[42px] sm:min-h-[36px] min-w-0 px-2 sm:px-4 gap-1.5 text-xs sm:text-sm justify-center"
              >
                <Sparkles className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">AI Prompt</span>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {sourceTab === "upload" ? (
            <Card>
              <CardContent className="p-4 sm:p-6 space-y-5">
                <div
                  role="region"
                  aria-label="Reviewer file upload"
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={cn(
                    "flex flex-col items-center justify-center rounded-[20px] border-2 border-dashed px-4 py-8 sm:px-6 sm:py-10 text-center transition-colors",
                    isDragging
                      ? "border-brand bg-brand-soft/50"
                      : "border-border-strong bg-surface-subtle/50 hover:border-brand/50"
                  )}
                >
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                    <UploadIcon className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <p className="text-base font-semibold text-foreground">
                    {isTouchPicker
                      ? "Choose a reviewer file from your device"
                      : "Upload or drop your reviewer file"}
                  </p>
                  <p className="mt-1.5 max-w-md text-xs sm:text-sm text-muted-foreground leading-relaxed">
                    Browse <strong>Downloads</strong>, <strong>Files</strong>,{" "}
                    <strong>iCloud Drive</strong>, or cloud storage for{" "}
                    <strong>.json</strong>, <strong>.csv</strong>, or{" "}
                    <strong>.txt</strong> files (up to 2 MB / 500 questions).
                  </p>

                  {/* Native <label htmlFor> guarantees reliable iOS Safari / Android WebView file chooser activation */}
                  <div className="mt-5 grid w-full grid-cols-2 gap-2 sm:inline-flex sm:w-auto sm:items-center sm:justify-center">
                    <label
                      htmlFor={fileInputId}
                      className={cn(
                        buttonVariants({ variant: "brand" }),
                        "min-h-[44px] w-full sm:w-auto rounded-full px-4 sm:px-6 cursor-pointer justify-center"
                      )}
                    >
                      <FileUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">Browse Files</span>
                    </label>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        handleLoadSample(SAMPLE_UNIVERSAL_REVIEWER_JSON, "json")
                      }
                      className="min-h-[44px] w-full sm:w-auto rounded-full px-4 justify-center"
                    >
                      <span className="truncate">Try sample</span>
                    </Button>
                  </div>

                  {/* Omit restrictive MIME filter on iOS/iPadOS/Android so Downloads & iCloud Drive never gray out .json/.csv */}
                  <input
                    id={fileInputId}
                    type="file"
                    accept={isTouchPicker ? undefined : DESKTOP_FILE_ACCEPT}
                    onChange={handleFileInputChange}
                    className="sr-only"
                    aria-label="Choose JSON, CSV, or TXT reviewer file"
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
                      <p className="text-xs text-muted-foreground mt-0.5 break-words">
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
                    <p className="font-semibold break-words">{parseError}</p>
                    {parseSuggestion ? (
                      <p className="text-xs opacity-90 leading-relaxed">
                        {parseSuggestion}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {/* Unobtrusive AI Prompt Callout */}
                <div className="flex flex-col gap-3 rounded-[16px] border border-border bg-surface-subtle/60 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      Have a PDF, PowerPoint, or lecture notes instead?
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                      Copy Folionz&apos;s AI prompt, attach your files in ChatGPT, Gemini, or Claude, and import the JSON here — zero API costs.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSourceTab("prompt")}
                    className="min-h-[44px] sm:min-h-[40px] w-full sm:w-auto rounded-full shrink-0"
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
              <CardContent className="p-4 sm:p-6 space-y-4">
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5 min-w-0">
                    <Label
                      htmlFor="universal-paste-input"
                      className="text-sm font-semibold"
                    >
                      Paste AI-generated reviewer content
                    </Label>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Accepts raw JSON, Markdown <code className="font-mono">```json</code> blocks, CSV, or numbered Q&amp;A text.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {livePasteFormat !== "unknown" ? (
                      <Badge variant="brand">
                        Detected: {FORMAT_DISPLAY[livePasteFormat]}
                      </Badge>
                    ) : null}
                    {pastedByteSize > 0 ? (
                      <Badge variant="outline" className="tabular-nums">
                        {formatByteSize(pastedByteSize)}
                      </Badge>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handlePasteFromClipboard()}
                      className="min-h-[40px] sm:min-h-[34px] rounded-full px-3 text-xs"
                    >
                      <Clipboard className="h-3.5 w-3.5" aria-hidden="true" />
                      Paste from clipboard
                    </Button>
                  </div>
                </div>

                {clipboardPasteHint ? (
                  <div
                    role="status"
                    className="rounded-[12px] border border-brand/25 bg-brand-soft/50 px-3.5 py-2.5 text-xs text-brand-text"
                  >
                    Your browser requires manual pasting for privacy. Tap and hold inside the box below, then tap <strong>Paste</strong>.
                  </div>
                ) : null}

                <Textarea
                  ref={pasteTextareaRef}
                  id="universal-paste-input"
                  rows={11}
                  value={pasteText}
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  onChange={(e) => {
                    setPasteText(e.target.value);
                    setParseError(null);
                    setParseSuggestion(null);
                    setClipboardPasteHint(false);
                  }}
                  placeholder={`Paste ChatGPT / Gemini / Claude JSON output here...\n\nOr paste structured text:\n1. Which organelle produces most cellular ATP?\nA) Golgi apparatus\nB) Mitochondrion\nC) Lysosome\nD) Peroxisome\nAnswer: B`}
                  className="font-mono text-base sm:text-[13px] leading-relaxed"
                />

                {parseError ? (
                  <div
                    role="alert"
                    className="rounded-[14px] border border-destructive/30 bg-destructive-soft p-4 text-sm text-destructive-text space-y-1.5"
                  >
                    <p className="font-semibold break-words">{parseError}</p>
                    {parseSuggestion ? (
                      <p className="text-xs opacity-90 leading-relaxed">
                        {parseSuggestion}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div
                    className={cn(
                      "grid w-full gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center",
                      pasteText.trim() ? "grid-cols-4" : "grid-cols-3"
                    )}
                  >
                    <span className="hidden sm:inline text-xs text-muted-foreground mr-1">
                      Sample:
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPasteText(SAMPLE_UNIVERSAL_REVIEWER_JSON)}
                      className="min-h-[40px] sm:min-h-[32px] w-full sm:w-auto rounded-full px-2.5 text-xs justify-center"
                    >
                      <FileCode2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>JSON</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPasteText(SAMPLE_UNIVERSAL_REVIEWER_CSV)}
                      className="min-h-[40px] sm:min-h-[32px] w-full sm:w-auto rounded-full px-2.5 text-xs justify-center"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>CSV</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPasteText(SAMPLE_UNIVERSAL_REVIEWER_TXT)}
                      className="min-h-[40px] sm:min-h-[32px] w-full sm:w-auto rounded-full px-2.5 text-xs justify-center"
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Text</span>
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
                          setClipboardPasteHint(false);
                          clearSmartImportDraft(userId);
                          setRestoredDraftBanner(false);
                        }}
                        className="min-h-[40px] sm:min-h-[32px] w-full sm:w-auto rounded-full px-2.5 text-xs text-muted-foreground justify-center"
                      >
                        <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Clear</span>
                      </Button>
                    ) : null}
                  </div>

                  <Button
                    type="button"
                    variant="brand"
                    disabled={!pasteText.trim() || parsing}
                    onClick={() => void runParse(pasteText)}
                    className="min-h-[48px] sm:min-h-[44px] w-full sm:w-auto rounded-full px-6"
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
              config={effectivePromptConfig}
              onConfigChange={handlePromptConfigChange}
              onLoadSample={handleLoadSample}
              onGoToPaste={() => setSourceTab("paste")}
              onGoToUpload={() => setSourceTab("upload")}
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
            <CardContent className="p-5 sm:p-7 space-y-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-success-soft text-success-text">
                    <SuccessIcon className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <Badge variant="success">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      {completedImport.mode === "append"
                        ? "Appended & synced"
                        : "Saved & synced"}
                    </Badge>
                    <h2 className="text-xl font-semibold text-foreground tracking-tight break-words">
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
                  className="min-h-[44px] sm:min-h-[40px] w-full sm:w-auto rounded-full shrink-0"
                >
                  <Link href={`/reviewers/${completedImport.reviewerId}`}>
                    <ReviewersIcon className="h-4 w-4" aria-hidden="true" />
                    Open reviewer notes
                  </Link>
                </Button>
              </div>

              {/* Direct Study Mode Launch Cards — 2x2 on mobile/tablet, 4x1 on desktop */}
              <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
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
