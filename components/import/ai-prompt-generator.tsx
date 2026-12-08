"use client";

import * as React from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FileUp,
  Sparkles,
} from "lucide-react";
import {
  DEFAULT_AI_PROMPT_CONFIG,
  DEFAULT_OUTPUT_FORMATS,
  SAMPLE_UNIVERSAL_REVIEWER_CSV,
  SAMPLE_UNIVERSAL_REVIEWER_JSON,
  SAMPLE_UNIVERSAL_REVIEWER_TXT,
  SELECT_ALL_OUTPUT_FORMATS,
  areAllOutputFormatsSelected,
  formatOutputSelectionSummary,
  generateExternalAiPrompt,
  getSelectedOutputFormats,
  hasAnySelectedOutputFormat,
  sanitizeOutputFormats,
  type AiPromptConfig,
  type OutputDeliveryMode,
  type PromptCoverage,
  type PromptDifficulty,
  type PromptOutputFormatsConfig,
  type PromptQuestionStyle,
} from "@/lib/import/prompt-generator";
import { UNIVERSAL_REVIEWER_SCHEMA_VERSION } from "@/lib/import/schema";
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

const QUICK_QUESTION_COUNTS = [10, 15, 20, 30, 50] as const;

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

interface DeliverySegmentedToggleProps {
  label: string;
  fileExtension: ".json" | ".csv";
  value: OutputDeliveryMode;
  enabled: boolean;
  onChange: (mode: OutputDeliveryMode) => void;
}

function DeliverySegmentedToggle({
  label,
  fileExtension,
  value,
  enabled,
  onChange,
}: DeliverySegmentedToggleProps) {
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
        aria-label={label}
        onKeyDown={handleKeyDown}
        className="grid grid-cols-2 gap-1 rounded-[10px] border border-border/80 bg-card/85 p-1"
      >
        <button
          type="button"
          role="radio"
          aria-checked={value === "file"}
          aria-label={`Downloadable ${fileExtension} file`}
          tabIndex={enabled ? 0 : -1}
          disabled={!enabled}
          onClick={() => onChange("file")}
          className={cn(
            "flex min-h-[38px] sm:min-h-[36px] items-center justify-center gap-1.5 rounded-[7px] px-2 text-xs transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === "file"
              ? "bg-brand-soft text-brand-text font-semibold shadow-2xs"
              : "text-muted-foreground hover:text-foreground font-medium"
          )}
        >
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>File</span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={value === "text"}
          aria-label={`Copyable ${fileExtension === ".json" ? "JSON" : "CSV"} text`}
          tabIndex={enabled ? 0 : -1}
          disabled={!enabled}
          onClick={() => onChange("text")}
          className={cn(
            "flex min-h-[38px] sm:min-h-[36px] items-center justify-center gap-1.5 rounded-[7px] px-2 text-xs transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === "text"
              ? "bg-brand-soft text-brand-text font-semibold shadow-2xs"
              : "text-muted-foreground hover:text-foreground font-medium"
          )}
        >
          <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Text</span>
        </button>
      </div>
      <p className="text-[11px] leading-snug text-muted-foreground px-0.5">
        {value === "file"
          ? `Creates a downloadable ${fileExtension} file`
          : `Returns a copyable ${fileExtension === ".json" ? "JSON" : "CSV"} code block`}
      </p>
    </div>
  );
}

interface AiPromptGeneratorProps {
  defaultSubjectHint?: string;
  config?: AiPromptConfig;
  initialConfig?: AiPromptConfig;
  onConfigChange?: (config: AiPromptConfig) => void;
  onLoadSample?: (content: string, format: "json" | "csv" | "text") => void;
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
  const copyTimerRef = React.useRef<number | null>(null);
  const promptPreRef = React.useRef<HTMLPreElement>(null);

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
    allFormatsSelected &&
    outputFormats.json.delivery === "file" &&
    outputFormats.csv.delivery === "file";
  const allSelectedAreFiles =
    selectedFormats.length > 0 &&
    selectedFormats.every((item) => item.delivery === "file");

  const selectionSummary = React.useMemo(
    () => formatOutputSelectionSummary(outputFormats),
    [outputFormats]
  );

  const promptText = React.useMemo(
    () => generateExternalAiPrompt(config),
    [config]
  );

  const primarySample = React.useMemo<{
    label: string;
    format: "json" | "csv" | "text";
    content: string;
  }>(() => {
    if (outputFormats.json.enabled) {
      return {
        label: "Try JSON",
        format: "json",
        content: SAMPLE_UNIVERSAL_REVIEWER_JSON,
      };
    }
    if (outputFormats.csv.enabled) {
      return {
        label: "Try CSV",
        format: "csv",
        content: SAMPLE_UNIVERSAL_REVIEWER_CSV,
      };
    }
    if (outputFormats.plainText.enabled) {
      return {
        label: "Try Text",
        format: "text",
        content: SAMPLE_UNIVERSAL_REVIEWER_TXT,
      };
    }
    return {
      label: "Try JSON",
      format: "json",
      content: SAMPLE_UNIVERSAL_REVIEWER_JSON,
    };
  }, [outputFormats]);

