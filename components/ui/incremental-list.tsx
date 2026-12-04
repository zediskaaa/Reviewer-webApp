"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Pure slice pagination helper for client-side incremental loading of large
 * management collections (subjects, topics, reviewers, questions, mistakes, bookmarks).
 */
export function computeIncrementalSlice<T>(
  items: readonly T[],
  visibleCount: number
): {
  visibleItems: T[];
  totalCount: number;
  remainingCount: number;
  hasMore: boolean;
} {
  const totalCount = items.length;
  const safeVisible = Math.max(0, Math.min(totalCount, Math.floor(visibleCount)));
  return {
    visibleItems: items.slice(0, safeVisible),
    totalCount,
    remainingCount: Math.max(0, totalCount - safeVisible),
    hasMore: safeVisible < totalCount,
  };
}

export function useIncrementalList<T>(
  items: readonly T[],
  options: {
    pageSize?: number;
    resetKey?: string;
  } = {}
) {
  const pageSize = options.pageSize ?? 24;
  const resetKey = options.resetKey ?? "";

  const [state, setState] = React.useState<{ key: string; limit: number }>({
    key: resetKey,
    limit: pageSize,
  });

  const effectiveLimit = state.key === resetKey ? state.limit : pageSize;

  const slice = React.useMemo(
    () => computeIncrementalSlice(items, effectiveLimit),
    [items, effectiveLimit]
  );

  const showMore = React.useCallback(() => {
    setState((prev) => ({
      key: resetKey,
      limit: (prev.key === resetKey ? prev.limit : pageSize) + pageSize,
    }));
  }, [resetKey, pageSize]);

  const showAll = React.useCallback(() => {
    setState({ key: resetKey, limit: items.length });
  }, [resetKey, items.length]);

  return {
    ...slice,
    pageSize,
    showMore,
    showAll,
  };
}

export interface IncrementalListFooterProps {
  visibleCount: number;
  totalCount: number;
  remainingCount: number;
  pageSize: number;
  itemLabel: string;
  onShowMore: () => void;
  onShowAll: () => void;
  className?: string;
}

export function IncrementalListFooter({
  visibleCount,
  totalCount,
  remainingCount,
  pageSize,
  itemLabel,
  onShowMore,
  onShowAll,
  className,
}: IncrementalListFooterProps) {
  if (remainingCount <= 0) return null;

  const nextStep = Math.min(pageSize, remainingCount);

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-between gap-2.5 rounded-[18px] border border-border bg-card/75 px-4 py-3 sm:flex-row",
        className
      )}
    >
      <p className="text-xs text-muted-foreground tabular-nums">
        Showing{" "}
        <span className="font-semibold text-foreground">{visibleCount}</span> of{" "}
        <span className="font-semibold text-foreground">{totalCount}</span>{" "}
        {itemLabel}
      </p>

      <div className="flex w-full items-center gap-2 sm:w-auto">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onShowMore}
          className="h-9 flex-1 sm:flex-none rounded-full px-4 text-xs"
        >
          Show {nextStep} more
        </Button>
        {remainingCount > pageSize ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onShowAll}
            className="h-9 rounded-full px-3 text-xs text-muted-foreground hover:text-foreground"
          >
            Show all
          </Button>
        ) : null}
      </div>
    </div>
  );
}
