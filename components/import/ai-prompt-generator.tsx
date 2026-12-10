"use client";

import * as React from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileCode2,
  FileText,
  FileUp,
  Sparkles,
} from "lucide-react";
import {
  DEFAULT_AI_PROMPT_CONFIG,
  DEFAULT_OUTPUT_FORMATS,
  MAX_PROMPT_QUESTION_COUNT,
  MIN_PROMPT_QUESTION_COUNT,
  SAMPLE_UNIVERSAL_REVIEWER_JSON,
  SAMPLE_UNIVERSAL_REVIEWER_TXT,
  SELECT_ALL_OUTPUT_FORMATS,
  areAllOutputFormatsSelected,
  formatOutputSelectionSummary,
  generateExternalAiPrompt,
  getSelectedOutputFormats,
  hasAnySelectedOutputFormat,
  sanitizeOutputFormats,
  validateCustomQuestionCountInput,
  type AiPromptConfig,
  type OutputDeliveryMode,
  type PromptCoverage,
  type PromptDifficulty,
  type PromptOutputFormatsConfig,
  type PromptQuestionStyle,
} from "@/lib/import/prompt-generator";
import {
  copyTextWithFallback,
  exportTextFileWithFallback,
} from "@/lib/import/clipboard";
import { playSound } from "@/lib/audio/sound-engine";
import { notifyInfo, notifySuccess } from "@/lib/ui/toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

const QUICK_QUESTION_COUNTS = [25, 50, 100, 150, 200] as const;

const LANGUAGE_PRESETS = [
  "English",
  "Tagalog / Filipino",
  "Taglish (English + Filipino)",
] as const;

function normalizePromptConfig(
  raw: AiPromptConfig | undefined,
  defaultSubjectHint: string
): AiPromptConfig & { outputFormats: PromptOutputFormatsConfig } {
  const initialLang = raw?.language;
  const safeLang =
    initialLang && (LANGUAGE_PRESETS as readonly string[]).includes(initialLang)
      ? initialLang
      : DEFAULT_AI_PROMPT_CONFIG.language;
  return {
    ...DEFAULT_AI_PROMPT_CONFIG,
    ...raw,
    language: safeLang,
    subjectHint: raw?.subjectHint ?? defaultSubjectHint,
    outputFormats: sanitizeOutputFormats(raw?.outputFormats),
  };
}

function getExpectedOutputCaption(formats: PromptOutputFormatsConfig): string {
  const { json, plainText } = formats;
  if (json.enabled && plainText.enabled) {
    return json.delivery === "file"
      ? "Expected output: Downloadable .json file + Plain Text (unified question bank)"
      : "Expected output: Copyable JSON + Plain Text (unified question bank)";
  }
  if (json.enabled) {
    return json.delivery === "file"
      ? "Expected output: Downloadable .json file (no raw JSON clutter in chat)"
      : "Expected output: Single copyable JSON code block";
  }
  if (plainText.enabled) {
    return "Expected output: Copyable structured Plain Text reviewer";
  }
  return "Select JSON or Plain Text above to build your prompt.";
}

interface JsonDeliveryToggleProps {
  value: OutputDeliveryMode;
  enabled: boolean;
  onChange: (mode: OutputDeliveryMode) => void;
}

