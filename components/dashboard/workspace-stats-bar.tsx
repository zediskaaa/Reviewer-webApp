"use client";

import * as React from "react";
import Link from "next/link";
import {
  FOLION_ICON_BADGE_TONES,
  QuestionsIcon,
  ReviewersIcon,
  SubjectsIcon,
} from "@/components/icons/folion-icons";
import { cn } from "@/lib/utils";

interface WorkspaceStatsBarProps {
  subjects: number;
  topics: number;
  reviewers: number;
  questions: number;
  className?: string;
}

export function WorkspaceStatsBar({
  subjects,
  topics,
  reviewers,
  questions,
  className,
}: WorkspaceStatsBarProps) {
  const items = [
    {
      key: "subjects",
      label: "Subjects",
      count: subjects,
      href: "/subjects",
      icon: SubjectsIcon,
      mobileIconClass: "text-brand-text",
      badgeClass: FOLION_ICON_BADGE_TONES.subjects,
      desktopMeta:
        topics > 0
          ? `${topics} ${topics === 1 ? "topic" : "topics"}`
          : null,
      ariaLabel: `${subjects} ${subjects === 1 ? "subject" : "subjects"}${
        topics > 0 ? `, ${topics} ${topics === 1 ? "topic" : "topics"}` : ""
      } — open subjects`,
    },
    {
      key: "reviewers",
      label: "Reviewers",
      count: reviewers,
      href: "/reviewers",
      icon: ReviewersIcon,
      mobileIconClass: "text-indigo-600 dark:text-indigo-300",
      badgeClass: FOLION_ICON_BADGE_TONES.reviewers,
      desktopMeta: null,
      ariaLabel: `${reviewers} ${reviewers === 1 ? "reviewer" : "reviewers"} — open reviewers`,
    },
    {
      key: "questions",
      label: "Questions",
      count: questions,
      href: "/quiz",
      icon: QuestionsIcon,
      mobileIconClass: "text-sky-600 dark:text-sky-300",
      badgeClass: FOLION_ICON_BADGE_TONES.questions,
      desktopMeta: null,
      ariaLabel: `${questions} ${questions === 1 ? "question" : "questions"} — open practice quiz`,
    },
  ] as const;

  return (
    <section
      aria-label="Workspace statistics"
      className={cn(
        "overflow-hidden rounded-[20px] sm:rounded-[22px] border border-border bg-card",
        className
      )}
    >
      <div className="grid grid-cols-3">
        {items.map((item, idx) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.key}
              href={item.href}
              prefetch={false}
              aria-label={item.ariaLabel}
              className={cn(
                "group relative flex min-w-0 flex-col items-center justify-center gap-1.5 px-2 py-4 text-center transition-colors duration-150 hover:bg-surface-subtle/75 active:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring min-h-[100px]",
                "md:min-h-[92px] md:flex-row md:items-center md:justify-between md:gap-4 md:px-6 md:py-5 md:text-left",
                idx > 0 &&
                  "before:pointer-events-none before:absolute before:left-0 before:top-1/2 before:h-10 md:before:h-11 before:w-px before:-translate-y-1/2 before:bg-border/90"
              )}
            >
              {/* Mobile icon (centered above numeral) */}
              <Icon
                className={cn(
                  "h-5 w-5 shrink-0 transition-transform duration-150 group-hover:scale-105 group-active:scale-95 motion-reduce:transform-none md:hidden",
                  item.mobileIconClass
                )}
                aria-hidden="true"
              />

              {/* Numeral + Label (stacked cleanly on mobile; horizontal lead on tablet/desktop) */}
              <div className="flex min-w-0 flex-col items-center md:items-start">
                <span className="hidden md:block text-xs font-medium text-muted-foreground">
                  {item.label}
                </span>

                <span className="text-[26px] min-[375px]:text-[28px] md:mt-1.5 md:text-[30px] lg:text-[32px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-foreground">
                  {item.count}
                </span>

                <span className="mt-1 md:hidden max-w-full truncate text-[11px] min-[375px]:text-xs font-medium text-muted-foreground">
                  {item.label}
                </span>

                {item.desktopMeta ? (
                  <span className="hidden md:block mt-1.5 text-xs text-subtle-foreground tabular-nums">
                    {item.desktopMeta}
                  </span>
                ) : null}
              </div>

              {/* Tablet / Desktop soft feature icon badge */}
              <span
                aria-hidden="true"
                className={cn(
                  "hidden md:flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl transition-transform duration-200 ease-out group-hover:scale-[1.04] group-active:scale-95 motion-reduce:transform-none",
                  item.badgeClass
                )}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