  const toggleFormat = (format: "json" | "csv" | "plainText") => {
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

  const setFormatDelivery = (
    format: "json" | "csv",
    delivery: OutputDeliveryMode
  ) => {
    if (outputFormats[format].delivery === delivery) return;
    playSound("navTap");
    updateConfig((prev) => ({
      ...prev,
      outputFormats: {
        ...prev.outputFormats,
        [format]: {
          ...prev.outputFormats[format],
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
        csv: { ...SELECT_ALL_OUTPUT_FORMATS.csv },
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
        csv: { ...prev.outputFormats.csv, enabled: false },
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
        csv: { ...DEFAULT_OUTPUT_FORMATS.csv },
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

  const handleDownloadSampleCsv = async () => {
    const res = await exportTextFileWithFallback(
      "folionz-sample-reviewer.csv",
      SAMPLE_UNIVERSAL_REVIEWER_CSV,
      "text/csv;charset=utf-8"
    );
    if (res.ok) {
      notifySuccess(
        res.method === "copy-fallback"
          ? "Sample CSV copied to clipboard"
          : res.method === "share"
            ? "Sample CSV ready to save or share"
            : "Sample CSV downloaded"
      );
    }
  };

  const handleDownloadSampleTxt = async () => {
    const res = await exportTextFileWithFallback(
      "folionz-sample-reviewer.txt",
      SAMPLE_UNIVERSAL_REVIEWER_TXT,
      "text/plain;charset=utf-8"
    );
    if (res.ok) {
      notifySuccess(
        res.method === "copy-fallback"
          ? "Sample Text copied to clipboard"
          : res.method === "share"
            ? "Sample Text ready to save or share"
            : "Sample Text downloaded"
      );
    }
  };

  const showUploadSecondaryCta = allSelectedAreFiles && Boolean(onGoToUpload);
  const showPasteSecondaryCta = !showUploadSecondaryCta && Boolean(onGoToPaste);
  const hasSecondaryCta = showUploadSecondaryCta || showPasteSecondaryCta;

  return (
    <div className="space-y-5 min-w-0 max-w-full">
      {/* Guided 3-step external AI workflow */}
      <Card>
        <CardContent className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="h-4 w-4 text-brand shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-foreground leading-snug">
                Generate a reviewer with any AI — free, no API key needed
              </h2>
            </div>
            <Badge variant="brand">Schema v{UNIVERSAL_REVIEWER_SCHEMA_VERSION}</Badge>
          </div>
          <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs sm:text-[13px]">
            <li className="rounded-[14px] border border-border bg-surface-subtle/70 p-3.5">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand-text mb-1.5">
                1
              </span>
              <p className="font-medium text-foreground">Configure &amp; copy prompt</p>
              <p className="mt-0.5 text-muted-foreground leading-relaxed">
                Choose question count, difficulty, language, and your preferred output formats.
              </p>
            </li>
            <li className="rounded-[14px] border border-border bg-surface-subtle/70 p-3.5">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand-text mb-1.5">
                2
              </span>
              <p className="font-medium text-foreground">Attach notes in ChatGPT, Gemini, or Claude</p>
              <p className="mt-0.5 text-muted-foreground leading-relaxed">
                Upload your PDF, slides, photos, or paste lecture notes with the prompt to generate clean files or text.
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
          {/* Question count — symmetric 3x2 grid on mobile, 6x1 full-width on sm+ */}
          <div className="space-y-2">
            <Label htmlFor="ai-prompt-count">Number of questions</Label>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {QUICK_QUESTION_COUNTS.map((count) => {
                const active = config.questionCount === count;
                return (
                  <button
                    key={count}
                    type="button"
                    onClick={() =>
                      updateConfig((prev) => ({ ...prev, questionCount: count }))
                    }
                    className={cn(
                      "min-h-[44px] sm:min-h-[38px] w-full rounded-full border px-3 text-sm font-medium transition-colors cursor-pointer tabular-nums",
                      active
                        ? "border-brand bg-brand-soft text-brand-text"
                        : "border-border bg-card text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
                    )}
                  >
                    {count}
                  </button>
                );
              })}
              <Input
                id="ai-prompt-count"
                type="number"
                inputMode="numeric"
                min={1}
                max={200}
                value={config.questionCount}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  if (!Number.isNaN(val)) {
                    updateConfig((prev) => ({
                      ...prev,
                      questionCount: Math.min(200, Math.max(1, val)),
                    }));
                  }
                }}
                aria-label="Custom question count"
                placeholder="Custom"
                className="h-11 sm:h-[38px] w-full rounded-full text-center text-base sm:text-sm tabular-nums"
              />
            </div>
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

          {/* Toggles */}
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

          {/* Dynamic Multi-Select Output Format Configuration */}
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
                    : "Choose at least one format to generate your AI prompt."}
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

            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3 items-start">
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
                  className="flex w-full min-h-[58px] items-center gap-3 rounded-[13px] px-3.5 py-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                    <span className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-foreground leading-tight">
                        JSON
                      </span>
                      <span className="rounded-full bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-text leading-none">
                        Best
                      </span>
                    </span>
                    <span className="block text-xs text-muted-foreground truncate mt-0.5">
                      Best for Folionz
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
                      <DeliverySegmentedToggle
                        label="JSON delivery preference"
                        fileExtension=".json"
                        value={outputFormats.json.delivery}
                        enabled={outputFormats.json.enabled}
                        onChange={(mode) => setFormatDelivery("json", mode)}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* CSV Format Card */}
              <div
                className={cn(
                  "rounded-[14px] border transition-[border-color,background-color,box-shadow] duration-200",
                  outputFormats.csv.enabled
                    ? "border-brand/60 bg-brand-soft/30 shadow-2xs"
                    : "border-border bg-surface-subtle/45 hover:border-border-strong hover:bg-surface-subtle/75"
                )}
              >
                <button
                  type="button"
                  aria-pressed={outputFormats.csv.enabled}
                  onClick={() => toggleFormat("csv")}
                  className="flex w-full min-h-[58px] items-center gap-3 rounded-[13px] px-3.5 py-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span
                    className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border transition-colors",
                      outputFormats.csv.enabled
                        ? "border-brand/30 bg-brand-soft text-brand-text"
                        : "border-border bg-card text-muted-foreground"
                    )}
                  >
                    <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-foreground leading-tight">
                      CSV
                    </span>
                    <span className="block text-xs text-muted-foreground truncate mt-0.5">
                      Tables &amp; spreadsheets
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-all duration-150",
                      outputFormats.csv.enabled
                        ? "border-brand bg-brand text-white"
                        : "border-border-strong bg-card"
                    )}
                  >
                    {outputFormats.csv.enabled ? (
                      <Check className="h-3 w-3" strokeWidth={2.75} />
                    ) : null}
                  </span>
                </button>