function JsonDeliveryToggle({
  value,
  enabled,
  onChange,
}: JsonDeliveryToggleProps) {
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!enabled) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      if (value !== "file") onChange("file");
    } else if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      if (value !== "text") onChange("text");
    }
  };

  return (
    <div className="space-y-1.5">
      <div
        role="radiogroup"
        aria-label="JSON delivery preference"
        onKeyDown={handleKeyDown}
        className="grid grid-cols-2 gap-1 rounded-[10px] border border-border/80 bg-card/85 p-1"
      >
        <button
          type="button"
          role="radio"
          aria-checked={value === "file"}
          aria-label="Downloadable JSON file (.json)"
          tabIndex={enabled ? 0 : -1}
          disabled={!enabled}
          onClick={() => onChange("file")}
          className={cn(
            "flex min-h-[38px] sm:min-h-[36px] items-center justify-center gap-1.5 rounded-[7px] px-2.5 text-xs transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === "file"
              ? "bg-brand-soft text-brand-text font-semibold shadow-2xs"
              : "text-muted-foreground hover:text-foreground font-medium"
          )}
        >
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">Download file</span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={value === "text"}
          aria-label="Copyable JSON text"
          tabIndex={enabled ? 0 : -1}
          disabled={!enabled}
          onClick={() => onChange("text")}
          className={cn(
            "flex min-h-[38px] sm:min-h-[36px] items-center justify-center gap-1.5 rounded-[7px] px-2.5 text-xs transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === "text"
              ? "bg-brand-soft text-brand-text font-semibold shadow-2xs"
              : "text-muted-foreground hover:text-foreground font-medium"
          )}
        >
          <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">Copyable text</span>
        </button>
      </div>
      <p className="text-[11px] leading-snug text-muted-foreground px-0.5">
        {value === "file"
          ? "Creates a downloadable .json file ready to upload"
          : "Returns a single copyable JSON code block to paste"}
      </p>
    </div>
  );
}

interface AiPromptGeneratorProps {
  defaultSubjectHint?: string;
  config?: AiPromptConfig;
  initialConfig?: AiPromptConfig;
  onConfigChange?: (config: AiPromptConfig) => void;
  onLoadSample?: (content: string, format: "json" | "text") => void;
  onGoToPaste?: () => void;
  onGoToUpload?: () => void;
}

