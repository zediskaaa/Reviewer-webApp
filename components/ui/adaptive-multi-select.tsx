"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { Check, ChevronDown, ChevronRight, Minus, X } from "lucide-react";
import { SearchIcon } from "@/components/icons/folion-icons";
import { useBackNavigationLayer } from "@/hooks/use-back-navigation-layer";
import { useSheetDragDismiss } from "@/hooks/use-sheet-drag-dismiss";
import { useSuppressFloatingDock } from "@/components/providers/workspace-provider";
import { notifyFloatingLayerOpened } from "@/lib/ui/floating-dismiss";
import {
  clearAllItems,
  formatSelectionSummary,
  getGroupSelectionState,
  groupAndFilterOptions,
  resolveSelectedIds,
  selectAllItems,
  selectMatchingItems,
  toggleGroupInSelection,
  toggleItemInSelection,
  type MultiSelectOption,
  type MultiSelectionState,
} from "@/lib/ui/multi-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ModalActionFooter } from "@/components/ui/modal-action-footer";
import { cn } from "@/lib/utils";

export interface AdaptiveMultiSelectProps {
  /** Field label rendered above the compact trigger row (optional for compact toolbar triggers). */
  label?: string;
  /** Accessible dialog/sheet title when expanded. */
  sheetTitle: string;
  /** Available options (pass `groupId` & `groupLabel` to group by Subject). */
  options: readonly MultiSelectOption[];
  /** Current confirmed selection state. */
  value: MultiSelectionState;
  /** Committed ONLY when the user presses "Apply selection". */
  onApply: (next: MultiSelectionState) => void;
  /** Label shown in collapsed state when all eligible items are selected (e.g., "All topics"). */
  allLabel: string;
  /** Label shown when 0 items are selected (e.g., "Select topics"). */
  emptyLabel: string;
  singularNoun: string;
  pluralNoun: string;
  /** Optional suffix for summed item counts (e.g., "available questions"). */
  countUnitLabel?: string;
  /** Optional custom secondary line for the collapsed trigger. */
  subtitle?: string;
  /** Optional borderless duotone icon rendered inside the collapsed trigger. */
  icon?: React.ComponentType<{ className?: string }>;
  /** Trigger visual style: "field" stacked box, "pill" toolbar chip, or "row" compact Settings row. */
  variant?: "field" | "pill" | "row";
  /** Optional custom value text shown on the right side of the "row" trigger. */
  rowValueText?: string;
  /** Optional subtle caption shown under the label on the "row" trigger. */
  rowHint?: string;
  /** Hide the local search box for very small static lists (e.g. 6 question types). */
  searchable?: boolean;
  /** Placeholder text for the local client-side search input. */
  searchPlaceholder?: string;
  /** Whether to display subject group headers (default: auto when > 1 named group exists). */
  grouped?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

/**
 * Reusable, mobile-first adaptive multi-select component:
 * - Mobile (< 768px): native-feeling bottom sheet with grab handle, dynamic
 *   viewport height (`dvh`), safe-area insets, Android Back dismissal, and
 *   automatic floating-dock suppression.
 * - Tablet / Desktop (>= 768px): compact floating panel with sticky header,
 *   internally scrollable list, and sticky Cancel / Apply footer.
 *
 * 100% client-side search, collapsible subject groups with tri-state group
 * checkboxes, draft buffering (Cancel preserves confirmed selection), and
 * zero network requests while interacting.
 */
export function AdaptiveMultiSelect({
  label,
  sheetTitle,
  options,
  value,
  onApply,
  allLabel,
  emptyLabel,
  singularNoun,
  pluralNoun,
  countUnitLabel,
  subtitle,
  icon: LeadingIcon,
  variant = "field",
  rowValueText,
  rowHint,
  searchable = true,
  searchPlaceholder = "Search...",
  grouped,
  disabled = false,
  ariaLabel,
  className,
}: AdaptiveMultiSelectProps) {
  const triggerId = React.useId();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [draft, setDraft] = React.useState<MultiSelectionState>(value);
  const [collapsedGroups, setCollapsedGroups] = React.useState<
    Record<string, boolean>
  >({});

  useSuppressFloatingDock(open);

  React.useEffect(() => {
    if (open) {
      notifyFloatingLayerOpened(triggerId);
    }
  }, [open, triggerId]);

  const handleCloseCancel = React.useCallback(() => {
    setOpen(false);
    setQuery("");
    setDraft(value);
  }, [value]);

  useBackNavigationLayer(open, handleCloseCancel);

  const { sheetRef, overlayRef, isDragging, handleProps } = useSheetDragDismiss({
    open,
    onDismiss: handleCloseCancel,
  });

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setDraft(value);
      setQuery("");
      setOpen(true);
    } else {
      handleCloseCancel();
    }
  };

  const eligibleOptions = React.useMemo(
    () => options.filter((o) => !o.disabled),
    [options]
  );
  const eligibleIds = React.useMemo(
    () => eligibleOptions.map((o) => o.id),
    [eligibleOptions]
  );

  const confirmedSummary = React.useMemo(
    () =>
      formatSelectionSummary({
        selection: value,
        options,
        allLabel,
        emptyLabel,
        singularNoun,
        pluralNoun,
      }),
    [value, options, allLabel, emptyLabel, singularNoun, pluralNoun]
  );

  const filteredGroups = React.useMemo(
    () => groupAndFilterOptions(options, query),
    [options, query]
  );

  const showGroupHeaders = React.useMemo(() => {
    if (grouped !== undefined) return grouped;
    const namedGroups = new Set(
      options.map((o) => o.groupId).filter((g): g is string => Boolean(g))
    );
    return namedGroups.size > 1;
  }, [grouped, options]);

  const matchedEligibleIds = React.useMemo(
    () => filteredGroups.flatMap((g) => g.eligibleIds),
    [filteredGroups]
  );

  const draftSelectedIds = React.useMemo(
    () => resolveSelectedIds(draft, eligibleIds),
    [draft, eligibleIds]
  );
  const draftSelectedSet = React.useMemo(
    () => new Set(draftSelectedIds),
    [draftSelectedIds]
  );

  const draftQuestionSum = React.useMemo(() => {
    if (!countUnitLabel) return null;
    let total = 0;
    for (const opt of eligibleOptions) {
      if (draftSelectedSet.has(opt.id)) {
        total += opt.count ?? 0;
      }
    }
    return total;
  }, [countUnitLabel, eligibleOptions, draftSelectedSet]);

  const confirmedQuestionSum = React.useMemo(() => {
    if (!countUnitLabel) return null;
    const confirmedSet = new Set(resolveSelectedIds(value, eligibleIds));
    let total = 0;
    for (const opt of eligibleOptions) {
      if (confirmedSet.has(opt.id)) {
        total += opt.count ?? 0;
      }
    }
    return total;
  }, [countUnitLabel, eligibleOptions, value, eligibleIds]);

  const toggleGroupCollapse = (groupId: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const handleApply = () => {
    onApply(draft);
    setOpen(false);
    setQuery("");
  };

  const isSearching = query.trim().length > 0;
  const isTriggerDisabled = disabled || options.length === 0;
  const resolvedSubtitle =
    subtitle ??
    (confirmedQuestionSum !== null && countUnitLabel
      ? `${confirmedQuestionSum} ${countUnitLabel}`
      : undefined);

  return (
    <div className={cn(variant === "field" ? "space-y-2" : "", className)}>
      {variant === "field" && label ? (
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={triggerId}
            className="text-sm font-medium leading-none text-foreground"
          >
            {label}
          </label>
          <span
            className={cn(
              "text-xs tabular-nums",
              confirmedSummary.status === "none"
                ? "text-destructive-text font-medium"
                : "text-muted-foreground"
            )}
          >
            {confirmedSummary.badge}
          </span>
        </div>
      ) : null}

      <DialogPrimitive.Root open={open} onOpenChange={handleOpenChange}>
        <DialogPrimitive.Trigger asChild>
          {variant === "row" ? (
            <button
              id={triggerId}
              type="button"
              disabled={isTriggerDisabled}
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-label={ariaLabel ?? label ?? sheetTitle}
              className={cn(
                "group flex w-full min-h-[54px] items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5",
                isTriggerDisabled
                  ? "opacity-45 cursor-not-allowed"
                  : "cursor-pointer hover:bg-surface-subtle/55 active:bg-surface-subtle/80"
              )}
            >
              <span className="flex min-w-0 items-center gap-3">
                {LeadingIcon ? (
                  <LeadingIcon className="h-[18px] w-[18px] shrink-0 text-brand-text" />
                ) : null}
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-foreground">
                    {label ?? sheetTitle}
                  </span>
                  {rowHint ? (
                    <span className="mt-0.5 block truncate text-xs text-subtle-foreground tabular-nums">
                      {rowHint}
                    </span>
                  ) : null}
                </span>
              </span>

              <span className="flex max-w-[54%] shrink-0 items-center gap-1.5">
                <span
                  className={cn(
                    "truncate text-[13px] tabular-nums",
                    confirmedSummary.status === "none"
                      ? "font-medium text-destructive-text"
                      : confirmedSummary.status === "partial"
                        ? "font-medium text-brand-text"
                        : cn(
                            "text-muted-foreground transition-colors",
                            !isTriggerDisabled && "group-hover:text-foreground"
                          )
                  )}
                >
                  {rowValueText ?? confirmedSummary.primary}
                </span>
                <ChevronRight
                  className={cn(
                    "h-4 w-4 shrink-0 text-subtle-foreground transition-transform duration-150",
                    !isTriggerDisabled &&
                      "group-hover:translate-x-0.5 group-hover:text-foreground"
                  )}
                  aria-hidden="true"
                />
              </span>
            </button>
          ) : variant === "pill" ? (
            <button
              id={triggerId}
              type="button"
              disabled={isTriggerDisabled}
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-label={ariaLabel}
              className={cn(
                "inline-flex h-10 sm:h-9 w-full min-w-0 items-center justify-between gap-2 rounded-full border px-3.5 text-xs sm:text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isTriggerDisabled
                  ? "opacity-45 cursor-not-allowed"
                  : "cursor-pointer",
                confirmedSummary.status === "none"
                  ? "border-destructive/45 bg-destructive-soft/30 text-destructive-text font-medium"
                  : confirmedSummary.status === "partial"
                    ? "border-brand/60 bg-brand-soft/45 text-brand-text font-medium"
                    : cn(
                        "border-border bg-card text-foreground",
                        !isTriggerDisabled && "hover:border-border-strong"
                      )
              )}
            >
              <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                {LeadingIcon ? (
                  <LeadingIcon className="h-3.5 w-3.5 shrink-0 text-brand-text" />
                ) : null}
                <span className="truncate">{confirmedSummary.primary}</span>
              </span>
              <ChevronDown
                className="h-3.5 w-3.5 shrink-0 opacity-65"
                aria-hidden="true"
              />
            </button>
          ) : (
            <button
              id={triggerId}
              type="button"
              disabled={isTriggerDisabled}
              aria-haspopup="dialog"
              aria-expanded={open}
              className={cn(
                "group flex w-full min-h-[54px] items-center justify-between gap-3 rounded-[16px] border px-4 py-2.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isTriggerDisabled
                  ? "opacity-45 cursor-not-allowed"
                  : "cursor-pointer",
                confirmedSummary.status === "none"
                  ? cn(
                      "border-destructive/40 bg-destructive-soft/25",
                      !isTriggerDisabled && "hover:border-destructive/60"
                    )
                  : confirmedSummary.status === "partial"
                    ? cn(
                        "border-brand/50 bg-brand-soft/25",
                        !isTriggerDisabled && "hover:border-brand/75"
                      )
                    : cn(
                        "border-border bg-surface-subtle/50",
                        !isTriggerDisabled &&
                          "hover:border-border-strong hover:bg-surface-subtle/80"
                      )
              )}
            >
              <div className="flex min-w-0 items-center gap-3">
                {LeadingIcon ? (
                  <LeadingIcon className="h-[18px] w-[18px] shrink-0 text-brand-text" />
                ) : null}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {confirmedSummary.primary}
                  </p>
                  {resolvedSubtitle ? (
                    <p className="mt-0.5 truncate text-xs text-muted-foreground tabular-nums">
                      {resolvedSubtitle}
                    </p>
                  ) : null}
                </div>
              </div>

              <ChevronDown
                className={cn(
                  "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150",
                  !isTriggerDisabled && "group-hover:text-foreground"
                )}
                aria-hidden="true"
              />
            </button>
          )}
        </DialogPrimitive.Trigger>

        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay
            ref={overlayRef}
            className="folio-sheet-overlay fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]"
          />

          <DialogPrimitive.Content
            ref={sheetRef}
            aria-describedby={undefined}
            className="folio-adaptive-sheet fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-[24px] border-t border-border bg-card text-card-foreground shadow-2xl md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:max-h-[min(78dvh,620px)] md:w-[min(92vw,520px)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[22px] md:border"
          >
            {/* Mobile Interactive Grab Handle (hold & drag down to dismiss) */}
            <div
              data-sheet-handle="true"
              aria-hidden="true"
              {...handleProps}
              className="flex w-full shrink-0 cursor-grab touch-none select-none items-center justify-center pt-3 pb-1.5 active:cursor-grabbing md:hidden"
            >
              <span
                className={cn(
                  "h-1.5 rounded-full transition-[width,background-color] duration-150",
                  isDragging ? "w-12 bg-brand/70" : "w-10 bg-border-strong/75"
                )}
              />
            </div>

            {/* Sticky Header: Title + Close + Local Search + Bulk Actions */}
            <div className="shrink-0 space-y-3 border-b border-border px-4 pt-1.5 pb-3.5 sm:px-5 sm:pt-4">
              <div
                {...handleProps}
                className="flex items-center justify-between gap-2 touch-none md:touch-auto"
              >
                <DialogPrimitive.Title className="text-base font-semibold tracking-tight text-foreground">
                  {sheetTitle}
                </DialogPrimitive.Title>
                <button
                  type="button"
                  onClick={handleCloseCancel}
                  aria-label="Close selector"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Client-side Search Input */}
              {searchable ? (
                <div className="relative">
                  <SearchIcon
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={searchPlaceholder}
                    aria-label={searchPlaceholder}
                    className="h-10 rounded-full pl-9 pr-9 text-sm"
                  />
                  {query ? (
                    <button
                      type="button"
                      onClick={() => setQuery("")}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-surface-subtle hover:text-foreground cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              ) : null}

              {/* Explicit Bulk Actions (Select all applies to full eligible pool) */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={eligibleIds.length === 0}
                    onClick={() => setDraft(selectAllItems())}
                    className="inline-flex min-h-[32px] items-center rounded-full border border-border bg-surface-subtle px-3 text-xs font-medium text-foreground transition-colors enabled:hover:border-border-strong enabled:hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    Select all ({eligibleIds.length})
                  </button>

                  <button
                    type="button"
                    disabled={draftSelectedIds.length === 0}
                    onClick={() => setDraft(clearAllItems())}
                    className="inline-flex min-h-[32px] items-center rounded-full border border-border bg-transparent px-3 text-xs font-medium text-muted-foreground transition-colors enabled:hover:border-border-strong enabled:hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    Clear all
                  </button>

                  {isSearching && matchedEligibleIds.length > 0 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) =>
                          selectMatchingItems(
                            prev,
                            matchedEligibleIds,
                            eligibleIds
                          )
                        )
                      }
                      className="inline-flex min-h-[32px] items-center rounded-full border border-brand/50 bg-brand-soft/60 px-3 text-xs font-medium text-brand-text transition-colors hover:bg-brand-soft cursor-pointer"
                    >
                      Select matches ({matchedEligibleIds.length})
                    </button>
                  ) : null}
                </div>

                <span className="text-xs text-muted-foreground tabular-nums">
                  {draftSelectedIds.length} of {eligibleIds.length}
                </span>
              </div>
            </div>

            {/* Internally Scrollable List Area (Bounded height, overscroll contained) */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2.5 sm:px-4">
              {filteredGroups.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-sm font-medium text-foreground">
                    No matching {pluralNoun}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Try a different keyword or clear your search.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredGroups.map((group) => {
                    const groupState = getGroupSelectionState(
                      draft,
                      group.eligibleIds
                    );
                    const isCollapsed =
                      !isSearching && Boolean(collapsedGroups[group.id]);
                    const selectedInGroup = group.eligibleIds.filter((id) =>
                      draftSelectedSet.has(id)
                    ).length;

                    return (
                      <div
                        key={group.id}
                        className={cn(
                          showGroupHeaders &&
                            "rounded-[16px] border border-border/80 bg-surface-subtle/35 overflow-hidden"
                        )}
                      >
                        {showGroupHeaders && group.label ? (
                          <div className="flex items-center justify-between gap-2 px-3 py-2.5 bg-surface-subtle/65">
                            <div className="flex min-w-0 flex-1 items-center gap-2">
                              <button
                                type="button"
                                disabled={group.eligibleIds.length === 0}
                                onClick={() =>
                                  setDraft((prev) =>
                                    toggleGroupInSelection(
                                      prev,
                                      group.eligibleIds,
                                      eligibleIds
                                    )
                                  )
                                }
                                aria-label={
                                  groupState === "all"
                                    ? `Deselect all in ${group.label}`
                                    : `Select all in ${group.label}`
                                }
                                className={cn(
                                  "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border transition-colors cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                  groupState === "all" ||
                                    groupState === "partial"
                                    ? "border-brand bg-brand text-white"
                                    : "border-border-strong bg-card"
                                )}
                              >
                                {groupState === "all" ? (
                                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : groupState === "partial" ? (
                                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : null}
                              </button>

                              <button
                                type="button"
                                onClick={() => toggleGroupCollapse(group.id)}
                                aria-expanded={!isCollapsed}
                                className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                              >
                                <span className="truncate text-xs font-semibold text-foreground">
                                  {group.label}
                                </span>
                                <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums">
                                  <span>
                                    {selectedInGroup}/{group.eligibleIds.length}
                                  </span>
                                  {isCollapsed ? (
                                    <ChevronRight
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <ChevronDown
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  )}
                                </span>
                              </button>
                            </div>
                          </div>
                        ) : null}

                        {!isCollapsed ? (
                          <ul
                            className={cn(
                              "divide-y divide-border/50",
                              showGroupHeaders ? "px-1.5 py-1" : "space-y-1 divide-y-0"
                            )}
                          >
                            {group.options.map((opt) => {
                              const checked =
                                !opt.disabled && draftSelectedSet.has(opt.id);
                              return (
                                <li key={opt.id}>
                                  <button
                                    type="button"
                                    disabled={opt.disabled}
                                    role="checkbox"
                                    aria-checked={checked}
                                    onClick={() =>
                                      setDraft((prev) =>
                                        toggleItemInSelection(
                                          prev,
                                          opt.id,
                                          eligibleIds
                                        )
                                      )
                                    }
                                    className={cn(
                                      "flex w-full min-h-[44px] items-center justify-between gap-3 rounded-[12px] px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                      opt.disabled
                                        ? "opacity-45 cursor-not-allowed text-foreground"
                                        : checked
                                          ? "cursor-pointer bg-brand-soft/45 text-foreground"
                                          : "cursor-pointer hover:bg-surface-subtle/80 text-foreground"
                                    )}
                                  >
                                    <span className="flex min-w-0 items-center gap-2.5">
                                      <span
                                        aria-hidden="true"
                                        className={cn(
                                          "inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border transition-colors",
                                          checked
                                            ? "border-brand bg-brand text-white"
                                            : "border-border-strong bg-card"
                                        )}
                                      >
                                        {checked ? (
                                          <Check className="h-3 w-3" />
                                        ) : null}
                                      </span>
                                      <span className="min-w-0">
                                        <span className="block truncate text-sm font-medium leading-snug">
                                          {opt.label}
                                        </span>
                                        {opt.meta && !showGroupHeaders ? (
                                          <span className="block truncate text-[11px] text-muted-foreground">
                                            {opt.meta}
                                          </span>
                                        ) : null}
                                      </span>
                                    </span>

                                    {opt.count !== undefined ? (
                                      <span className="shrink-0 rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                                        {opt.count}
                                      </span>
                                    ) : null}
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Sticky Footer: Selection Summary + Cancel + Apply Selection */}
            <div className="shrink-0 border-t border-border bg-card/95 px-4 pt-3 pb-[calc(0.85rem+env(safe-area-inset-bottom,0px))] sm:px-5 sm:pb-4">
              <ModalActionFooter
                meta={
                  <p className="text-xs text-muted-foreground tabular-nums">
                    <span className="font-semibold text-foreground">
                      {draftSelectedIds.length}
                    </span>{" "}
                    {draftSelectedIds.length === 1 ? singularNoun : pluralNoun}
                    {draftQuestionSum !== null ? (
                      <>
                        {" "}
                        ·{" "}
                        <span className="font-semibold text-brand-text">
                          {draftQuestionSum}
                        </span>{" "}
                        {draftQuestionSum === 1 ? "question" : "questions"}
                      </>
                    ) : null}
                  </p>
                }
              >
                <Button
                  type="button"
                  variant="cancel"
                  onClick={handleCloseCancel}
                >
                  Cancel
                </Button>
                <Button type="button" onClick={handleApply}>
                  Apply selection
                </Button>
              </ModalActionFooter>
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </div>
  );
}
