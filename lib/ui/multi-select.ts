/**
 * Pure, client-side state management and search/group filtering helpers for
 * Folion's reusable AdaptiveMultiSelect component.
 *
 * Explicitly distinguishes three states:
 * - `all`: Every eligible item is included automatically
 * - `partial`: A non-empty proper subset of eligible items is selected
 * - `none`: Explicitly zero items selected (`{ mode: "custom", ids: [] }`)
 */

export type MultiSelectionState =
  | { mode: "all" }
  | { mode: "custom"; ids: readonly string[] };

export interface MultiSelectOption {
  id: string;
  label: string;
  groupId?: string;
  groupLabel?: string;
  /** Numeric count associated with this option (e.g., question count). */
  count?: number;
  /** Optional concise secondary metadata (e.g., subject name). */
  meta?: string;
  disabled?: boolean;
}

export interface MultiSelectGroup {
  id: string;
  label: string;
  options: MultiSelectOption[];
  eligibleIds: string[];
  totalCount: number;
}

export type SelectionStatus = "all" | "partial" | "none";

export function selectAllItems(): MultiSelectionState {
  return { mode: "all" };
}

export function clearAllItems(): MultiSelectionState {
  return { mode: "custom", ids: [] };
}

export function createCustomSelection(
  ids: readonly string[],
  eligibleIds: readonly string[]
): MultiSelectionState {
  const eligibleSet = new Set(eligibleIds);
  const uniqueValid: string[] = [];
  const seen = new Set<string>();

  for (const id of ids) {
    if (!eligibleSet.has(id) || seen.has(id)) continue;
    seen.add(id);
    uniqueValid.push(id);
  }

  if (eligibleIds.length > 0 && uniqueValid.length === eligibleIds.length) {
    return { mode: "all" };
  }

  return { mode: "custom", ids: uniqueValid };
}

export function resolveSelectedIds(
  selection: MultiSelectionState,
  eligibleIds: readonly string[]
): string[] {
  if (selection.mode === "all") {
    return [...eligibleIds];
  }
  const eligibleSet = new Set(eligibleIds);
  const resolved: string[] = [];
  const seen = new Set<string>();
  for (const id of selection.ids) {
    if (eligibleSet.has(id) && !seen.has(id)) {
      seen.add(id);
      resolved.push(id);
    }
  }
  return resolved;
}

export function classifySelection(
  selection: MultiSelectionState,
  eligibleIds: readonly string[]
): SelectionStatus {
  if (eligibleIds.length === 0) return "none";
  if (selection.mode === "all") return "all";
  const resolved = resolveSelectedIds(selection, eligibleIds);
  if (resolved.length === 0) return "none";
  if (resolved.length >= eligibleIds.length) return "all";
  return "partial";
}

export function toggleItemInSelection(
  selection: MultiSelectionState,
  itemId: string,
  eligibleIds: readonly string[]
): MultiSelectionState {
  const current = new Set(resolveSelectedIds(selection, eligibleIds));
  if (current.has(itemId)) {
    current.delete(itemId);
  } else {
    current.add(itemId);
  }
  return createCustomSelection(Array.from(current), eligibleIds);
}

export function getGroupSelectionState(
  selection: MultiSelectionState,
  groupEligibleIds: readonly string[]
): SelectionStatus {
  if (groupEligibleIds.length === 0) return "none";
  if (selection.mode === "all") return "all";

  const selectedSet = new Set(selection.ids);
  let matched = 0;
  for (const id of groupEligibleIds) {
    if (selectedSet.has(id)) matched += 1;
  }

  if (matched === 0) return "none";
  if (matched === groupEligibleIds.length) return "all";
  return "partial";
}

/**
 * Toggles an entire group (e.g., all eligible topics under a Subject):
 * - If all eligible items in the group are selected -> deselects only that group.
 * - Otherwise -> selects all eligible items in that group while preserving other groups.
 */
