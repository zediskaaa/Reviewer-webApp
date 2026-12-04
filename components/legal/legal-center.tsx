"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ExternalLink,
  X,
} from "lucide-react";
import {
  LegalDocumentIcon,
  PrivacyDocIcon,
} from "@/components/icons/folion-icons";
import {
  LEGAL_DOCUMENTS,
  type LegalContentBlock,
  type LegalDocId,
  type LegalDocument,
} from "@/lib/legal/policies";
import { BrandMark } from "@/components/ui/brand-mark";
import { IconTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface LegalCenterViewProps {
  activeDoc: LegalDocId;
  onChangeDoc: (doc: LegalDocId) => void;
  /** Render mode: compact modal dialog vs. full standalone page */
  mode?: "dialog" | "page";
  /** Optional close handler (used in dialog mode) */
  onClose?: () => void;
  /** Optional right-side header slot (e.g. theme switcher on standalone page) */
  headerExtra?: React.ReactNode;
  /** Optional back link href (used in standalone page mode) */
  backHref?: string;
  backLabel?: string;
}

function renderInlineCode(text: string): React.ReactNode {
  const parts = text.split(/(`[^`]+`)/g);
  if (parts.length === 1) return text;
  return parts.map((part, idx) =>
    part.startsWith("`") && part.endsWith("`") ? (
      <code
        key={idx}
        className="rounded-md border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[12.5px] text-foreground"
      >
        {part.slice(1, -1)}
      </code>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

function PolicyBlock({ block }: { block: LegalContentBlock }) {
  switch (block.type) {
    case "paragraph":
      return (
        <p className="text-[14.5px] leading-[1.72] text-muted-foreground">
          {renderInlineCode(block.text)}
        </p>
      );
    case "subheading":
      return (
        <h3 className="pt-1 text-[15px] font-semibold tracking-[-0.01em] text-foreground">
          {block.text}
        </h3>
      );
    case "list":
      return (
        <ul className="space-y-2.5 pl-1">
          {block.items.map((item, idx) => (
            <li
              key={idx}
              className="flex items-start gap-2.5 text-[14.5px] leading-[1.68] text-muted-foreground"
            >
              <span
                aria-hidden="true"
                className="mt-[10px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand/75"
              />
              <span>
                {item.lead ? (
                  <strong className="font-medium text-foreground">
                    {item.lead}{" "}
                  </strong>
                ) : null}
                {renderInlineCode(item.text)}
              </span>
            </li>
          ))}
        </ul>
      );
    case "callout":
      return (
        <div
          className={cn(
            "rounded-[14px] border px-4 py-3.5 text-[13.5px] leading-[1.65]",
            block.tone === "notice"
              ? "border-brand/25 bg-brand-soft/35 text-foreground"
              : "border-border bg-surface-subtle text-muted-foreground"
          )}
        >
          {block.title ? (
            <p className="mb-1 text-xs font-semibold uppercase tracking-[0.06em] text-brand-text">
              {block.title}
            </p>
          ) : null}
          <p className="text-muted-foreground">{renderInlineCode(block.text)}</p>
        </div>
      );
    case "table": {
      const hasThirdCol = Boolean(block.headers[2]);
      return (
        <div className="overflow-x-auto rounded-[14px] border border-border">
          <table className="w-full min-w-[460px] border-collapse text-left text-[13px] leading-relaxed">
            <thead>
              <tr className="border-b border-border bg-surface-subtle/80">
                <th className="px-3.5 py-2.5 font-semibold text-foreground">
                  {block.headers[0]}
                </th>
                <th className="px-3.5 py-2.5 font-semibold text-foreground">
                  {block.headers[1]}
                </th>
                {hasThirdCol ? (
                  <th className="px-3.5 py-2.5 font-semibold text-foreground">
                    {block.headers[2]}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {block.rows.map((row, rIdx) => (
                <tr key={rIdx} className="align-top">
                  <td className="px-3.5 py-2.5 font-medium text-foreground">
                    {renderInlineCode(row[0])}
                  </td>
                  <td className="px-3.5 py-2.5 text-muted-foreground">
                    {renderInlineCode(row[1])}
                  </td>
                  {hasThirdCol ? (
                    <td className="px-3.5 py-2.5 text-muted-foreground">
                      {row[2] ? renderInlineCode(row[2]) : ""}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
  }
}

export function LegalCenterView({
  activeDoc,
  onChangeDoc,
  mode = "dialog",
  onClose,
  headerExtra,
  backHref,
  backLabel = "Back",
}: LegalCenterViewProps) {
  const doc: LegalDocument = LEGAL_DOCUMENTS[activeDoc];
  const sections = doc.sections;
  const totalSections = sections.length;

  const scrollContainerRef = React.useRef<HTMLDivElement>(null);
  const sectionRefs = React.useRef<Map<string, HTMLElement>>(new Map());
  const mobilePillRefs = React.useRef<Map<string, HTMLButtonElement>>(new Map());
  const isProgrammaticScrollRef = React.useRef(false);
  const scrollTimerRef = React.useRef<number | null>(null);

  const [scrollState, setScrollState] = React.useState<{
    docId: LegalDocId;
    sectionId: string;
    progress: number;
  }>(() => ({
    docId: activeDoc,
    sectionId: sections[0]?.id ?? "",
    progress: 0,
  }));

  const activeSectionId =
    scrollState.docId === activeDoc
      ? scrollState.sectionId
      : (sections[0]?.id ?? "");
  const readProgress = scrollState.docId === activeDoc ? scrollState.progress : 0;

  // Reset DOM scroll position when switching between Terms & Privacy
  React.useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: "auto" });
    }
  }, [activeDoc]);

  React.useEffect(() => {
    return () => {
      if (scrollTimerRef.current !== null) {
        window.clearTimeout(scrollTimerRef.current);
      }
    };
  }, []);

  // Keep mobile active pill visible in the horizontal pill strip
  React.useEffect(() => {
    const pill = mobilePillRefs.current.get(activeSectionId);
    if (pill && typeof pill.scrollIntoView === "function") {
      pill.scrollIntoView({
        behavior: "smooth",
        inline: "center",
        block: "nearest",
      });
    }
  }, [activeSectionId]);

  // Track scroll reading progress and active section highlight
  const handleScroll = React.useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const maxScroll = Math.max(
      1,
      container.scrollHeight - container.clientHeight
    );
    const pct = Math.min(
      100,
      Math.max(0, Math.round((container.scrollTop / maxScroll) * 100))
    );

    if (isProgrammaticScrollRef.current) {
      setScrollState((prev) => ({
        docId: activeDoc,
        sectionId: prev.docId === activeDoc ? prev.sectionId : (sections[0]?.id ?? ""),
        progress: pct,
      }));
      return;
    }

    // Near bottom -> highlight last section
    if (container.scrollTop + container.clientHeight >= container.scrollHeight - 28) {
      const last = sections[sections.length - 1];
      setScrollState({
        docId: activeDoc,
        sectionId: last?.id ?? sections[0]?.id ?? "",
        progress: pct,
      });
      return;
    }

    const threshold = container.scrollTop + 96;
    let currentId = sections[0]?.id ?? "";
    for (const sec of sections) {
      const el = sectionRefs.current.get(sec.id);
      if (el && el.offsetTop <= threshold) {
        currentId = sec.id;
      }
    }
    setScrollState({
      docId: activeDoc,
      sectionId: currentId,
      progress: pct,
    });
  }, [activeDoc, sections]);

  const jumpToSection = React.useCallback(
    (sectionId: string) => {
      const container = scrollContainerRef.current;
      const target = sectionRefs.current.get(sectionId);
      setScrollState((prev) => ({
        docId: activeDoc,
        sectionId,
        progress: prev.docId === activeDoc ? prev.progress : 0,
      }));
      if (!container || !target) return;

      isProgrammaticScrollRef.current = true;
      if (scrollTimerRef.current !== null) {
        window.clearTimeout(scrollTimerRef.current);
      }

      container.scrollTo({
        top: Math.max(0, target.offsetTop - 20),
        behavior: "smooth",
      });

      scrollTimerRef.current = window.setTimeout(() => {
        isProgrammaticScrollRef.current = false;
      }, 450);
    },
    [activeDoc]
  );

  const activeIndex = Math.max(
    0,
    sections.findIndex((s) => s.id === activeSectionId)
  );
  const prevSection = activeIndex > 0 ? sections[activeIndex - 1] : null;
  const nextSection =
    activeIndex < totalSections - 1 ? sections[activeIndex + 1] : null;

  const HeaderIcon = activeDoc === "terms" ? LegalDocumentIcon : PrivacyDocIcon;
  const fullPageHref = activeDoc === "terms" ? "/terms" : "/privacy";

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      onChangeDoc(activeDoc === "terms" ? "privacy" : "terms");
    }
  };

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden bg-card text-card-foreground",
        mode === "dialog"
          ? "h-full w-full"
          : "h-[calc(100dvh-1.75rem-var(--folion-safe-top)-var(--folion-safe-bottom))] w-full rounded-[22px] border border-border shadow-sm sm:h-[min(88dvh,860px)] sm:rounded-[24px] sm:shadow-lg"
      )}
    >
      {/* Top Header */}
      <div
        data-folion-nav-header={mode === "page" ? "true" : undefined}
        className={cn(
          "shrink-0 px-4 pt-4 pb-3 sm:px-6 sm:pt-5 sm:pb-3.5",
          mode === "page" && "relative"
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {mode === "page" && backHref ? (
              <Link
                href={backHref}
                prefetch={false}
                aria-label={backLabel}
                title={backLabel}
                className="inline-flex shrink-0 items-center rounded-xl transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <BrandMark size="sm" />
              </Link>
            ) : (
              <HeaderIcon
                className="h-7 w-7 shrink-0 text-brand-text"
                aria-hidden="true"
              />
            )}

            <div className="min-w-0">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-subtle-foreground">
                Legal Center
              </p>
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <h1 className="text-lg sm:text-[21px] font-semibold leading-tight tracking-[-0.02em] text-foreground">
                  Terms &amp; Privacy
                </h1>
                <span className="hidden sm:inline text-xs text-subtle-foreground tabular-nums">
                  v{doc.version} · Effective {doc.effectiveDate}
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {mode === "dialog" ? (
              <IconTooltip label="Open standalone page" side="bottom">
                <Link
                  href={fullPageHref}
                  prefetch={false}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open ${doc.shortTitle} in new tab`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </Link>
              </IconTooltip>
            ) : null}

            {headerExtra}

            {mode === "dialog" && onClose ? (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close legal center"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Segmented Document Switcher */}
        <div
          role="tablist"
          aria-label="Legal documents"
          className="mt-3.5 grid grid-cols-2 gap-1 rounded-[14px] border border-border bg-surface-subtle p-1"
        >
          {(["terms", "privacy"] as const).map((id) => {
            const item = LEGAL_DOCUMENTS[id];
            const selected = activeDoc === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                id={`legal-tab-${id}`}
                aria-selected={selected}
                aria-controls={`legal-panel-${id}`}
                tabIndex={selected ? 0 : -1}
                onKeyDown={handleTabKeyDown}
                onClick={() => onChangeDoc(id)}
                className={cn(
                  "min-h-[38px] rounded-[10px] px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                  selected
                    ? "bg-brand-soft text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {item.shortTitle}
              </button>
            );
          })}
        </div>
      </div>

      {/* Subtle Reading Progress Indicator */}
      <div
        role="progressbar"
        aria-label="Reading progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={readProgress}
        className="h-[2px] w-full shrink-0 bg-border/60"
      >
        <div
          className="h-full bg-brand transition-[width] duration-150 ease-out"
          style={{
            width: `${Math.max(readProgress, Math.round(((activeIndex + 1) / totalSections) * 100))}%`,
          }}
        />
      </div>

      {/* Mobile Horizontal Section Jump Bar */}
      <nav
        aria-label="Document sections"
        className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border bg-card px-4 py-2.5 md:hidden [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {sections.map((sec) => {
          const isActive = sec.id === activeSectionId;
          return (
            <button
              key={sec.id}
              ref={(el) => {
                if (el) mobilePillRefs.current.set(sec.id, el);
                else mobilePillRefs.current.delete(sec.id);
              }}
              type="button"
              onClick={() => jumpToSection(sec.id)}
              aria-current={isActive ? "location" : undefined}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isActive
                  ? "bg-brand-soft text-brand-text"
                  : "bg-surface-subtle text-muted-foreground hover:text-foreground"
              )}
            >
              <span className="tabular-nums opacity-70">{sec.number}</span>
              <span>{sec.shortTitle}</span>
            </button>
          );
        })}
      </nav>

      {/* Main Reading Split Pane */}
      <div
        id={`legal-panel-${activeDoc}`}
        role="tabpanel"
        aria-labelledby={`legal-tab-${activeDoc}`}
        className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)]"
      >
        {/* Desktop Interactive Table of Contents Sidebar */}
        <aside
          aria-label="Table of contents"
          className="hidden min-h-0 overflow-y-auto border-r border-border px-5 py-5 md:block"
        >
          <p className="mb-3 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-subtle-foreground">
            Contents
          </p>
          <ol className="space-y-0.5">
            {sections.map((sec) => {
              const isActive = sec.id === activeSectionId;
              return (
                <li key={sec.id}>
                  <button
                    type="button"
                    onClick={() => jumpToSection(sec.id)}
                    aria-current={isActive ? "location" : undefined}
                    className={cn(
                      "flex w-full items-center gap-2 border-l-2 py-1.5 pl-3 pr-2 text-left text-[13px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-r-md cursor-pointer",
                      isActive
                        ? "border-brand font-medium text-brand-text"
                        : "border-border/70 text-muted-foreground hover:border-border-strong hover:text-foreground"
                    )}
                  >
                    <span className="truncate">{sec.shortTitle}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </aside>

        {/* Scrollable Document Content Column */}
        <div className="flex min-h-0 min-w-0 flex-col">
          <div
            ref={scrollContainerRef}
            onScroll={handleScroll}
            tabIndex={0}
            aria-label={`${doc.title} document content`}
            className="relative min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-7 sm:py-6 focus-visible:outline-none"
          >
            {/* Compact document metadata & summary */}
            <div className="mb-7 max-w-[65ch] border-b border-border pb-5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-subtle-foreground tabular-nums">
                <span className="font-medium text-brand-text">
                  Version {doc.version}
                </span>
                <span aria-hidden="true">·</span>
                <span>Effective {doc.effectiveDate}</span>
                <span aria-hidden="true">·</span>
                <span>Last updated {doc.lastUpdated}</span>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                {doc.summary}
              </p>
            </div>

            {/* Numbered Sections */}
            <div className="max-w-[65ch] space-y-9 pb-6">
              {sections.map((sec, idx) => (
                <section
                  key={sec.id}
                  id={sec.id}
                  ref={(el) => {
                    if (el) sectionRefs.current.set(sec.id, el);
                    else sectionRefs.current.delete(sec.id);
                  }}
                  className={cn(
                    "scroll-mt-5 space-y-3.5",
                    idx > 0 && "border-t border-border/75 pt-8"
                  )}
                >
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-subtle-foreground tabular-nums">
                      Section {sec.number}
                    </p>
                    <h2 className="text-[19px] sm:text-[21px] font-semibold tracking-[-0.02em] text-foreground">
                      {sec.title}
                    </h2>
                  </div>

                  <div className="space-y-3">
                    {sec.blocks.map((block, bIdx) => (
                      <PolicyBlock key={bIdx} block={block} />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </div>

          {/* Refined Section Counter & Prev / Next Footer */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-card px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-7">
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium tabular-nums text-subtle-foreground">
                {String(activeIndex + 1).padStart(2, "0")} /{" "}
                {String(totalSections).padStart(2, "0")}
              </span>
              {prevSection ? (
                <button
                  type="button"
                  onClick={() => jumpToSection(prevSection.id)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-full px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Previous</span>
                </button>
              ) : null}
            </div>

            {nextSection ? (
              <button
                type="button"
                onClick={() => jumpToSection(nextSection.id)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-xs font-medium text-brand-text transition-colors hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <span>Next section</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const first = sections[0];
                    if (first) jumpToSection(first.id);
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-full px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Top</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeDoc(activeDoc === "terms" ? "privacy" : "terms")
                  }
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-xs font-medium text-brand-text transition-colors hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <span>
                    {activeDoc === "terms"
                      ? "Read Privacy Policy"
                      : "Read Terms & Conditions"}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
