"use client";

import * as React from "react";
import {
  ArrowLeft,
  Check,
  EyeOff,
  FileText,
  Keyboard,
  ListOrdered,
  Loader2,
  SlidersHorizontal,
  Sparkles,
  Type,
  Layers,
  Wrench,
} from "lucide-react";
import {
  MemorizeIcon,
  ReviewersIcon,
  SubjectsIcon,
} from "@/components/icons/folion-icons";
import { useCatalog } from "@/components/providers/workspace-provider";
import { loadReviewerContent } from "@/lib/cache/repository";
import {
  buildMemorizeItemFromSelection,
  customItemToMemorizeItem,
  extractMemorizeItemsFromReviewer,
} from "@/lib/memorize/extractor";
import { evaluateMemorizeModeCompatibility } from "@/lib/memorize/compatibility";
import { analyzeReviewerForRepair } from "@/lib/import/repair";
import { updateReviewerAction } from "@/lib/offline/study-mutations";
import {
  invalidateCachedReviewer,
  invalidateCatalogCache,
  type CachedReviewerRecord,
} from "@/lib/cache/indexed-db";
import { ReviewerRepairSheet } from "@/components/reviewers/reviewer-repair-sheet";
import { PROGRESSIVE_LEVELS } from "@/lib/memorize/progressive";
import { selectMemorizeSessionItems } from "@/lib/memorize/scheduler";
import {
  saveMemorizeCustomItem,
  setMemorizePreferences,
} from "@/lib/storage/local-store";
import {
  resolveSelectedIds,
  selectAllItems,
  type MultiSelectOption,
  type MultiSelectionState,
} from "@/lib/ui/multi-select";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";
import { notifyError, notifyInfo, notifySuccess } from "@/lib/ui/toast";
import { AdaptiveSheet } from "@/components/ui/adaptive-sheet";
import { AdaptiveMultiSelect } from "@/components/ui/adaptive-multi-select";
import { ConfigRow, ConfigRowGroup } from "@/components/ui/config-row";
import { ModalActionFooter } from "@/components/ui/modal-action-footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  DEFAULT_MEMORIZE_CONFIG,
  DEFAULT_MEMORIZE_PREFERENCES,
  MEMORIZE_CONTENT_SCOPE_LABELS,
  MEMORIZE_MODE_LABELS,
  type FirstLetterClueLevel,
  type MemorizeConfig,
  type MemorizeContentScope,
  type MemorizeCustomItem,
  type MemorizeDifficultySetting,
  type MemorizeItem,
  type MemorizeMaskStrategy,
  type MemorizeMode,
  type MemorizePreferences,
  type MemorizeProgressRecord,
  type MemorizeSessionStrategy,
} from "@/types/memorize";

export type MemorizeSourceTab = "selection" | "reviewer" | "library" | "manual";

export interface MemorizeConfigPreset {
  sourceTab?: MemorizeSourceTab;
  selectedText?: string;
  selectedTitle?: string;
  reviewerId?: string;
  topicId?: string;
  subjectId?: string;
  preferredMode?: MemorizeMode;
  strategy?: MemorizeSessionStrategy;
  customItemId?: string;
}

export interface MemorizeConfigSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preset?: MemorizeConfigPreset | null;
  progressMap: Record<string, MemorizeProgressRecord>;
  customItems: MemorizeCustomItem[];
  memorizePreferences?: MemorizePreferences;
  onStartSession: (payload: {
    items: MemorizeItem[];
    config: MemorizeConfig;
    sourceLabel: string;
  }) => void;
}

type ConfigSubView =
  | "main"
  | "source"
  | "mode"
  | "difficulty"
  | "checking"
  | "session";

const MODE_OPTIONS: Array<{
  id: MemorizeMode;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "guided",
    label: "Guided flow",
    description: "Study → Progressive hiding → First letter → Active recall",
    icon: Sparkles,
  },
  {
    id: "progressive",
    label: "Progressive hiding",
    description: "Gradually hide words from 0% to 100% with inline hints",
    icon: EyeOff,
  },
  {
    id: "first_letter",
    label: "First letter",
    description: "Recall verbatim using first-letter & underscore guides",
    icon: Type,
  },
  {
    id: "type_memory",
    label: "Type from memory",
    description: "Write from recall with word-aligned diff checking",
    icon: Keyboard,
  },
  {
    id: "sequence",
    label: "Sequence",
    description: "Arrange steps, layers, timelines, or enumerations",
    icon: ListOrdered,
  },
];

const STRATEGY_LABELS: Record<MemorizeSessionStrategy, string> = {
  due: "Due for review",
  continue: "Continue memorizing",
  difficult: "Difficult first",
  new: "New materials",
  random: "Randomized",
  selected: "Selected order",
};

const CLUE_LEVEL_LABELS: Record<FirstLetterClueLevel, string> = {
  full: "Full clues",
  keywords: "Keywords only",
  minimal: "Minimal clues",
};

const MASK_STRATEGY_LABELS: Record<MemorizeMaskStrategy, string> = {
  adaptive: "Adaptive",
  keywords: "Keywords",
  random: "Random",
};

const SESSION_SIZES = [3, 5, 10, 15, 20] as const;