export function toggleGroupInSelection(
  selection: MultiSelectionState,
  groupEligibleIds: readonly string[],
  allEligibleIds: readonly string[]
): MultiSelectionState {
  if (groupEligibleIds.length === 0) return selection;

  const current = new Set(resolveSelectedIds(selection, allEligibleIds));
  const groupState = getGroupSelectionState(selection, groupEligibleIds);

  if (groupState === "all") {
    for (const id of groupEligibleIds) {
      current.delete(id);
    }
  } else {
    for (const id of groupEligibleIds) {
      current.add(id);
    }
  }

  return createCustomSelection(Array.from(current), allEligibleIds);
}

/**
 * Adds all currently matched search results to the selection without clearing
 * previously selected items outside the active search query.
 */
export function selectMatchingItems(
  selection: MultiSelectionState,
  matchedEligibleIds: readonly string[],
  allEligibleIds: readonly string[]
): MultiSelectionState {
  if (matchedEligibleIds.length === 0) return selection;
  const current = new Set(resolveSelectedIds(selection, allEligibleIds));
  for (const id of matchedEligibleIds) {
    current.add(id);
  }
  return createCustomSelection(Array.from(current), allEligibleIds);
}

/**
 * Disables options known to be empty (count 0) and lists them last, keeping
 * the original order otherwise. Options with an unknown count stay selectable.
 */
export function moveEmptyOptionsLast(
  options: readonly MultiSelectOption[]
): MultiSelectOption[] {
  const filled = options.filter((o) => o.count !== 0);
  const empty = options
    .filter((o) => o.count === 0)
    .map((o) => ({ ...o, disabled: true }));
  return [...filled, ...empty];
}

export function groupAndFilterOptions(
  options: readonly MultiSelectOption[],
  query: string
): MultiSelectGroup[] {
  const q = query.trim().toLowerCase();
  const groupMap = new Map<string, MultiSelectGroup>();

  for (const opt of options) {
    const groupId = opt.groupId ?? "__default__";
    const groupLabel = opt.groupLabel ?? "";

    if (q) {
      const hay = `${opt.label} ${opt.meta ?? ""} ${groupLabel}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }

    let group = groupMap.get(groupId);
    if (!group) {
      group = {
        id: groupId,
        label: groupLabel,
        options: [],
        eligibleIds: [],
        totalCount: 0,
      };
      groupMap.set(groupId, group);
    }

    group.options.push(opt);
    if (!opt.disabled) {
      group.eligibleIds.push(opt.id);
    }
    group.totalCount += opt.count ?? 0;
  }

  return Array.from(groupMap.values());
}

export interface SelectionSummaryText {
  primary: string;
  badge: string;
  status: SelectionStatus;
}

export function formatSelectionSummary(params: {
  selection: MultiSelectionState;
  options: readonly MultiSelectOption[];
  allLabel: string;
  emptyLabel: string;
  singularNoun: string;
  pluralNoun: string;
}): SelectionSummaryText {
  const { selection, options, allLabel, emptyLabel, singularNoun, pluralNoun } =
    params;
  const eligible = options.filter((o) => !o.disabled);
  const eligibleIds = eligible.map((o) => o.id);
  const total = eligibleIds.length;
  const status = classifySelection(selection, eligibleIds);

  if (total === 0) {
    return {
      primary: emptyLabel,
      badge: `0 ${pluralNoun}`,
      status: "none",
    };
  }

  if (status === "all") {
    return {
      primary: allLabel,
      badge: `${total} of ${total} selected`,
      status: "all",
    };
  }

  const selectedIds = resolveSelectedIds(selection, eligibleIds);
  if (selectedIds.length === 0) {
    return {
      primary: emptyLabel,
      badge: `0 of ${total} selected`,
      status: "none",
    };
  }

  if (selectedIds.length === 1) {
    const only = eligible.find((o) => o.id === selectedIds[0]);
    return {
      primary: only ? only.label : `1 ${singularNoun} selected`,
      badge: `1 of ${total} selected`,
      status: "partial",
    };
  }

  return {
    primary: `${selectedIds.length} ${pluralNoun} selected`,
    badge: `${selectedIds.length} of ${total} selected`,
    status: "partial",
  };
}