                <div
                  className="folio-collapse-grid"
                  data-open={outputFormats.csv.enabled ? "true" : "false"}
                  aria-hidden={!outputFormats.csv.enabled}
                >
                  <div className="folio-collapse-inner">
                    <div className="border-t border-border/60 px-3.5 py-3">
                      <DeliverySegmentedToggle
                        label="CSV delivery preference"
                        fileExtension=".csv"
                        value={outputFormats.csv.delivery}
                        enabled={outputFormats.csv.enabled}
                        onChange={(mode) => setFormatDelivery("csv", mode)}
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
                  className="flex w-full min-h-[58px] items-center gap-3 rounded-[13px] px-3.5 py-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                      Readable &amp; easy to paste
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
                      <div className="flex min-h-[46px] sm:min-h-[44px] items-center justify-center gap-1.5 rounded-[10px] border border-border/80 bg-card/85 px-2.5 text-xs font-semibold text-brand-text">
                        <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">Copyable text</span>
                      </div>
                      <p className="text-[11px] leading-snug text-muted-foreground px-0.5">
                        Formatted for Folionz Paste Text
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
                {hasAnyFormat
                  ? `Outputs: ${selectionSummary}`
                  : "Select at least one output format above to build your prompt."}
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
                    Choose JSON, CSV, or Plain Text above to generate a copy-ready prompt for ChatGPT, Gemini, or Claude.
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

          {/* Sample files & format templates — aligned across JSON, CSV, and Plain Text */}
          <div className="space-y-3 rounded-[14px] border border-border bg-card p-3.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground">
                Sample files &amp; format templates
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Download a verified template or load a sample directly to test the import flow.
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
                onClick={() => void handleDownloadSampleJson()}
                className="min-h-[42px] sm:min-h-[36px] w-full rounded-full px-3 text-xs justify-center"
              >
                <FileCode2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Sample JSON</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleDownloadSampleCsv()}
                className="min-h-[42px] sm:min-h-[36px] w-full rounded-full px-3 text-xs justify-center"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Sample CSV</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleDownloadSampleTxt()}
                className="min-h-[42px] sm:min-h-[36px] w-full rounded-full px-3 text-xs justify-center"
              >
                <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Sample Text</span>
              </Button>
              {onLoadSample ? (
                <Button
                  type="button"
                  variant="soft"
                  size="sm"
                  onClick={() =>
                    onLoadSample(primarySample.content, primarySample.format)
                  }
                  className="min-h-[42px] sm:min-h-[36px] w-full rounded-full px-3 text-xs justify-center"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{primarySample.label}</span>
                </Button>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
