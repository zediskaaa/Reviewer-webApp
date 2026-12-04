"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";
import {
  FOLION_ICON_TONES,
  QuestionsIcon,
  ReviewersIcon,
  SearchIcon,
  SubjectsIcon,
  TopicIcon,
  type FolionIconComponent,
} from "@/components/icons/folion-icons";
import { useCatalog } from "@/components/providers/workspace-provider";
import {
  useAnimatedPresence,
  useFloatingDismiss,
} from "@/hooks/use-floating-dismiss";
import { searchStudyContent } from "@/lib/cache/repository";
import { startNavigationProgress } from "@/components/ui/navigation-progress";
import { MOTION_DURATIONS } from "@/lib/ui/motion";
import type { CatalogSearchResult } from "@/types/database";
import { cn } from "@/lib/utils";

const ENTITY_META: Record<
  CatalogSearchResult["entity_type"],
  { label: string; icon: FolionIconComponent; toneClass: string }
> = {
  subject: { label: "Subject", icon: SubjectsIcon, toneClass: FOLION_ICON_TONES.subjects },
  topic: { label: "Topic", icon: TopicIcon, toneClass: FOLION_ICON_TONES.subjects },
  reviewer: { label: "Reviewer", icon: ReviewersIcon, toneClass: FOLION_ICON_TONES.reviewers },
  question: { label: "Question", icon: QuestionsIcon, toneClass: FOLION_ICON_TONES.questions },
};

const SM_MEDIA_QUERY = "(min-width: 640px)";

function subscribeWidePlaceholder(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia(SM_MEDIA_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getWidePlaceholderSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(SM_MEDIA_QUERY).matches;
}

export function GlobalSearch({ className }: { className?: string }) {
  const router = useRouter();
  const { userId, catalog } = useCatalog();
  const isWideViewport = React.useSyncExternalStore(
    subscribeWidePlaceholder,
    getWidePlaceholderSnapshot,
    () => false
  );
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<CatalogSearchResult[]>([]);
  const [searching, setSearching] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(-1);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const showPopover = open && query.trim().length >= 2;

  useFloatingDismiss({
    open: showPopover,
    refs: [containerRef],
    onDismiss: (reason) => {
      setOpen(false);
      if (reason === "escape") {
        inputRef.current?.blur();
      }
    },
  });

  const popoverPresence = useAnimatedPresence(
    showPopover,
    MOTION_DURATIONS.dismissMs
  );

  React.useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const hits = await searchStudyContent(userId, trimmed, catalog);
        if (!cancelled) {
          setResults(hits);
          setActiveIndex(hits.length > 0 ? 0 : -1);
        }
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, catalog, userId]);

  const visibleResults = query.trim().length < 2 ? [] : results;

  const navigateToResult = React.useCallback(
    (item: CatalogSearchResult) => {
      setOpen(false);
      setQuery("");
      let targetHref = "/quiz";
      switch (item.entity_type) {
        case "subject":
          targetHref = `/subjects/${item.entity_id}`;
          break;
        case "topic":
          targetHref = `/subjects/${item.subject_id}?topic=${item.entity_id}`;
          break;
        case "reviewer":
          targetHref = `/reviewers/${item.entity_id}`;
          break;
        case "question":
          if (item.subject_id && item.topic_id) {
            targetHref = `/subjects/${item.subject_id}/topics/${item.topic_id}`;
          }
          break;
      }
      if (
        typeof window !== "undefined" &&
        `${window.location.pathname}${window.location.search}` !== targetHref
      ) {
        startNavigationProgress();
      }
      router.push(targetHref);
    },
    [router]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (!open || visibleResults.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % visibleResults.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        prev <= 0 ? visibleResults.length - 1 : prev - 1
      );
    } else if (
      e.key === "Enter" &&
      activeIndex >= 0 &&
      visibleResults[activeIndex]
    ) {
      e.preventDefault();
      navigateToResult(visibleResults[activeIndex]!);
    }
  };

  const placeholder = isWideViewport ? "Search your workspace..." : "Search...";

  return (
    <div ref={containerRef} className={cn("w-full min-w-0 lg:relative", className)}>
      <div className="relative flex w-full min-w-0 items-center">
        <SearchIcon
          className="pointer-events-none absolute left-3 sm:left-3.5 h-4 w-4 shrink-0 text-subtle-foreground"
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          type="search"
          size={1}
          role="combobox"
          aria-expanded={showPopover}
          aria-controls="global-search-results"
          aria-label="Search your subjects, topics, reviewers, and questions"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={cn(
            "h-10 min-[360px]:h-11 lg:h-10 w-full min-w-0 rounded-full border border-border bg-card pl-9 sm:pl-10 text-sm text-foreground placeholder:text-subtle-foreground transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:border-brand [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none [&::-webkit-search-results-button]:appearance-none [&::-webkit-search-results-decoration]:appearance-none",
            query ? "pr-9 sm:pr-10" : "pr-3 sm:pr-3.5 md:pr-16"
          )}
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setResults([]);
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="absolute right-1.5 sm:right-2 inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-surface-subtle hover:text-foreground cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : (
          <kbd
            aria-hidden="true"
            className="pointer-events-none absolute right-3 hidden md:inline-flex items-center rounded-full border border-border bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-subtle-foreground"
          >
            Ctrl K
          </kbd>
        )}
      </div>

      {popoverPresence.mounted ? (
        <div
          id="global-search-results"
          role="listbox"
          data-state={popoverPresence.state}
          className="folio-popover absolute inset-x-3 top-[calc(100%+4px)] z-50 overflow-hidden rounded-[20px] border border-border bg-popover p-2 shadow-xl ring-1 ring-black/5 dark:ring-white/5 sm:inset-x-6 sm:mx-auto sm:max-w-[640px] lg:inset-x-auto lg:right-0 lg:mx-0 lg:top-[calc(100%+8px)] lg:w-[max(100%,34rem)]"
        >
          {searching ? (
            <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Searching your materials...
            </div>
          ) : visibleResults.length === 0 ? (
            <div className="px-3 py-6 text-center text-sm text-muted-foreground">
              No matches for &ldquo;{query.trim()}&rdquo;.
            </div>
          ) : (
            <ul className="max-h-[min(65dvh,28rem)] space-y-1 overflow-y-auto overscroll-contain">
              {visibleResults.map((item, idx) => {
                const meta = ENTITY_META[item.entity_type];
                const Icon = meta.icon;
                const active = idx === activeIndex;
                return (
                  <li key={`${item.entity_type}:${item.entity_id}`}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => navigateToResult(item)}
                      className={cn(
                        "flex min-h-[48px] w-full items-start gap-3 rounded-[14px] px-3 py-2.5 text-left transition-colors cursor-pointer",
                        active ? "bg-surface-subtle" : "hover:bg-surface-subtle"
                      )}
                    >
                      <Icon
                        className={cn("mt-0.5 h-[18px] w-[18px] shrink-0", meta.toneClass)}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 break-words text-sm font-medium leading-snug text-foreground">
                          {item.title}
                        </span>
                        {item.subtitle ? (
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                            {item.subtitle}
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 shrink-0 rounded-full bg-surface-subtle border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                        {meta.label}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
