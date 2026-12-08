"use client";

import * as React from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileCode2,
  FileSpreadsheet,
  Sparkles,
} from "lucide-react";
import {
  DEFAULT_AI_PROMPT_CONFIG,
  SAMPLE_UNIVERSAL_REVIEWER_CSV,
  SAMPLE_UNIVERSAL_REVIEWER_JSON,
  SAMPLE_UNIVERSAL_REVIEWER_TXT,
  SCHEMA_DOCUMENTATION_FIELDS,
  generateExternalAiPrompt,
  type AiPromptConfig,
  type PromptCoverage,
  type PromptDifficulty,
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
  "Spanish",
] as const;

interface AiPromptGeneratorProps {
  defaultSubjectHint?: string;
  initialConfig?: AiPromptConfig;
  onConfigChange?: (config: AiPromptConfig) => void;
  onLoadSample?: (content: string, format: "json" | "csv" | "text") => void;
  onGoToPaste?: () => void;
}

export function AiPromptGenerator({
  defaultSubjectHint = "",
  initialConfig,
  onConfigChange,
  onLoadSample,
  onGoToPaste,
}: AiPromptGeneratorProps) {
  const [config, setConfig] = React.useState<AiPromptConfig>(() => ({
    ...DEFAULT_AI_PROMPT_CONFIG,
    ...initialConfig,
    subjectHint: initialConfig?.subjectHint ?? defaultSubjectHint,
  }));
  const [customLanguage, setCustomLanguage] = React.useState(
    () =>
      Boolean(
        initialConfig?.language &&
          !(LANGUAGE_PRESETS as readonly string[]).includes(initialConfig.language)
      )
  );
  const [copied, setCopied] = React.useState(false);
  const [manualCopyHint, setManualCopyHint] = React.useState(false);
  const [docsOpen, setDocsOpen] = React.useState(false);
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
    (updater: (prev: AiPromptConfig) => AiPromptConfig) => {
      setConfig((prev) => {
        const next = updater(prev);
        onConfigChange?.(next);
        return next;
      });
    },
    [onConfigChange]
  );

  const promptText = React.useMemo(
    () => generateExternalAiPrompt(config),
    [config]
  );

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

    // Graceful browser-restriction fallback: highlight the prompt for manual copy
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
      notifyInfo("Tap 'Try sample now' to load it directly into the importer.");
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
                Pick question count, difficulty, language, and whether to include 3 quiz distractors.
              </p>
            </li>
            <li className="rounded-[14px] border border-border bg-surface-subtle/70 p-3.5">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand-text mb-1.5">
                2
              </span>
              <p className="font-medium text-foreground">Attach notes in ChatGPT, Gemini, or Claude</p>
              <p className="mt-0.5 text-muted-foreground leading-relaxed">
                Upload your PDF, slides, photos, or paste lecture notes with the prompt to get clean JSON.
              </p>
            </li>
            <li className="rounded-[14px] border border-border bg-surface-subtle/70 p-3.5">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand-text mb-1.5">
                3
              </span>
              <p className="font-medium text-foreground">Paste or upload into Folionz</p>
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
          {/* Question count */}
          <div className="space-y-2">
            <Label htmlFor="ai-prompt-count">Number of questions</Label>
            <div className="flex flex-wrap items-center gap-2">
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
                      "min-h-[44px] sm:min-h-[36px] min-w-[44px] rounded-full border px-3.5 text-sm font-medium transition-colors cursor-pointer",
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
                className="h-11 sm:h-9 w-24 rounded-full text-center text-base sm:text-sm tabular-nums"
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
              {!customLanguage ? (
                <Select
                  value={
                    (LANGUAGE_PRESETS as readonly string[]).includes(config.language)
                      ? config.language
                      : "__custom__"
                  }
                  onValueChange={(val) => {
                    if (val === "__custom__") {
                      setCustomLanguage(true);
                      return;
                    }
                    updateConfig((prev) => ({ ...prev, language: val }));
                  }}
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
                    <SelectItem value="__custom__">Other language...</SelectItem>
                  </SelectContent>
                </Select>
              ) : (
                <div className="flex items-center gap-2">
                  <Input
                    id="ai-prompt-language"
                    value={config.language}
                    onChange={(e) =>
                      updateConfig((prev) => ({ ...prev, language: e.target.value }))
                    }
                    placeholder="e.g., Japanese, French, Cebuano..."
                    className="h-11 sm:h-10 text-base sm:text-sm"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setCustomLanguage(false);
                      updateConfig((prev) => ({ ...prev, language: "English" }));
                    }}
                    className="min-h-[44px] sm:min-h-[36px] shrink-0"
                  >
                    Presets
                  </Button>
                </div>
              )}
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
        </CardContent>
      </Card>

      {/* Copy-Ready Prompt Output */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base font-semibold">
                Ready-to-paste AI prompt
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Works with ChatGPT, Gemini, Claude, DeepSeek, or Perplexity.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <Button
                type="button"
                variant="brand"
                onClick={() => void handleCopyPrompt()}
                className="min-h-[44px] sm:min-h-[40px] w-full sm:w-auto rounded-full px-5"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    Copied prompt
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    Copy AI Prompt
                  </>
                )}
              </Button>
              {onGoToPaste ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={onGoToPaste}
                  className="min-h-[44px] sm:min-h-[40px] w-full sm:w-auto rounded-full px-4"
                >
                  Paste AI output
                </Button>
              ) : null}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {manualCopyHint ? (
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

          <pre
            ref={promptPreRef}
            tabIndex={0}
            aria-label="Generated external AI prompt"
            className="max-h-72 overflow-auto rounded-[16px] border border-border bg-surface-subtle p-4 text-xs leading-relaxed text-foreground whitespace-pre-wrap break-words font-mono select-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {promptText}
          </pre>

          {/* Sample files & quick try */}
          <div className="flex flex-col gap-3 rounded-[14px] border border-border bg-card p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground">
                Sample files &amp; format templates
              </p>
              <p className="text-xs text-muted-foreground">
                Download, copy, or load a verified sample directly to test the import flow.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleDownloadSampleJson()}
                className="min-h-[40px] sm:min-h-[34px] rounded-full text-xs justify-center"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Sample JSON
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleDownloadSampleCsv()}
                className="min-h-[40px] sm:min-h-[34px] rounded-full text-xs justify-center"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Sample CSV
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleCopySampleJson()}
                className="min-h-[40px] sm:min-h-[34px] rounded-full text-xs justify-center"
              >
                <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Copy JSON
              </Button>
              {onLoadSample ? (
                <Button
                  type="button"
                  variant="soft"
                  size="sm"
                  onClick={() => onLoadSample(SAMPLE_UNIVERSAL_REVIEWER_JSON, "json")}
                  className="min-h-[40px] sm:min-h-[34px] rounded-full text-xs justify-center"
                >
                  <FileCode2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Try sample
                </Button>
              ) : null}
            </div>
          </div>

          {/* Collapsible Format Documentation */}
          <div className="rounded-[16px] border border-border overflow-hidden">
            <button
              type="button"
              onClick={() => setDocsOpen((prev) => !prev)}
              aria-expanded={docsOpen}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium text-foreground hover:bg-surface-subtle transition-colors cursor-pointer min-h-[48px]"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <BookOpen className="h-4 w-4 text-brand shrink-0" aria-hidden="true" />
                <span className="break-words">
                  Format Documentation (JSON v{UNIVERSAL_REVIEWER_SCHEMA_VERSION}, CSV, TXT)
                </span>
              </span>
              {docsOpen ? (
                <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
              )}
            </button>

            {docsOpen ? (
              <div className="border-t border-border bg-surface-subtle/50 p-4 space-y-4 text-xs">
                <div className="space-y-2">
                  <p className="font-semibold text-foreground">
                    1. Folionz Universal JSON Schema (v{UNIVERSAL_REVIEWER_SCHEMA_VERSION})
                  </p>
                  <div className="overflow-x-auto rounded-[12px] border border-border bg-card">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-border bg-surface-subtle/70 text-[11px] uppercase tracking-wide text-muted-foreground">
                          <th className="px-3 py-2 font-semibold">Field</th>
                          <th className="px-3 py-2 font-semibold">Type</th>
                          <th className="px-3 py-2 font-semibold">Description</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {SCHEMA_DOCUMENTATION_FIELDS.map((field) => (
                          <tr key={field.name}>
                            <td className="px-3 py-2 font-mono text-foreground whitespace-nowrap">
                              {field.name}
                              {field.required ? (
                                <span className="ml-1 text-destructive-text">*</span>
                              ) : null}
                            </td>
                            <td className="px-3 py-2 font-mono text-muted-foreground whitespace-nowrap">
                              {field.type}
                            </td>
                            <td className="px-3 py-2 text-muted-foreground leading-relaxed">
                              {field.description}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <p className="font-semibold text-foreground">
                      2. CSV Format
                    </p>
                    <p className="text-muted-foreground leading-relaxed">
                      Include <code className="font-mono text-foreground">question</code> and{" "}
                      <code className="font-mono text-foreground">answer</code> headers, plus optional{" "}
                      <code className="font-mono text-foreground">distractor_1</code>,{" "}
                      <code className="font-mono text-foreground">distractor_2</code>,{" "}
                      <code className="font-mono text-foreground">distractor_3</code>,{" "}
                      <code className="font-mono text-foreground">explanation</code>,{" "}
                      <code className="font-mono text-foreground">difficulty</code>, and{" "}
                      <code className="font-mono text-foreground">source_reference</code>.
                    </p>
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <p className="font-semibold text-foreground">
                      3. Structured Text (.txt or pasted Q&amp;A)
                    </p>
                    <pre className="rounded-[12px] border border-border bg-card p-3 font-mono text-[11px] leading-relaxed text-muted-foreground overflow-x-auto whitespace-pre-wrap break-words">
                      {SAMPLE_UNIVERSAL_REVIEWER_TXT}
                    </pre>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