export function AiPromptGenerator({
  defaultSubjectHint = "",
  config: controlledConfig,
  initialConfig,
  onConfigChange,
  onLoadSample,
  onGoToPaste,
  onGoToUpload,
}: AiPromptGeneratorProps) {
  const [uncontrolledConfig, setUncontrolledConfig] = React.useState<
    AiPromptConfig & { outputFormats: PromptOutputFormatsConfig }
  >(() => normalizePromptConfig(initialConfig, defaultSubjectHint));

  const config = React.useMemo(
    () =>
      controlledConfig
        ? normalizePromptConfig(controlledConfig, defaultSubjectHint)
        : uncontrolledConfig,
    [controlledConfig, defaultSubjectHint, uncontrolledConfig]
  );

  const [copied, setCopied] = React.useState(false);
  const [manualCopyHint, setManualCopyHint] = React.useState(false);
  const [customCountDraft, setCustomCountDraft] = React.useState<string | null>(
    null
  );
  const [customCountWarning, setCustomCountWarning] = React.useState<
    string | null
  >(null);
  const copyTimerRef = React.useRef<number | null>(null);
  const promptPreRef = React.useRef<HTMLPreElement>(null);

  const isPresetCount = (QUICK_QUESTION_COUNTS as readonly number[]).includes(
    config.questionCount
  );
  const displayedCustomCount =
    customCountDraft !== null
      ? customCountDraft
      : isPresetCount
        ? ""
        : String(config.questionCount);

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const updateConfig = React.useCallback(
    (
      updater: (
        prev: AiPromptConfig & { outputFormats: PromptOutputFormatsConfig }
      ) => AiPromptConfig & { outputFormats: PromptOutputFormatsConfig }
    ) => {
      const next = updater(config);
      if (!controlledConfig) {
        setUncontrolledConfig(next);
      }
      onConfigChange?.(next);
    },
    [config, controlledConfig, onConfigChange]
  );

  const outputFormats = config.outputFormats;
  const selectedFormats = React.useMemo(
    () => getSelectedOutputFormats(outputFormats),
    [outputFormats]
  );
  const hasAnyFormat = hasAnySelectedOutputFormat(outputFormats);
  const allFormatsSelected = areAllOutputFormatsSelected(outputFormats);
  const isOptimizedSelectAll =
    allFormatsSelected && outputFormats.json.delivery === "file";
  const isJsonFileOnly =
    outputFormats.json.enabled &&
    outputFormats.json.delivery === "file" &&
    !outputFormats.plainText.enabled;

  const selectionSummary = React.useMemo(
    () => formatOutputSelectionSummary(outputFormats),
    [outputFormats]
  );
  const expectedOutputCaption = React.useMemo(
    () => getExpectedOutputCaption(outputFormats),
    [outputFormats]
  );

  const promptText = React.useMemo(
    () => generateExternalAiPrompt(config),
    [config]
  );

  const activeSample = React.useMemo<{
    format: "json" | "text";
    content: string;
  }>(() => {
    if (!outputFormats.json.enabled && outputFormats.plainText.enabled) {
      return {
        format: "text",
        content: SAMPLE_UNIVERSAL_REVIEWER_TXT,
      };
    }
    return {
      format: "json",
      content: SAMPLE_UNIVERSAL_REVIEWER_JSON,
    };
  }, [outputFormats]);

  const toggleFormat = (format: "json" | "plainText") => {
    playSound("navTap");
    updateConfig((prev) => ({
      ...prev,
      outputFormats: {
        ...prev.outputFormats,
        [format]: {
          ...prev.outputFormats[format],
          enabled: !prev.outputFormats[format].enabled,
        },
      },
    }));
  };

  const setJsonDelivery = (delivery: OutputDeliveryMode) => {
    if (outputFormats.json.delivery === delivery) return;
    playSound("navTap");
    updateConfig((prev) => ({
      ...prev,
      outputFormats: {
        ...prev.outputFormats,
        json: {
          enabled: true,
          delivery,
        },
      },
    }));
  };

  const handleSelectAllFormats = () => {
    playSound("navTap");
    updateConfig((prev) => ({
      ...prev,
      outputFormats: {
        json: { ...SELECT_ALL_OUTPUT_FORMATS.json },
        plainText: { ...SELECT_ALL_OUTPUT_FORMATS.plainText },
      },
    }));
  };

  const handleDeselectAllFormats = () => {
    playSound("navTap");
    updateConfig((prev) => ({
      ...prev,
      outputFormats: {
        json: { ...prev.outputFormats.json, enabled: false },
        plainText: { enabled: false },
      },
    }));
  };

  const handleUseRecommendedFormat = () => {
    playSound("navTap");
    updateConfig((prev) => ({
      ...prev,
      outputFormats: {
        json: { ...DEFAULT_OUTPUT_FORMATS.json },
        plainText: { ...DEFAULT_OUTPUT_FORMATS.plainText },
      },
    }));
  };

  const selectPromptText = () => {
    const el = promptPreRef.current;
    if (!el || typeof window === "undefined") return;
    try {
      const range = document.createRange();
      range.selectNodeContents(el);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      el.focus({ preventScroll: false });
    } catch {
      // Ignore selection restrictions
    }
  };

  const handleCopyPrompt = async () => {
    if (!hasAnyFormat || !promptText) return;
    setManualCopyHint(false);
    const result = await copyTextWithFallback(promptText);
    if (result.ok) {
      setCopied(true);
      playSound("success");
      notifySuccess("AI prompt copied", {
        description:
          "Switch to ChatGPT, Gemini, or Claude and paste it alongside your slides, PDF, or notes.",
      });
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2600);
      return;
    }

    selectPromptText();
    setManualCopyHint(true);
    notifyInfo("Prompt selected for manual copy", {
      description: "Tap Copy from your device's selection menu.",
    });
  };

  const handleDownloadSampleJson = async () => {
    const res = await exportTextFileWithFallback(
      "folionz-sample-reviewer.json",
      SAMPLE_UNIVERSAL_REVIEWER_JSON,
      "application/json;charset=utf-8"
    );
    if (res.ok) {
      notifySuccess(
        res.method === "copy-fallback"
          ? "Sample JSON copied to clipboard"
          : res.method === "share"
            ? "Sample JSON ready to save or share"
            : "Sample JSON downloaded"
      );
    }
  };

  const handleCopySampleJson = async () => {
    const res = await copyTextWithFallback(SAMPLE_UNIVERSAL_REVIEWER_JSON);
    if (res.ok) {
      playSound("success");
      notifySuccess("Sample JSON copied", {
        description: "Paste it into Paste Text or save it as a .json file.",
      });
    } else {
      notifyInfo("Tap 'Try Sample' to load it directly into the importer.");
    }
  };

  const handleCopySampleText = async () => {
    const res = await copyTextWithFallback(SAMPLE_UNIVERSAL_REVIEWER_TXT);
    if (res.ok) {
      playSound("success");
      notifySuccess("Sample Plain Text copied", {
        description: "Paste it into Paste Text to test structured text import.",
      });
    } else {
      notifyInfo("Tap 'Try Sample' to load a sample directly into the importer.");
    }
  };

  const showUploadSecondaryCta = isJsonFileOnly && Boolean(onGoToUpload);
  const showPasteSecondaryCta = !showUploadSecondaryCta && Boolean(onGoToPaste);
  const hasSecondaryCta = showUploadSecondaryCta || showPasteSecondaryCta;

  return (
    <div className="flex flex-col gap-5 min-w-0 max-w-full">
      {/* Guided 3-step external AI workflow (hidden on mobile to keep prompt controls immediately visible) */}
      <Card className="hidden md:block">
        <CardContent className="p-4 sm:p-5">
          <ol className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs sm:text-[13px]">
            <li className="rounded-[14px] border border-border bg-surface-subtle/70 p-3.5">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand-text mb-1.5">
                1
              </span>
              <p className="font-medium text-foreground">Configure &amp; copy prompt</p>
              <p className="mt-0.5 text-muted-foreground leading-relaxed">
                Pick question count, difficulty, language, and JSON or Plain Text output.
              </p>
            </li>
            <li className="rounded-[14px] border border-border bg-surface-subtle/70 p-3.5">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand-text mb-1.5">
                2
              </span>
              <p className="font-medium text-foreground">Attach notes in ChatGPT, Gemini, or Claude</p>
              <p className="mt-0.5 text-muted-foreground leading-relaxed">
                Upload your PDF, slides, photos, or paste lecture notes with the prompt to generate your reviewer.
              </p>
            </li>
            <li className="rounded-[14px] border border-border bg-surface-subtle/70 p-3.5">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand-text mb-1.5">
                3
              </span>
              <p className="font-medium text-foreground">Upload or paste into Folionz</p>
              <p className="mt-0.5 text-muted-foreground leading-relaxed">
                Import once and immediately study in Flashcards, Memorize, Practice Quiz, and Exam.
              </p>
            </li>
          </ol>
        </CardContent>
      </Card>

      {/* Prompt Configuration Controls */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">
            Prompt configuration
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Question count — 5 preset pills + clearly distinct rectangular custom input */}
          <div className="space-y-2">
            <Label htmlFor="ai-prompt-count">Number of questions</Label>
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div className="grid grid-cols-5 gap-1.5 sm:flex-1 sm:gap-2">
                {QUICK_QUESTION_COUNTS.map((count) => {
                  const active = config.questionCount === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      onClick={() => {
                        setCustomCountDraft(null);
                        setCustomCountWarning(null);
                        updateConfig((prev) => ({
                          ...prev,
                          questionCount: count,
                        }));
                      }}
                      className={cn(
                        "min-h-[42px] sm:min-h-[38px] w-full rounded-full border px-1.5 sm:px-2 text-sm font-medium transition-colors cursor-pointer tabular-nums",
                        active
                          ? "border-brand bg-brand-soft text-brand-text font-semibold"
                          : "border-border bg-card text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
                      )}
                    >
                      {count}
                    </button>
                  );
                })}
              </div>
              <div
                className={cn(
                  "flex h-11 sm:h-[38px] w-full sm:w-[210px] shrink-0 items-center gap-2 rounded-[12px] border px-3 transition-colors focus-within:ring-2 focus-within:ring-ring/30",
                  customCountWarning
                    ? "border-destructive/75 bg-destructive-soft/20 focus-within:border-destructive"
                    : !isPresetCount
                      ? "border-brand bg-brand-soft/25 focus-within:border-brand"
                      : "border-border bg-surface-subtle/60 hover:border-border-strong focus-within:border-brand"
                )}
              >
                <span className="text-xs font-medium text-muted-foreground shrink-0 select-none">
                  Custom
                </span>
                <span
                  className="h-4 w-px bg-border shrink-0"
                  aria-hidden="true"
                />
                <input
                  id="ai-prompt-count"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  value={displayedCustomCount}
                  onKeyDown={(e) => {
                    if (
                      e.ctrlKey ||
                      e.metaKey ||
                      e.altKey ||
                      e.key.length > 1
                    ) {
                      return;
                    }
                    if (!/^\d$/.test(e.key)) {
                      e.preventDefault();
                    }
                  }}
                  onChange={(e) => {
                    const result = validateCustomQuestionCountInput(
                      e.target.value,
                      displayedCustomCount
                    );
                    setCustomCountDraft(result.displayValue);
                    setCustomCountWarning(result.warning);
                    if (result.committedCount !== null) {
                      updateConfig((prev) => ({
                        ...prev,
                        questionCount: result.committedCount!,
                      }));
                    }
                  }}
                  onBlur={() => {
                    setCustomCountDraft(null);
                    setCustomCountWarning(null);
                  }}
                  aria-label={`Custom number of questions (${MIN_PROMPT_QUESTION_COUNT} to ${MAX_PROMPT_QUESTION_COUNT})`}
                  aria-invalid={Boolean(customCountWarning)}
                  aria-describedby={
                    customCountWarning ? "ai-prompt-count-warning" : undefined
                  }
                  placeholder={`${MIN_PROMPT_QUESTION_COUNT}–${MAX_PROMPT_QUESTION_COUNT}`}
                  className="h-full w-full min-w-0 bg-transparent text-base sm:text-sm font-medium text-foreground placeholder:text-subtle-foreground tabular-nums focus:outline-none"
                />
                <span className="text-[11px] text-subtle-foreground shrink-0 select-none">
                  Qs
                </span>
              </div>
            </div>
            {customCountWarning ? (
              <p
                id="ai-prompt-count-warning"
                role="status"
                aria-live="polite"
                className="text-xs text-destructive-text"
              >
                {customCountWarning}
              </p>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Difficulty */}
            <div className="space-y-2">
              <Label htmlFor="ai-prompt-difficulty">Difficulty level</Label>
              <Select
                value={config.difficulty}
                onValueChange={(val) =>
                  updateConfig((prev) => ({
                    ...prev,
                    difficulty: val as PromptDifficulty,
                  }))
                }
              >
                <SelectTrigger id="ai-prompt-difficulty" className="h-11 sm:h-10 text-base sm:text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="mixed">Mixed (Easy, Medium &amp; Hard)</SelectItem>
                  <SelectItem value="easy">Easy (Foundational recall)</SelectItem>
                  <SelectItem value="medium">Medium (Concepts &amp; comparisons)</SelectItem>
                  <SelectItem value="hard">Hard (Application &amp; synthesis)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Reviewer language */}
            <div className="space-y-2">
              <Label htmlFor="ai-prompt-language">Reviewer language</Label>
              <Select
                value={
                  (LANGUAGE_PRESETS as readonly string[]).includes(config.language)
                    ? config.language
                    : LANGUAGE_PRESETS[0]
                }
                onValueChange={(val) =>
                  updateConfig((prev) => ({ ...prev, language: val }))
                }
              >
                <SelectTrigger id="ai-prompt-language" className="h-11 sm:h-10 text-base sm:text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LANGUAGE_PRESETS.map((lang) => (
                    <SelectItem key={lang} value={lang}>
                      {lang}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Source coverage */}
            <div className="space-y-2">
              <Label htmlFor="ai-prompt-coverage">Source coverage</Label>
              <Select
                value={config.coverage}
                onValueChange={(val) =>
                  updateConfig((prev) => ({
                    ...prev,
                    coverage: val as PromptCoverage,
                  }))
                }
              >
                <SelectTrigger id="ai-prompt-coverage" className="h-11 sm:h-10 text-base sm:text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="exam_high_yield">High-yield exam focus</SelectItem>
                  <SelectItem value="balanced">Balanced across all sections</SelectItem>
                  <SelectItem value="key_concepts">Key definitions &amp; formulas</SelectItem>
                  <SelectItem value="comprehensive">Comprehensive (all details)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Question style */}
            <div className="space-y-2">
              <Label htmlFor="ai-prompt-style">Question style</Label>
              <Select
                value={config.questionStyle}
                onValueChange={(val) =>
                  updateConfig((prev) => ({
                    ...prev,
                    questionStyle: val as PromptQuestionStyle,
                  }))
                }
              >
                <SelectTrigger id="ai-prompt-style" className="h-11 sm:h-10 text-base sm:text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="mixed">Mixed exam style</SelectItem>
                  <SelectItem value="conceptual">Conceptual &amp; application</SelectItem>
                  <SelectItem value="recall">Active recall &amp; definitions</SelectItem>
                  <SelectItem value="scenario">Scenario &amp; case-based</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Optional Subject/Topic focus */}
          <div className="space-y-2">
            <Label htmlFor="ai-prompt-subject">
              Subject or topic hint <span className="text-muted-foreground font-normal">(optional)</span>
            </Label>
            <Input
              id="ai-prompt-subject"
              value={config.subjectHint}
              onChange={(e) =>
                updateConfig((prev) => ({ ...prev, subjectHint: e.target.value }))
              }
              placeholder="e.g., Anatomy — Cardiovascular System, Operating Systems..."
              maxLength={120}
              className="h-11 sm:h-10 text-base sm:text-sm"
            />
          </div>

          {/* Content Toggles */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-3 rounded-[14px] border border-border bg-surface-subtle/60 px-3.5 py-3 min-h-[56px]">
              <div className="min-w-0">
                <Label
                  htmlFor="ai-toggle-distractors"
                  className="text-sm font-medium cursor-pointer"
                >
                  Include 3 multiple-choice distractors
                </Label>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Unlocks Practice Quiz &amp; Exam alongside Flashcards and Memorize.
                </p>
              </div>
              <Switch
                id="ai-toggle-distractors"
                checked={config.includeDistractors}
                onCheckedChange={(checked) =>
                  updateConfig((prev) => ({ ...prev, includeDistractors: checked }))
                }
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-[14px] border border-border bg-surface-subtle/60 px-3.5 py-3 min-h-[56px]">
              <div className="min-w-0">
                <Label
                  htmlFor="ai-toggle-explanations"
                  className="text-sm font-medium cursor-pointer"
                >
                  Include concise explanations
                </Label>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Clarifies why each answer is correct during review and quiz feedback.
                </p>
              </div>
              <Switch
                id="ai-toggle-explanations"
                checked={config.includeExplanations}
                onCheckedChange={(checked) =>
                  updateConfig((prev) => ({ ...prev, includeExplanations: checked }))
                }
              />
            </div>
          </div>

          {/* Output Format Configuration (JSON + Plain Text) */}
          <div
            className="space-y-3 border-t border-border/80 pt-5"
            aria-labelledby="ai-output-format-heading"
          >
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3
                    id="ai-output-format-heading"
                    className="text-sm font-semibold text-foreground"
                  >
                    Output format
                  </h3>
                  <Badge
                    variant={hasAnyFormat ? "brand" : "destructive"}
                    className="text-[11px] font-medium"
                  >
                    {selectedFormats.length} selected
                  </Badge>
                </div>
                <p
                  className={cn(
                    "text-xs mt-0.5 leading-snug",
                    hasAnyFormat ? "text-muted-foreground" : "text-destructive-text"
                  )}
                >
                  {hasAnyFormat
                    ? selectionSummary
                    : "Choose JSON, Plain Text, or both to generate your AI prompt."}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isOptimizedSelectAll}
                  onClick={handleSelectAllFormats}
                  className="min-h-[38px] sm:min-h-[32px] w-full sm:w-auto rounded-full px-3 text-xs justify-center"
                >
                  Select all
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!hasAnyFormat}
                  onClick={handleDeselectAllFormats}
                  className="min-h-[38px] sm:min-h-[32px] w-full sm:w-auto rounded-full px-3 text-xs text-muted-foreground hover:text-foreground justify-center"
                >
                  Deselect all
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 items-start">
              {/* JSON Format Card */}
              <div
                className={cn(
                  "rounded-[14px] border transition-[border-color,background-color,box-shadow] duration-200",
                  outputFormats.json.enabled
                    ? "border-brand/60 bg-brand-soft/30 shadow-2xs"
                    : "border-border bg-surface-subtle/45 hover:border-border-strong hover:bg-surface-subtle/75"
                )}
              >
                <button
                  type="button"
                  aria-pressed={outputFormats.json.enabled}
                  onClick={() => toggleFormat("json")}
                  className="flex w-full min-h-[60px] items-center gap-3 rounded-[13px] px-3.5 py-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span
                    className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border transition-colors",
                      outputFormats.json.enabled
                        ? "border-brand/30 bg-brand-soft text-brand-text"
                        : "border-border bg-card text-muted-foreground"
                    )}
                  >
                    <FileCode2 className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold text-foreground leading-tight">
                        JSON
                      </span>
                      <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand-text leading-none">
                        Recommended
                      </span>
                    </span>
                    <span className="block text-xs text-muted-foreground truncate mt-0.5">
                      Best for Folionz &amp; instant import
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-all duration-150",
                      outputFormats.json.enabled
                        ? "border-brand bg-brand text-white"
                        : "border-border-strong bg-card"
                    )}
                  >
                    {outputFormats.json.enabled ? (
                      <Check className="h-3 w-3" strokeWidth={2.75} />
                    ) : null}
                  </span>
                </button>

                <div
                  className="folio-collapse-grid"
                  data-open={outputFormats.json.enabled ? "true" : "false"}
                  aria-hidden={!outputFormats.json.enabled}
                >
                  <div className="folio-collapse-inner">
                    <div className="border-t border-border/60 px-3.5 py-3">
                      <JsonDeliveryToggle
                        value={outputFormats.json.delivery}
                        enabled={outputFormats.json.enabled}
                        onChange={setJsonDelivery}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Plain Text Format Card */}
              <div
                className={cn(
                  "rounded-[14px] border transition-[border-color,background-color,box-shadow] duration-200",
                  outputFormats.plainText.enabled
                    ? "border-brand/60 bg-brand-soft/30 shadow-2xs"
                    : "border-border bg-surface-subtle/45 hover:border-border-strong hover:bg-surface-subtle/75"
                )}
              >
                <button
                  type="button"
                  aria-pressed={outputFormats.plainText.enabled}
                  onClick={() => toggleFormat("plainText")}
                  className="flex w-full min-h-[60px] items-center gap-3 rounded-[13px] px-3.5 py-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span
                    className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border transition-colors",
                      outputFormats.plainText.enabled
                        ? "border-brand/30 bg-brand-soft text-brand-text"
                        : "border-border bg-card text-muted-foreground"
                    )}
                  >
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-foreground leading-tight">
                      Plain Text
                    </span>
                    <span className="block text-xs text-muted-foreground truncate mt-0.5">
                      Readable &amp; easy to paste or read
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-all duration-150",
                      outputFormats.plainText.enabled
                        ? "border-brand bg-brand text-white"
                        : "border-border-strong bg-card"
                    )}
                  >
                    {outputFormats.plainText.enabled ? (
                      <Check className="h-3 w-3" strokeWidth={2.75} />
                    ) : null}
                  </span>
                </button>

                <div
                  className="folio-collapse-grid"
                  data-open={outputFormats.plainText.enabled ? "true" : "false"}
                  aria-hidden={!outputFormats.plainText.enabled}
                >
                  <div className="folio-collapse-inner">
                    <div className="border-t border-border/60 px-3.5 py-3 space-y-1.5">
                      <div className="flex min-h-[46px] sm:min-h-[44px] items-center justify-center gap-1.5 rounded-[10px] border border-border/80 bg-card/85 px-3 text-xs font-semibold text-brand-text">
                        <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">Copyable structured text</span>
                      </div>
                      <p className="text-[11px] leading-snug text-muted-foreground px-0.5">
                        Formatted for Folionz Paste Text &amp; reading
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Copy-Ready Prompt Output */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <CardTitle className="text-base font-semibold">
                Ready-to-paste AI prompt
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5 leading-snug">
                {expectedOutputCaption}
              </p>
            </div>
            <div
              className={cn(
                "grid gap-2 sm:flex sm:items-center shrink-0",
                hasSecondaryCta ? "grid-cols-2" : "grid-cols-1"
              )}
            >
              <Button
                type="button"
                variant="brand"
                disabled={!hasAnyFormat}
                onClick={() => void handleCopyPrompt()}
                className="min-h-[44px] sm:min-h-[40px] w-full sm:w-auto rounded-full px-4"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Copy Prompt</span>
                  </>
                )}
              </Button>
              {showUploadSecondaryCta && onGoToUpload ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={onGoToUpload}
                  className="min-h-[44px] sm:min-h-[40px] w-full sm:w-auto rounded-full px-4"
                >
                  <FileUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Upload File</span>
                </Button>
              ) : showPasteSecondaryCta && onGoToPaste ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={onGoToPaste}
                  className="min-h-[44px] sm:min-h-[40px] w-full sm:w-auto rounded-full px-4"
                >
                  <span className="truncate">Paste Output</span>
                </Button>
              ) : null}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {manualCopyHint && hasAnyFormat ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-brand/30 bg-brand-soft/60 px-3.5 py-2.5 text-xs text-brand-text"
            >
              <span>
                Automatic copy was restricted by your browser. Tap <strong>Copy</strong> from the selected text below.
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={selectPromptText}
                className="h-8 rounded-full bg-card text-xs"
              >
                Select all
              </Button>
            </div>
          ) : null}

          {hasAnyFormat ? (
            <pre
              ref={promptPreRef}
              tabIndex={0}
              aria-label="Generated external AI prompt"
              className="max-h-72 overflow-auto rounded-[16px] border border-border bg-surface-subtle p-4 text-xs leading-relaxed text-foreground whitespace-pre-wrap break-words font-mono select-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {promptText}
            </pre>
          ) : (
            <div
              role="alert"
              className="flex flex-col items-start justify-between gap-3 rounded-[16px] border border-dashed border-border-strong bg-surface-subtle/60 p-4 sm:flex-row sm:items-center"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertCircle
                  className="h-4 w-4 text-destructive shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    Select at least one output format
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                    Choose JSON or Plain Text above to generate a copy-ready prompt for ChatGPT, Gemini, or Claude.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="soft"
                size="sm"
                onClick={handleUseRecommendedFormat}
                className="min-h-[40px] sm:min-h-[36px] w-full sm:w-auto rounded-full px-3.5 text-xs shrink-0"
              >
                Use JSON file
              </Button>
            </div>
          )}

          {/* Sample files & format templates — JSON and Plain Text */}
          <div className="space-y-3 rounded-[14px] border border-border bg-card p-3.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground">
                Sample files &amp; format templates
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Download, copy, or load a verified JSON or Plain Text sample to test the import preview.
              </p>
            </div>
            <div
              className={cn(
                "grid gap-2",
                onLoadSample ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"
              )}
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Download Sample JSON"
                onClick={() => void handleDownloadSampleJson()}
                className="min-h-[42px] sm:min-h-[36px] w-full rounded-full px-3 text-xs justify-center"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Sample JSON</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Copy Sample JSON"
                onClick={() => void handleCopySampleJson()}
                className="min-h-[42px] sm:min-h-[36px] w-full rounded-full px-3 text-xs justify-center"
              >
                <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Copy JSON</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Copy Sample Text"
                onClick={() => void handleCopySampleText()}
                className="min-h-[42px] sm:min-h-[36px] w-full rounded-full px-3 text-xs justify-center"
              >
                <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Copy Text</span>
              </Button>
              {onLoadSample ? (
                <Button
                  type="button"
                  variant="soft"
                  size="sm"
                  aria-label="Try sample in import preview"
                  onClick={() =>
                    onLoadSample(activeSample.content, activeSample.format)
                  }
                  className="min-h-[42px] sm:min-h-[36px] w-full rounded-full px-3 text-xs justify-center"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">Try Sample</span>
                </Button>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
