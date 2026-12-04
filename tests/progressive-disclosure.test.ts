import { describe, expect, it } from "vitest";
import {
  classifySelection,
  clearAllItems,
  createCustomSelection,
  formatSelectionSummary,
  getGroupSelectionState,
  groupAndFilterOptions,
  resolveSelectedIds,
  selectAllItems,
  selectMatchingItems,
  toggleGroupInSelection,
  toggleItemInSelection,
  type MultiSelectOption,
} from "@/lib/ui/multi-select";
import { computeIncrementalSlice } from "@/components/ui/incremental-list";

function buildGroupedTopicOptions(
  totalTopics: number,
  subjectCount = 5
): MultiSelectOption[] {
  const options: MultiSelectOption[] = [];
  for (let i = 0; i < totalTopics; i += 1) {
    const subjIdx = i % subjectCount;
    options.push({
      id: `topic-${i + 1}`,
      label: `Topic ${i + 1} — Concept ${String.fromCharCode(65 + (i % 26))}`,
      groupId: `subj-${subjIdx + 1}`,
      groupLabel: `Subject ${subjIdx + 1}`,
      count: (i % 12) + 1,
      meta: `Unit ${Math.floor(i / subjectCount) + 1}`,
    });
  }
  return options;
}

describe("AdaptiveMultiSelect state & grouping helpers", () => {
  it("explicitly distinguishes all, partial, and none selections", () => {
    const options = buildGroupedTopicOptions(12, 3);
    const eligibleIds = options.map((o) => o.id);

    // All selected
    const allState = selectAllItems();
    expect(classifySelection(allState, eligibleIds)).toBe("all");
    expect(resolveSelectedIds(allState, eligibleIds)).toHaveLength(12);
    expect(
      formatSelectionSummary({
        selection: allState,
        options,
        allLabel: "All topics",
        emptyLabel: "Select topics",
        singularNoun: "topic",
        pluralNoun: "topics",
      })
    ).toEqual({
      primary: "All topics",
      badge: "12 of 12 selected",
      status: "all",
    });

    // Clear all -> explicit none (does NOT silently revert to all)
    const noneState = clearAllItems();
    expect(classifySelection(noneState, eligibleIds)).toBe("none");
    expect(resolveSelectedIds(noneState, eligibleIds)).toEqual([]);
    expect(
      formatSelectionSummary({
        selection: noneState,
        options,
        allLabel: "All topics",
        emptyLabel: "Select topics",
        singularNoun: "topic",
        pluralNoun: "topics",
      })
    ).toEqual({
      primary: "Select topics",
      badge: "0 of 12 selected",
      status: "none",
    });

    // Single item selected -> shows exact item label
    const singleState = createCustomSelection(["topic-3"], eligibleIds);
    expect(classifySelection(singleState, eligibleIds)).toBe("partial");
    expect(
      formatSelectionSummary({
        selection: singleState,
        options,
        allLabel: "All topics",
        emptyLabel: "Select topics",
        singularNoun: "topic",
        pluralNoun: "topics",
      })
    ).toEqual({
      primary: options[2]!.label,
      badge: "1 of 12 selected",
      status: "partial",
    });

    // Partial multi-selection -> concise count summary
    const partialState = createCustomSelection(
      ["topic-1", "topic-2", "topic-5", "topic-8", "topic-11"],
      eligibleIds
    );
    expect(classifySelection(partialState, eligibleIds)).toBe("partial");
    expect(
      formatSelectionSummary({
        selection: partialState,
        options,
        allLabel: "All topics",
        emptyLabel: "Select topics",
        singularNoun: "topic",
        pluralNoun: "topics",
      })
    ).toEqual({
      primary: "5 topics selected",
      badge: "5 of 12 selected",
      status: "partial",
    });

    // Selecting every eligible id normalizes back to { mode: "all" }
    const fullCustom = createCustomSelection(eligibleIds, eligibleIds);
    expect(fullCustom).toEqual({ mode: "all" });
  });

  it("toggles individual items and subject groups without disturbing other groups", () => {
    const options = buildGroupedTopicOptions(9, 3);
    const eligibleIds = options.map((o) => o.id);
    const groups = groupAndFilterOptions(options, "");
    expect(groups).toHaveLength(3);

    const subj1 = groups[0]!;
    const subj2 = groups[1]!;

    // Start with all selected -> toggle Subject 1 off -> only Subject 1 removed
    let state = toggleGroupInSelection(
      selectAllItems(),
      subj1.eligibleIds,
      eligibleIds
    );
    expect(getGroupSelectionState(state, subj1.eligibleIds)).toBe("none");
    expect(getGroupSelectionState(state, subj2.eligibleIds)).toBe("all");
    expect(resolveSelectedIds(state, eligibleIds)).toHaveLength(6);

    // Toggle one item inside Subject 1 on -> Subject 1 becomes partial
    state = toggleItemInSelection(state, subj1.eligibleIds[0]!, eligibleIds);
    expect(getGroupSelectionState(state, subj1.eligibleIds)).toBe("partial");

    // Toggle partial Subject 1 group -> completes full Subject 1 -> back to all
    state = toggleGroupInSelection(state, subj1.eligibleIds, eligibleIds);
    expect(getGroupSelectionState(state, subj1.eligibleIds)).toBe("all");
    expect(classifySelection(state, eligibleIds)).toBe("all");
  });

  it("distinguishes Select all from Select matches when filtering locally", () => {
    const options = buildGroupedTopicOptions(50, 5);
    const eligibleIds = options.map((o) => o.id);

    // Start with 1 topic from Subject 1 already selected
    const initial = createCustomSelection(["topic-1"], eligibleIds);

    // Search for "Subject 3" -> 10 matching items
    const filteredGroups = groupAndFilterOptions(options, "Subject 3");
    expect(filteredGroups).toHaveLength(1);
    const matchedIds = filteredGroups[0]!.eligibleIds;
    expect(matchedIds).toHaveLength(10);

    // Select matches adds the 10 matched items while keeping topic-1
    const afterSelectMatches = selectMatchingItems(
      initial,
      matchedIds,
      eligibleIds
    );
    const resolvedAfterMatches = resolveSelectedIds(
      afterSelectMatches,
      eligibleIds
    );
    expect(resolvedAfterMatches).toHaveLength(11);
    expect(resolvedAfterMatches).toContain("topic-1");
    expect(matchedIds.every((id) => resolvedAfterMatches.includes(id))).toBe(
      true
    );

    // Select all explicitly selects the entire 50-item eligible pool
    const afterSelectAll = selectAllItems();
    expect(resolveSelectedIds(afterSelectAll, eligibleIds)).toHaveLength(50);
  });

  it("excludes disabled zero-question items from eligible selection state", () => {
    const options: MultiSelectOption[] = [
      { id: "t1", label: "Active Topic 1", groupId: "s1", groupLabel: "Math", count: 10 },
      { id: "t2", label: "Empty Topic", groupId: "s1", groupLabel: "Math", count: 0, disabled: true },
      { id: "t3", label: "Active Topic 2", groupId: "s1", groupLabel: "Math", count: 5 },
    ];
    const eligibleIds = options.filter((o) => !o.disabled).map((o) => o.id);
    expect(eligibleIds).toEqual(["t1", "t3"]);

    const summary = formatSelectionSummary({
      selection: createCustomSelection(["t1", "t2", "t3"], eligibleIds),
      options,
      allLabel: "All topics",
      emptyLabel: "Select topics",
      singularNoun: "topic",
      pluralNoun: "topics",
    });
    expect(summary).toEqual({
      primary: "All topics",
      badge: "2 of 2 selected",
      status: "all",
    });

    const groups = groupAndFilterOptions(options, "");
    expect(groups[0]!.options).toHaveLength(3);
    expect(groups[0]!.eligibleIds).toEqual(["t1", "t3"]);
  });

  it("scales cleanly across 1, 10, 50, 100, 550, and 1,500 selectable items", () => {
    const sizes = [1, 10, 50, 100, 550, 1500];

    for (const size of sizes) {
      const subjectCount = Math.min(40, Math.max(1, Math.ceil(size / 5)));
      const options = buildGroupedTopicOptions(size, subjectCount);
      const eligibleIds = options.map((o) => o.id);

      const allSummary = formatSelectionSummary({
        selection: selectAllItems(),
        options,
        allLabel: "All topics",
        emptyLabel: "Select topics",
        singularNoun: "topic",
        pluralNoun: "topics",
      });
      expect(allSummary.primary).toBe("All topics");
      expect(allSummary.badge).toBe(`${size} of ${size} selected`);

      // Local search remains exact even at 1,500 items across 40 subjects
      const targetId = `Topic ${size} `;
      const matched = groupAndFilterOptions(options, targetId);
      const totalMatched = matched.reduce((acc, g) => acc + g.options.length, 0);
      expect(totalMatched).toBe(1);
      expect(matched[0]!.options[0]!.id).toBe(`topic-${size}`);

      // Partial selection at large scale stays concise (single summary string, never N chips)
      if (size > 1) {
        const subset = eligibleIds.slice(0, Math.min(12, size - 1));
        const partialSummary = formatSelectionSummary({
          selection: createCustomSelection(subset, eligibleIds),
          options,
          allLabel: "All topics",
          emptyLabel: "Select topics",
          singularNoun: "topic",
          pluralNoun: "topics",
        });
        expect(partialSummary.status).toBe("partial");
        if (subset.length === 1) {
          expect(partialSummary.primary).toBe(options[0]!.label);
        } else {
          expect(partialSummary.primary).toBe(`${subset.length} topics selected`);
        }
        expect(partialSummary.badge).toBe(`${subset.length} of ${size} selected`);
      }
    }
  });
});

describe("Incremental list pagination slice", () => {
  it("slices small and large collections cleanly with accurate remaining counts", () => {
    expect(computeIncrementalSlice([], 18)).toEqual({
      visibleItems: [],
      totalCount: 0,
      remainingCount: 0,
      hasMore: false,
    });

    const oneItem = ["a"];
    expect(computeIncrementalSlice(oneItem, 18)).toEqual({
      visibleItems: ["a"],
      totalCount: 1,
      remainingCount: 0,
      hasMore: false,
    });

    const large = Array.from({ length: 550 }, (_, i) => i + 1);
    const page1 = computeIncrementalSlice(large, 20);
    expect(page1.visibleItems).toHaveLength(20);
    expect(page1.totalCount).toBe(550);
    expect(page1.remainingCount).toBe(530);
    expect(page1.hasMore).toBe(true);

    const pageFull = computeIncrementalSlice(large, 999);
    expect(pageFull.visibleItems).toHaveLength(550);
    expect(pageFull.remainingCount).toBe(0);
    expect(pageFull.hasMore).toBe(false);
  });
});