export function MemorizeConfigSheet({
  open,
  onOpenChange,
  preset,
  progressMap,
  customItems,
  memorizePreferences = DEFAULT_MEMORIZE_PREFERENCES,
  onStartSession,
}: MemorizeConfigSheetProps) {
  const { userId, catalog, refreshCatalog, subjectById, topicById, reviewerById } =
    useCatalog();

  const [subView, setSubView] = React.useState<ConfigSubView>("main");
  const [config, setConfig] = React.useState<MemorizeConfig>(() => ({
    ...DEFAULT_MEMORIZE_CONFIG,
    smartShuffle: memorizePreferences.smartShuffle,
    maskStrategy: memorizePreferences.maskStrategy,
    keywordPriorityHiding: memorizePreferences.maskStrategy === "keywords",
    adaptiveFirstLetter: memorizePreferences.adaptiveFirstLetter,
    guidedAutoAdjust: memorizePreferences.guidedAutoAdjust,
    contentScope: memorizePreferences.contentScope ?? "answer_only",
  }));

  // Source state
  const [sourceTab, setSourceTab] = React.useState<MemorizeSourceTab>("library");
  const [selectionText, setSelectionText] = React.useState("");
  const [selectionTitle, setSelectionTitle] = React.useState("");
  const [selectionReviewerId, setSelectionReviewerId] = React.useState<
    string | undefined
  >(undefined);
  const [selectionTopicId, setSelectionTopicId] = React.useState<
    string | undefined
  >(undefined);
  const [selectionSubjectId, setSelectionSubjectId] = React.useState<
    string | undefined
  >(undefined);

  // Single reviewer + section picker state
  const [singleReviewerId, setSingleReviewerId] = React.useState<string>("");
  const [loadedSectionsKey, setLoadedSectionsKey] = React.useState<string>("");
  const [loadedSingleReviewer, setLoadedSingleReviewer] =
    React.useState<CachedReviewerRecord | null>(null);
  const [singleReviewerItems, setSingleReviewerItems] = React.useState<
    MemorizeItem[]
  >([]);
  const [selectedSectionIds, setSelectedSectionIds] = React.useState<string[]>(
    []
  );
  const [repairOpen, setRepairOpen] = React.useState(false);
  const [repairApplying, setRepairApplying] = React.useState(false);

  // Multi-select library state (Subjects -> Topics -> Reviewers)
  const [subjectSelection, setSubjectSelection] =
    React.useState<MultiSelectionState>(() => selectAllItems());
  const [topicSelection, setTopicSelection] =
    React.useState<MultiSelectionState>(() => selectAllItems());
  const [reviewerSelection, setReviewerSelection] =
    React.useState<MultiSelectionState>(() => selectAllItems());
  const [includeCustomItems, setIncludeCustomItems] = React.useState(true);

  // Manual entry state
  const [manualTitle, setManualTitle] = React.useState("");
  const [manualText, setManualText] = React.useState("");
  const [manualIsSequence, setManualIsSequence] = React.useState(false);
  const [manualOrderRequired, setManualOrderRequired] = React.useState(true);
  const [saveManualToLibrary, setSaveManualToLibrary] = React.useState(true);

  // Keywords-only custom input
  const [customKeywordsInput, setCustomKeywordsInput] = React.useState("");
  const [starting, setStarting] = React.useState(false);

  const subjects = React.useMemo(
    () => catalog?.subjects ?? [],
    [catalog?.subjects]
  );
  const topics = React.useMemo(() => catalog?.topics ?? [], [catalog?.topics]);
  const reviewers = React.useMemo(
    () => catalog?.reviewers ?? [],
    [catalog?.reviewers]
  );

  // Synchronize preset state cleanly on sheet open without cascading useEffect setState
  const presetKey = open
    ? `${preset?.sourceTab ?? ""}|${preset?.reviewerId ?? ""}|${preset?.topicId ?? ""}|${preset?.subjectId ?? ""}|${preset?.preferredMode ?? ""}|${preset?.strategy ?? ""}|${preset?.selectedText ?? ""}|${preset?.selectedTitle ?? ""}`
    : null;
  const [appliedPresetKey, setAppliedPresetKey] = React.useState<string | null>(
    null
  );

  if (presetKey !== null && presetKey !== appliedPresetKey) {
    setAppliedPresetKey(presetKey);
    setSubView("main");
    setCustomKeywordsInput("");

    setConfig((prev) => ({
      ...prev,
      smartShuffle: memorizePreferences.smartShuffle,
      maskStrategy: memorizePreferences.maskStrategy,
      keywordPriorityHiding: memorizePreferences.maskStrategy === "keywords",
      adaptiveFirstLetter: memorizePreferences.adaptiveFirstLetter,
      guidedAutoAdjust: memorizePreferences.guidedAutoAdjust,
      contentScope: memorizePreferences.contentScope ?? "answer_only",
      ...(preset?.preferredMode ? { mode: preset.preferredMode } : {}),
      ...(preset?.strategy ? { strategy: preset.strategy } : {}),
    }));

    if (preset?.sourceTab === "selection" && preset.selectedText?.trim()) {
      setSourceTab("selection");
      setSelectionText(preset.selectedText.trim());
      setSelectionTitle(preset.selectedTitle ?? "");
      setSelectionReviewerId(preset.reviewerId);
      setSelectionTopicId(preset.topicId);
      setSelectionSubjectId(preset.subjectId);
      setConfig((prev) => ({ ...prev, strategy: "selected" }));
    } else if (preset?.sourceTab === "reviewer" && preset.reviewerId) {
      setSourceTab("reviewer");
      setSingleReviewerId(preset.reviewerId);
    } else if (preset?.sourceTab === "manual") {
      setSourceTab("manual");
      if (preset.selectedTitle) setManualTitle(preset.selectedTitle);
      if (preset.selectedText) setManualText(preset.selectedText);
    } else {
      setSourceTab(
        reviewers.length > 0 || customItems.length > 0 ? "library" : "manual"
      );
      if (preset?.subjectId) {
        setSubjectSelection({ mode: "custom", ids: [preset.subjectId] });
      }
      if (preset?.topicId) {
        setTopicSelection({ mode: "custom", ids: [preset.topicId] });
      }
      if (reviewers.length > 0 && !singleReviewerId) {
        setSingleReviewerId(reviewers[0]!.id);
      }
    }
  } else if (presetKey === null && appliedPresetKey !== null) {
    setAppliedPresetKey(null);
  }

  const targetSectionKey =
    open && sourceTab === "reviewer" && singleReviewerId
      ? `${singleReviewerId}:${reviewerById.get(singleReviewerId)?.updated_at ?? ""}`
      : "";
  const loadingSections =
    Boolean(targetSectionKey) && loadedSectionsKey !== targetSectionKey;

  // Lazy-load sections when a specific reviewer is picked in "Single reviewer" tab
  React.useEffect(() => {
    if (!targetSectionKey || !singleReviewerId) return;
    let cancelled = false;
    const meta = reviewerById.get(singleReviewerId);
    if (!meta) return;

    void loadReviewerContent(userId, singleReviewerId, meta.updated_at, false)
      .then((res) => {
        if (cancelled) return;
        if (!res.reviewer) {
          setLoadedSingleReviewer(null);
          setSingleReviewerItems([]);
          setSelectedSectionIds([]);
          setLoadedSectionsKey(targetSectionKey);
          return;
        }
        setLoadedSingleReviewer(res.reviewer);
        const topic = topicById.get(res.reviewer.topic_id);
        const subject = topic ? subjectById.get(topic.subject_id) : undefined;
        const extracted = extractMemorizeItemsFromReviewer({
          reviewerId: res.reviewer.id,
          reviewerTitle: res.reviewer.title,
          topicId: res.reviewer.topic_id,
          topicName: topic?.name,
          subjectId: subject?.id,
          subjectName: subject?.name,
          content: res.reviewer.content,
          content_json: res.reviewer.content_json,
        });
        setSingleReviewerItems(extracted);
        setSelectedSectionIds(extracted.map((item) => item.id));
        setLoadedSectionsKey(targetSectionKey);
      })
      .catch(() => {
        if (!cancelled) {
          setSingleReviewerItems([]);
          setSelectedSectionIds([]);
          setLoadedSectionsKey(targetSectionKey);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [targetSectionKey, singleReviewerId, userId, reviewerById, topicById, subjectById]);

  // Build hierarchical MultiSelect options
  const subjectOptions: MultiSelectOption[] = React.useMemo(
    () =>
      subjects.map((s) => ({
        id: s.id,
        label: s.name,
        count: reviewers.filter(
          (r) => topicById.get(r.topic_id)?.subject_id === s.id
        ).length,
      })),
    [subjects, reviewers, topicById]
  );

  const selectedSubjectIds = React.useMemo(
    () =>
      new Set(
        resolveSelectedIds(
          subjectSelection,
          subjectOptions.map((o) => o.id)
        )
      ),
    [subjectSelection, subjectOptions]
  );

  const topicOptions: MultiSelectOption[] = React.useMemo(
    () =>
      topics
        .filter(
          (t) =>
            selectedSubjectIds.size === 0 || selectedSubjectIds.has(t.subject_id)
        )
        .map((t) => {
          const subj = subjectById.get(t.subject_id);
          return {
            id: t.id,
            label: t.name,
            groupId: t.subject_id,
            groupLabel: subj?.name ?? "Subject",
            count: reviewers.filter((r) => r.topic_id === t.id).length,
          };
        }),
    [topics, selectedSubjectIds, subjectById, reviewers]
  );

  const selectedTopicIds = React.useMemo(
    () =>
      new Set(
        resolveSelectedIds(
          topicSelection,
          topicOptions.map((o) => o.id)
        )
      ),
    [topicSelection, topicOptions]
  );

  const reviewerOptions: MultiSelectOption[] = React.useMemo(
    () =>
      reviewers
        .filter(
          (r) => selectedTopicIds.size === 0 || selectedTopicIds.has(r.topic_id)
        )
        .map((r) => {
          const topic = topicById.get(r.topic_id);
          const subj = topic ? subjectById.get(topic.subject_id) : undefined;
          return {
            id: r.id,
            label: r.title,
            meta: topic?.name,
            groupId: subj?.id ?? "other",
            groupLabel: subj?.name ?? "Other",
          };
        }),
    [reviewers, selectedTopicIds, topicById, subjectById]
  );

  const selectedReviewerIds = React.useMemo(
    () =>
      resolveSelectedIds(
        reviewerSelection,
        reviewerOptions.map((o) => o.id)
      ),
    [reviewerSelection, reviewerOptions]
  );

  // Human-readable compact summaries for the 5 main progressive-disclosure rows
  const sourceSummary = React.useMemo(() => {
    if (sourceTab === "selection") {
      return selectionText.trim() ? "Selected text" : "No text selected";
    }
    if (sourceTab === "reviewer") {
      const meta = reviewerById.get(singleReviewerId);
      if (!meta) return "Choose reviewer";
      if (
        singleReviewerItems.length > 0 &&
        selectedSectionIds.length < singleReviewerItems.length
      ) {
        return `${selectedSectionIds.length} of ${singleReviewerItems.length} sections`;
      }
      return meta.title;
    }
    if (sourceTab === "manual") {
      return manualTitle.trim()
        ? manualTitle.trim()
        : manualText.trim()
          ? "Manual note"
          : "Enter material";
    }
    const revCount = selectedReviewerIds.length;
    const customCount = includeCustomItems ? customItems.length : 0;
    if (revCount === 0 && customCount === 0) return "None selected";
    if (revCount === reviewers.length && reviewers.length > 0) {
      return customCount > 0
        ? `All notes + ${customCount} custom`
        : `All ${revCount} reviewers`;
    }
    const parts: string[] = [];
    if (revCount > 0) {
      parts.push(`${revCount} ${revCount === 1 ? "reviewer" : "reviewers"}`);
    }
    if (customCount > 0) {
      parts.push(`${customCount} custom`);
    }
    return parts.join(" · ");
  }, [
    sourceTab,
    selectionText,
    reviewerById,
    singleReviewerId,
    singleReviewerItems.length,
    selectedSectionIds.length,
    manualTitle,
    manualText,
    selectedReviewerIds.length,
    reviewers.length,
    includeCustomItems,
    customItems.length,
  ]);

  const difficultySummary =
    config.difficulty === "adaptive"
      ? `Adaptive · ${config.smartShuffle !== false ? "Smart Shuffle" : "Stable"}`
      : `${config.difficulty}% · ${config.smartShuffle !== false ? "Smart Shuffle" : "Stable"}`;

  const checkingSummary =
    config.checking.method === "exact" ? "Exact wording" : "Keywords only";

  const singleReviewerRepairPlan = React.useMemo(
    () =>
      loadedSingleReviewer
        ? analyzeReviewerForRepair({
            content: loadedSingleReviewer.content,
            content_json: loadedSingleReviewer.content_json,
          })
        : null,
    [loadedSingleReviewer]
  );

  const handleConfirmSingleReviewerRepair = async (repaired: {
    content: string;
    content_json: CachedReviewerRecord["content_json"];
    appliedCount: number;
  }) => {
    if (!loadedSingleReviewer || repaired.appliedCount === 0) {
      setRepairOpen(false);
      return;
    }
    setRepairApplying(true);
    try {
      const res = await updateReviewerAction(loadedSingleReviewer.id, {
        topic_id: loadedSingleReviewer.topic_id,
        title: loadedSingleReviewer.title,
        content: repaired.content,
        content_json: repaired.content_json ?? null,
        tags: loadedSingleReviewer.tags ?? [],
      }, { baseUpdatedAt: loadedSingleReviewer.updated_at });
      if (!res.ok) {
        notifyError("Unable to apply repair", res.error);
        return;
      }
      await invalidateCachedReviewer(userId, loadedSingleReviewer.id);
      await invalidateCatalogCache(userId);
      await refreshCatalog();
      const updatedRec: CachedReviewerRecord = {
        ...loadedSingleReviewer,
        content: repaired.content,
        content_json: repaired.content_json ?? null,
        updated_at: new Date().toISOString(),
      };
      setLoadedSingleReviewer(updatedRec);
      const topic = topicById.get(updatedRec.topic_id);
      const subject = topic ? subjectById.get(topic.subject_id) : undefined;
      const freshItems = extractMemorizeItemsFromReviewer({
        reviewerId: updatedRec.id,
        reviewerTitle: updatedRec.title,
        topicId: updatedRec.topic_id,
        topicName: topic?.name,
        subjectId: subject?.id,
        subjectName: subject?.name,
        content: updatedRec.content,
        content_json: updatedRec.content_json,
      });
      setSingleReviewerItems(freshItems);
      setSelectedSectionIds(freshItems.map((i) => i.id));
      setRepairOpen(false);
      notifySuccess(
        `Repaired ${repaired.appliedCount} ${
          repaired.appliedCount === 1 ? "section" : "sections"
        }`
      );
    } catch (err) {
      notifyError(
        "Unable to apply repair",
        getFriendlyErrorMessage(err, "Check your connection and try again.")
      );
    } finally {
      setRepairApplying(false);
    }
  };

  const sessionSummary =
    sourceTab === "selection" || sourceTab === "manual"
      ? "1 item"
      : `${config.sessionSize} items · ${STRATEGY_LABELS[config.strategy]}${
          config.contentScope && config.contentScope !== "answer_only"
            ? ` · ${MEMORIZE_CONTENT_SCOPE_LABELS[config.contentScope]}`
            : ""
        }`;

  const toggleSectionSelection = (id: string) => {
    setSelectedSectionIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleStart = async () => {
    if (starting) return;
    setStarting(true);

    try {
      const parsedCustomKeywords = customKeywordsInput
        .split(/[,\n]/)
        .map((k) => k.trim())
        .filter(Boolean);

      const finalConfig: MemorizeConfig = {
        ...config,
        smartShuffle: config.smartShuffle ?? memorizePreferences.smartShuffle,
        maskStrategy: config.maskStrategy ?? memorizePreferences.maskStrategy,
        keywordPriorityHiding:
          (config.maskStrategy ?? memorizePreferences.maskStrategy) ===
          "keywords",
        adaptiveFirstLetter:
          config.adaptiveFirstLetter ?? memorizePreferences.adaptiveFirstLetter,
        guidedAutoAdjust:
          config.guidedAutoAdjust ?? memorizePreferences.guidedAutoAdjust,
        contentScope:
          config.contentScope ?? memorizePreferences.contentScope ?? "answer_only",
        checking: {
          ...config.checking,
          customKeywords:
            parsedCustomKeywords.length > 0 ? parsedCustomKeywords : undefined,
        },
      };

      setMemorizePreferences(userId, {
        smartShuffle: finalConfig.smartShuffle,
        maskStrategy: finalConfig.maskStrategy,
        adaptiveFirstLetter: finalConfig.adaptiveFirstLetter,
        guidedAutoAdjust: finalConfig.guidedAutoAdjust,
        contentScope: finalConfig.contentScope,
      });

      let candidateItems: MemorizeItem[] = [];
      let sourceLabel = "Memorize session";

      if (sourceTab === "selection") {
        const topic = selectionTopicId
          ? topicById.get(selectionTopicId)
          : undefined;
        const subject = selectionSubjectId
          ? subjectById.get(selectionSubjectId)
          : topic
            ? subjectById.get(topic.subject_id)
            : undefined;
        const item = buildMemorizeItemFromSelection({
          text: selectionText,
          title: selectionTitle || undefined,
          sourceKind: "selection",
          reviewerId: selectionReviewerId,
          reviewerTitle: selectionReviewerId
            ? reviewerById.get(selectionReviewerId)?.title
            : undefined,
          topicId: selectionTopicId,
          topicName: topic?.name,
          subjectId: subject?.id,
          subjectName: subject?.name,
        });
        if (!item) {
          notifyError(
            "Selection too short",
            "Select or enter at least a short phrase to memorize."
          );
          return;
        }
        candidateItems = [item];
        sourceLabel = item.title;
      } else if (sourceTab === "manual") {
        const seqLines = manualIsSequence
          ? manualText
              .split(/\r?\n/)
              .map((l) => l.replace(/^(?:\d+[.)]\s+|[-*•]\s+)/, "").trim())
              .filter(Boolean)
          : undefined;

        if (manualIsSequence && (!seqLines || seqLines.length < 2)) {
          notifyError(
            "Add at least 2 items",
            "Enter one step or item per line for Sequence memorization."
          );
          return;
        }

        const built = buildMemorizeItemFromSelection({
          text: manualText,
          title: manualTitle.trim() || undefined,
          sourceKind: "manual",
          explicitSequenceItems: seqLines,
          orderRequired: manualIsSequence ? manualOrderRequired : undefined,
        });
        if (!built) {
          notifyError(
            "Enter material to memorize",
            "Add a definition, paragraph, or list before starting."
          );
          return;
        }

        if (saveManualToLibrary) {
          const customRecord: MemorizeCustomItem = {
            id: built.id,
            title: built.title,
            text: built.text,
            kind: built.kind,
            sequenceItems: built.sequenceItems,
            orderRequired: built.orderRequired,
            keywords: built.keywords,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          saveMemorizeCustomItem(userId, customRecord);
        }

        candidateItems = [built];
        sourceLabel = built.title;
      } else if (sourceTab === "reviewer") {
        const chosen = singleReviewerItems.filter((item) =>
          selectedSectionIds.includes(item.id)
        );
        if (chosen.length === 0) {
          notifyError(
            "No sections selected",
            "Pick a reviewer with text content and select at least one section."
          );
          return;
        }
        candidateItems = chosen;
        sourceLabel =
          reviewerById.get(singleReviewerId)?.title ?? "Reviewer notes";
      } else {
        // Library scope: load selected reviewers (bounded to 12 at a time to protect data egress)
        const cappedReviewerIds = selectedReviewerIds.slice(0, 12);
        const loadedResults = await Promise.all(
          cappedReviewerIds.map(async (revId) => {
            const meta = reviewerById.get(revId);
            if (!meta) return [] as MemorizeItem[];
            try {
              const res = await loadReviewerContent(
                userId,
                revId,
                meta.updated_at,
                false
              );
              if (!res.reviewer) return [] as MemorizeItem[];
              const topic = topicById.get(res.reviewer.topic_id);
              const subject = topic
                ? subjectById.get(topic.subject_id)
                : undefined;
              return extractMemorizeItemsFromReviewer({
                reviewerId: res.reviewer.id,
                reviewerTitle: res.reviewer.title,
                topicId: res.reviewer.topic_id,
                topicName: topic?.name,
                subjectId: subject?.id,
                subjectName: subject?.name,
                content: res.reviewer.content,
                content_json: res.reviewer.content_json,
              });
            } catch {
              return [] as MemorizeItem[];
            }
          })
        );

        const extractedPool = loadedResults.flat();
        const customPool = includeCustomItems
          ? customItems.map((c) =>
              customItemToMemorizeItem(c, {
                subjectName: c.subjectId
                  ? subjectById.get(c.subjectId)?.name
                  : undefined,
                topicName: c.topicId
                  ? topicById.get(c.topicId)?.name
                  : undefined,
              })
            )
          : [];

        candidateItems = [...extractedPool, ...customPool];
        sourceLabel = sourceSummary;
      }

      if (candidateItems.length === 0) {
        notifyError(
          "No memorizable content found",
          "Try selecting another reviewer, or switch to Manual entry."
        );
        return;
      }

      // If Sequence mode was explicitly selected, prefer genuinely sequence-compatible items ONLY
      // (never fabricate sequences from prose paragraphs, explanations, or metadata!)
      if (finalConfig.mode === "sequence") {
        const sequenceCompatible = candidateItems.filter(
          (item) =>
            evaluateMemorizeModeCompatibility(
              item,
              finalConfig.contentScope ?? "answer_only"
            ).modes.sequence.compatible
        );
        if (sequenceCompatible.length > 0) {
          candidateItems = sequenceCompatible;
        } else {
          notifyInfo("No ordered lists or enumerations in this source", {
            description:
              "Each item will automatically open in its best compatible mode (such as Type or Progressive).",
          });
        }
      }

      const ordered =
        sourceTab === "selection" || sourceTab === "manual"
          ? candidateItems
          : selectMemorizeSessionItems(
              candidateItems,
              progressMap,
              finalConfig.strategy,
              finalConfig.sessionSize
            );

      onOpenChange(false);
      onStartSession({
        items: ordered,
        config: finalConfig,
        sourceLabel,
      });
    } catch (err) {
      notifyError(
        "Unable to prepare memorization session",
        getFriendlyErrorMessage(err, "Check your connection and try again.")
      );
    } finally {
      setStarting(false);
    }
  };

  const sheetTitle =
    subView === "main"
      ? "Memorize"
      : subView === "source"
        ? "Memorize source"
        : subView === "mode"
          ? "Memorize mode"
          : subView === "difficulty"
            ? "Difficulty & clues"
            : subView === "checking"
              ? "Recall checking"
              : "Session options";

  const canStart =
    !starting &&
    (sourceTab === "selection"
      ? selectionText.trim().length >= 8
      : sourceTab === "manual"
        ? manualText.trim().length >= 4
        : sourceTab === "reviewer"
          ? selectedSectionIds.length > 0 && !loadingSections
          : selectedReviewerIds.length > 0 ||
            (includeCustomItems && customItems.length > 0));

  return (
    <>
    <AdaptiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={sheetTitle}
      description={
        subView === "main"
          ? "Configure your source and active recall method before starting."
          : undefined
      }
      size="md"
      footer={
        subView === "main" ? (
          <ModalActionFooter>
            <Button
              type="button"
              variant="cancel"
              onClick={() => onOpenChange(false)}
              disabled={starting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void handleStart()}
              disabled={!canStart}
              loading={starting}
              loadingText="Preparing..."
            >
              Start memorizing
            </Button>
          </ModalActionFooter>
        ) : (
          <ModalActionFooter layout="single">
            <Button type="button" onClick={() => setSubView("main")}>
              Done
            </Button>
          </ModalActionFooter>
        )
      }
    >
      {subView === "main" ? (
        <div className="space-y-4">
          {sourceTab === "selection" && selectionText.trim() ? (
            <div className="rounded-[16px] border border-brand/25 bg-brand-soft/45 px-3.5 py-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-brand-text">
                  Selected note snippet
                </p>
                {selectionTitle ? (
                  <span className="truncate text-[11px] text-muted-foreground max-w-[55%]">
                    {selectionTitle}
                  </span>
                ) : null}
              </div>
              <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-foreground">
                {selectionText}
              </p>
            </div>
          ) : null}

          <ConfigRowGroup>
            <ConfigRow
              label="Source"
              value={sourceSummary}
              icon={ReviewersIcon}
              tone={
                sourceSummary === "None selected" ||
                sourceSummary === "No text selected"
                  ? "destructive"
                  : "default"
              }
              onClick={() => setSubView("source")}
            />
            <ConfigRow
              label="Mode"
              value={MEMORIZE_MODE_LABELS[config.mode]}
              icon={MemorizeIcon}
              tone="accent"
              onClick={() => setSubView("mode")}
            />
            <ConfigRow
              label="Difficulty"
              value={difficultySummary}
              icon={SlidersHorizontal}
              onClick={() => setSubView("difficulty")}
            />
            <ConfigRow
              label="Checking"
              value={checkingSummary}
              icon={Check}
              onClick={() => setSubView("checking")}
            />
            <ConfigRow
              label="Session"
              value={sessionSummary}
              icon={Layers}
              onClick={() => setSubView("session")}
            />
          </ConfigRowGroup>
        </div>
      ) : (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSubView("main")}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-surface-subtle hover:text-foreground transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to overview
          </button>

          {/* SOURCE SUB-VIEW */}
          {subView === "source" ? (
            <div className="space-y-4">
              <div
                role="tablist"
                aria-label="Memorization source type"
                className="grid grid-cols-2 gap-1.5 sm:grid-cols-4"
              >
                {(
                  [
                    ...(selectionText.trim()
                      ? ([
                          { id: "selection", label: "Selected" },
                        ] as const)
                      : []),
                    { id: "reviewer", label: "Reviewer" },
                    { id: "library", label: "Library" },
                    { id: "manual", label: "Manual" },
                  ] as const
                ).map((tab) => {
                  const active = sourceTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSourceTab(tab.id)}
                      className={cn(
                        "min-h-[40px] rounded-[12px] border px-3 text-xs font-medium transition-colors cursor-pointer",
                        active
                          ? "border-brand bg-brand-soft text-brand-text"
                          : "border-border bg-surface-subtle/40 text-muted-foreground hover:border-border-strong hover:text-foreground"
                      )}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {sourceTab === "selection" ? (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="mem-sel-title">Title (optional)</Label>
                    <Input
                      id="mem-sel-title"
                      value={selectionTitle}
                      onChange={(e) => setSelectionTitle(e.target.value)}
                      placeholder="e.g., Computer Network"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="mem-sel-text">Selected passage</Label>
                    <textarea
                      id="mem-sel-text"
                      rows={5}
                      value={selectionText}
                      onChange={(e) => setSelectionText(e.target.value)}
                      className="w-full rounded-[14px] border border-border bg-background px-3.5 py-2.5 text-sm leading-relaxed text-foreground focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                    />
                  </div>
                </div>
              ) : null}

              {sourceTab === "reviewer" ? (
                <div className="space-y-3">
                  {reviewers.length === 0 ? (
                    <p className="rounded-[14px] border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                      You have no reviewer notes yet. Create a reviewer or use
                      Manual entry.
                    </p>
                  ) : (
                    <>
                      <div className="space-y-1.5">
                        <Label htmlFor="mem-single-reviewer">
                          Choose reviewer
                        </Label>
                        <select
                          id="mem-single-reviewer"
                          value={singleReviewerId}
                          onChange={(e) => setSingleReviewerId(e.target.value)}
                          className="h-11 w-full rounded-[14px] border border-border bg-background px-3.5 text-sm text-foreground focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                        >
                          {reviewers.map((r) => {
                            const topic = topicById.get(r.topic_id);
                            return (
                              <option key={r.id} value={r.id}>
                                {topic ? `${r.title} — ${topic.name}` : r.title}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      {singleReviewerRepairPlan?.hasIssues ? (
                        <div className="flex items-center justify-between gap-2.5 rounded-[12px] border border-brand/30 bg-brand-soft/35 px-3 py-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <Wrench
                              className="h-3.5 w-3.5 shrink-0 text-brand-text"
                              aria-hidden="true"
                            />
                            <span className="truncate text-foreground">
                              Structure cleanup available ({singleReviewerRepairPlan.changes.length})
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setRepairOpen(true)}
                            className="shrink-0 font-semibold text-brand-text hover:underline cursor-pointer"
                          >
                            Preview repair
                          </button>
                        </div>
                      ) : null}

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-muted-foreground">
                            Study items (
                            {selectedSectionIds.length}/
                            {singleReviewerItems.length})
                          </span>
                          {singleReviewerItems.length > 0 ? (
                            <div className="flex items-center gap-2 text-xs">
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedSectionIds(
                                    singleReviewerItems.map((i) => i.id)
                                  )
                                }
                                className="font-medium text-brand-text hover:underline cursor-pointer"
                              >
                                All
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedSectionIds([])}
                                className="text-muted-foreground hover:text-foreground cursor-pointer"
                              >
                                Clear
                              </button>
                            </div>
                          ) : null}
                        </div>

                        {loadingSections ? (
                          <div className="flex items-center justify-center gap-2 rounded-[14px] border border-border py-6 text-xs text-muted-foreground">
                            <Loader2
                              className="h-4 w-4 animate-spin"
                              aria-hidden="true"
                            />
                            Loading reviewer sections...
                          </div>
                        ) : singleReviewerItems.length === 0 ? (
                          <p className="rounded-[14px] border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                            No text blocks found in this reviewer yet.
                          </p>
                        ) : (
                          <ul className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                            {singleReviewerItems.map((item) => {
                              const checked = selectedSectionIds.includes(
                                item.id
                              );
                              const itemCompat = evaluateMemorizeModeCompatibility(
                                item,
                                config.contentScope ?? "answer_only"
                              );
                              return (
                                <li key={item.id}>
                                  <button
                                    type="button"
                                    role="checkbox"
                                    aria-checked={checked}
                                    onClick={() =>
                                      toggleSectionSelection(item.id)
                                    }
                                    className={cn(
                                      "flex w-full items-start gap-2.5 rounded-[12px] border p-2.5 text-left transition-colors cursor-pointer",
                                      checked
                                        ? "border-brand/50 bg-brand-soft/35"
                                        : "border-border bg-card hover:bg-surface-subtle/60"
                                    )}
                                  >
                                    <span
                                      aria-hidden="true"
                                      className={cn(
                                        "mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                                        checked
                                          ? "border-brand bg-brand text-white"
                                          : "border-border-strong bg-card"
                                      )}
                                    >
                                      {checked ? (
                                        <Check className="h-3 w-3" />
                                      ) : null}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                      <span className="flex items-center gap-1.5">
                                        <span className="truncate text-xs font-semibold text-foreground">
                                          {item.title}
                                        </span>
                                        {itemCompat.modes.sequence.compatible ? (
                                          <Badge
                                            variant="brand"
                                            className="px-1.5 py-0 text-[10px] shrink-0"
                                          >
                                            {itemCompat.effectiveOrderRequired
                                              ? "Sequence"
                                              : "List"}
                                          </Badge>
                                        ) : itemCompat.isCompactAnswer ? (
                                          <Badge
                                            variant="outline"
                                            className="px-1.5 py-0 text-[10px] shrink-0"
                                          >
                                            Type
                                          </Badge>
                                        ) : null}
                                      </span>
                                      <span className="mt-0.5 line-clamp-2 block text-[11px] text-muted-foreground">
                                        {itemCompat.effectiveText}
                                      </span>
                                    </span>
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    </>
                  )}
                </div>
              ) : null}

              {sourceTab === "library" ? (
                <div className="space-y-3">
                  <ConfigRowGroup>
                    <AdaptiveMultiSelect
                      variant="row"
                      label="Subjects"
                      sheetTitle="Select subjects"
                      icon={SubjectsIcon}
                      options={subjectOptions}
                      value={subjectSelection}
                      onApply={setSubjectSelection}
                      allLabel="All subjects"
                      emptyLabel="No subjects"
                      singularNoun="subject"
                      pluralNoun="subjects"
                      searchPlaceholder="Search subjects..."
                    />
                    <AdaptiveMultiSelect
                      variant="row"
                      label="Topics"
                      sheetTitle="Select topics"
                      icon={FileText}
                      options={topicOptions}
                      value={topicSelection}
                      onApply={setTopicSelection}
                      allLabel="All topics"
                      emptyLabel="No topics"
                      singularNoun="topic"
                      pluralNoun="topics"
                      searchPlaceholder="Search topics..."
                    />
                    <AdaptiveMultiSelect
                      variant="row"
                      label="Reviewers"
                      sheetTitle="Select reviewers"
                      icon={ReviewersIcon}
                      options={reviewerOptions}
                      value={reviewerSelection}
                      onApply={setReviewerSelection}
                      allLabel="All reviewers"
                      emptyLabel="No reviewers"
                      singularNoun="reviewer"
                      pluralNoun="reviewers"
                      searchPlaceholder="Search reviewers..."
                    />
                  </ConfigRowGroup>

                  {customItems.length > 0 ? (
                    <label className="flex min-h-[44px] items-center justify-between gap-3 rounded-[14px] border border-border bg-surface-subtle/40 px-3.5 py-2 text-xs cursor-pointer">
                      <span className="font-medium text-foreground">
                        Include saved manual materials ({customItems.length})
                      </span>
                      <input
                        type="checkbox"
                        checked={includeCustomItems}
                        onChange={(e) => setIncludeCustomItems(e.target.checked)}
                        className="h-4 w-4 accent-[var(--brand)]"
                      />
                    </label>
                  ) : null}
                </div>
              ) : null}

              {sourceTab === "manual" ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setManualIsSequence(false)}
                      className={cn(
                        "min-h-[40px] rounded-[12px] border px-3 text-xs font-medium transition-colors cursor-pointer",
                        !manualIsSequence
                          ? "border-brand bg-brand-soft text-brand-text"
                          : "border-border text-muted-foreground hover:text-foreground"
                      )}
                    >
                      Passage / Definition
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setManualIsSequence(true);
                        setConfig((prev) => ({ ...prev, mode: "sequence" }));
                      }}
                      className={cn(
                        "min-h-[40px] rounded-[12px] border px-3 text-xs font-medium transition-colors cursor-pointer",
                        manualIsSequence
                          ? "border-brand bg-brand-soft text-brand-text"
                          : "border-border text-muted-foreground hover:text-foreground"
                      )}
                    >
                      Sequence / List
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="mem-manual-title">Title (optional)</Label>
                    <Input
                      id="mem-manual-title"
                      value={manualTitle}
                      onChange={(e) => setManualTitle(e.target.value)}
                      placeholder={
                        manualIsSequence
                          ? "e.g., OSI Model Layers"
                          : "e.g., Photosynthesis Definition"
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="mem-manual-body">
                      {manualIsSequence
                        ? "Items (one step per line)"
                        : "Material to memorize"}
                    </Label>
                    <textarea
                      id="mem-manual-body"
                      rows={5}
                      value={manualText}
                      onChange={(e) => setManualText(e.target.value)}
                      placeholder={
                        manualIsSequence
                          ? "Physical\nData Link\nNetwork\nTransport\nSession\nPresentation\nApplication"
                          : "Paste a definition, formula, terminology, or paragraph..."
                      }
                      className="w-full rounded-[14px] border border-border bg-background px-3.5 py-2.5 text-sm leading-relaxed text-foreground focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                    />
                  </div>

                  {manualIsSequence ? (
                    <label className="flex min-h-[40px] items-center justify-between gap-3 rounded-[12px] border border-border px-3.5 py-2 text-xs cursor-pointer">
                      <span className="font-medium text-foreground">
                        Exact order required
                      </span>
                      <input
                        type="checkbox"
                        checked={manualOrderRequired}
                        onChange={(e) =>
                          setManualOrderRequired(e.target.checked)
                        }
                        className="h-4 w-4 accent-[var(--brand)]"
                      />
                    </label>
                  ) : null}

                  <label className="flex min-h-[40px] items-center justify-between gap-3 rounded-[12px] border border-border px-3.5 py-2 text-xs cursor-pointer">
                    <span className="font-medium text-foreground">
                      Save to my local Memorize library
                    </span>
                    <input
                      type="checkbox"
                      checked={saveManualToLibrary}
                      onChange={(e) => setSaveManualToLibrary(e.target.checked)}
                      className="h-4 w-4 accent-[var(--brand)]"
                    />
                  </label>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* MODE SUB-VIEW */}
          {subView === "mode" ? (
            <div className="space-y-2">
              {MODE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = config.mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setConfig((prev) => ({ ...prev, mode: opt.id }));
                      setSubView("main");
                    }}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-[16px] border p-3.5 text-left transition-colors cursor-pointer",
                      active
                        ? "border-brand bg-brand-soft/45"
                        : "border-border bg-card hover:bg-surface-subtle/60"
                    )}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <Icon
                        className={cn(
                          "mt-0.5 h-4 w-4 shrink-0",
                          active ? "text-brand-text" : "text-muted-foreground"
                        )}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground">
                          {opt.label}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {opt.description}
                        </p>
                      </div>
                    </div>
                    {active ? (
                      <Check
                        className="h-4 w-4 shrink-0 text-brand-text"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* DIFFICULTY SUB-VIEW */}
          {subView === "difficulty" ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Starting word hiding level
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    ["adaptive", ...PROGRESSIVE_LEVELS] as MemorizeDifficultySetting[]
                  ).map((lvl) => {
                    const active = config.difficulty === lvl;
                    return (
                      <button
                        key={String(lvl)}
                        type="button"
                        onClick={() =>
                          setConfig((prev) => ({ ...prev, difficulty: lvl }))
                        }
                        className={cn(
                          "min-h-[42px] rounded-[12px] border px-3 text-xs font-semibold transition-colors cursor-pointer",
                          active
                            ? "border-brand bg-brand-soft text-brand-text"
                            : "border-border bg-card text-foreground hover:bg-surface-subtle"
                        )}
                      >
                        {lvl === "adaptive" ? "Adaptive" : `${lvl}%`}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-subtle-foreground">
                  Adaptive raises difficulty after clean recalls and eases up
                  after mistakes.
                </p>
              </div>

              <label className="flex min-h-[48px] items-center justify-between gap-3 rounded-[14px] border border-border px-3.5 py-2.5 text-xs cursor-pointer">
                <div>
                  <p className="font-medium text-foreground">Smart Shuffle</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Generate a fresh hidden-word pattern on each difficulty
                    change (recommended).
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={config.smartShuffle !== false}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      smartShuffle: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 shrink-0 accent-[var(--brand)]"
                />
              </label>

              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Word masking strategy
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(["adaptive", "keywords", "random"] as const).map((strat) => {
                    const active = (config.maskStrategy ?? "adaptive") === strat;
                    return (
                      <button
                        key={strat}
                        type="button"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            maskStrategy: strat,
                            keywordPriorityHiding: strat === "keywords",
                          }))
                        }
                        className={cn(
                          "min-h-[40px] min-w-0 rounded-[12px] border px-2 py-1.5 text-center text-xs font-medium leading-tight transition-colors cursor-pointer",
                          active
                            ? "border-brand bg-brand-soft text-brand-text"
                            : "border-border text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {MASK_STRATEGY_LABELS[strat]}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-subtle-foreground">
                  Adaptive focuses on words you previously missed or hinted and
                  falls back to random when no history exists.
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  First-letter clue density
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(["full", "keywords", "minimal"] as const).map((cl) => {
                    const active = config.firstLetterClueLevel === cl;
                    return (
                      <button
                        key={cl}
                        type="button"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            firstLetterClueLevel: cl,
                          }))
                        }
                        className={cn(
                          "min-h-[40px] min-w-0 rounded-[12px] border px-2 py-1.5 text-center text-xs font-medium leading-tight transition-colors cursor-pointer",
                          active
                            ? "border-brand bg-brand-soft text-brand-text"
                            : "border-border text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {CLUE_LEVEL_LABELS[cl]}
                      </button>
                    );
                  })}
                </div>
                <label className="flex min-h-[44px] items-center justify-between gap-3 rounded-[14px] border border-border px-3.5 py-2 text-xs cursor-pointer">
                  <div>
                    <p className="font-medium text-foreground">
                      Adaptive clue reduction
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Reduce first-letter clues automatically as recall improves.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.adaptiveFirstLetter !== false}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        adaptiveFirstLetter: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 shrink-0 accent-[var(--brand)]"
                  />
                </label>
              </div>
            </div>
          ) : null}

          {/* CHECKING SUB-VIEW */}
          {subView === "checking" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    {
                      id: "exact",
                      label: "Exact wording",
                      desc: "Word-aligned verbatim recall",
                    },
                    {
                      id: "keywords",
                      label: "Keywords only",
                      desc: "Checks required key terms",
                    },
                  ] as const
                ).map((opt) => {
                  const active = config.checking.method === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          checking: { ...prev.checking, method: opt.id },
                        }))
                      }
                      className={cn(
                        "rounded-[14px] border p-3 text-left transition-colors cursor-pointer",
                        active
                          ? "border-brand bg-brand-soft/45"
                          : "border-border bg-card hover:bg-surface-subtle"
                      )}
                    >
                      <p className="text-xs font-semibold text-foreground">
                        {opt.label}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              {config.checking.method === "keywords" ? (
                <div className="space-y-2">
                  <Label htmlFor="mem-custom-keywords">
                    Required keywords (optional, comma-separated)
                  </Label>
                  <Input
                    id="mem-custom-keywords"
                    value={customKeywordsInput}
                    onChange={(e) => setCustomKeywordsInput(e.target.value)}
                    placeholder="Leave blank to auto-detect key terms"
                  />
                  <p className="rounded-[12px] border border-border bg-surface-subtle/60 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                    Keywords-only verifies keyword presence. It does not grade
                    full sentence phrasing or conceptual understanding.
                  </p>
                </div>
              ) : null}

              <div className="space-y-2">
                {(
                  [
                    {
                      key: "ignoreCase",
                      label: "Ignore capitalization",
                      hint: "Treat uppercase and lowercase letters equally.",
                    },
                    {
                      key: "ignorePunctuation",
                      label: "Ignore punctuation",
                      hint: "Focus checking on recalled words.",
                    },
                    {
                      key: "allowMinorSpelling",
                      label: "Allow minor spelling typos",
                      hint: "1-letter tolerance on long words. Numbers, formulas, acronyms, and negations stay strict.",
                    },
                  ] as const
                ).map((toggle) => (
                  <label
                    key={toggle.key}
                    className="flex min-h-[48px] items-center justify-between gap-3 rounded-[14px] border border-border px-3.5 py-2.5 text-xs cursor-pointer"
                  >
                    <div>
                      <p className="font-medium text-foreground">
                        {toggle.label}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {toggle.hint}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={config.checking[toggle.key]}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          checking: {
                            ...prev.checking,
                            [toggle.key]: e.target.checked,
                          },
                        }))
                      }
                      className="h-4 w-4 shrink-0 accent-[var(--brand)]"
                    />
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          {/* SESSION SUB-VIEW */}
          {subView === "session" ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Item priority
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(STRATEGY_LABELS) as MemorizeSessionStrategy[]).map(
                    (strat) => {
                      const active = config.strategy === strat;
                      return (
                        <button
                          key={strat}
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({ ...prev, strategy: strat }))
                          }
                          className={cn(
                            "min-h-[40px] rounded-[12px] border px-3 text-xs font-medium transition-colors cursor-pointer",
                            active
                              ? "border-brand bg-brand-soft text-brand-text"
                              : "border-border text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {STRATEGY_LABELS[strat]}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Memorization content
                </p>
                <div className="space-y-1.5">
                  {(
                    [
                      {
                        id: "answer_only",
                        label: "Answer only",
                        desc: "Recommended — focus strictly on the verified answer. Explanations appear after reveal.",
                      },
                      {
                        id: "explanation_only",
                        label: "Explanation only",
                        desc: "Practice memorizing explanations when available (falls back to answer otherwise).",
                      },
                      {
                        id: "answer_and_explanation",
                        label: "Answer and explanation",
                        desc: "Combine the answer and explanation together for deeper conceptual recall.",
                      },
                    ] as Array<{
                      id: MemorizeContentScope;
                      label: string;
                      desc: string;
                    }>
                  ).map((opt) => {
                    const active =
                      (config.contentScope ?? "answer_only") === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            contentScope: opt.id,
                          }))
                        }
                        className={cn(
                          "flex w-full items-start justify-between gap-2.5 rounded-[12px] border p-2.5 text-left transition-colors cursor-pointer",
                          active
                            ? "border-brand bg-brand-soft/45"
                            : "border-border bg-card hover:bg-surface-subtle/60"
                        )}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground">
                            {opt.label}
                          </p>
                          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                            {opt.desc}
                          </p>
                        </div>
                        {active ? (
                          <Check
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-text"
                            aria-hidden="true"
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Items per session
                </p>
                <div className="grid grid-cols-5 gap-1.5">
                  {SESSION_SIZES.map((size) => {
                    const active = config.sessionSize === size;
                    return (
                      <button
                        key={size}
                        type="button"
                        onClick={() =>
                          setConfig((prev) => ({ ...prev, sessionSize: size }))
                        }
                        className={cn(
                          "min-h-[40px] rounded-[12px] border text-xs font-semibold tabular-nums transition-colors cursor-pointer",
                          active
                            ? "border-brand bg-brand-soft text-brand-text"
                            : "border-border text-foreground hover:bg-surface-subtle"
                        )}
                      >
                        {size}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </AdaptiveSheet>
    {loadedSingleReviewer && singleReviewerRepairPlan?.hasIssues ? (
      <ReviewerRepairSheet
        open={repairOpen}
        onOpenChange={setRepairOpen}
        reviewerTitle={loadedSingleReviewer.title}
        plan={singleReviewerRepairPlan}
        applying={repairApplying}
        onConfirmRepair={handleConfirmSingleReviewerRepair}
      />
    ) : null}
    </>
  );
}
