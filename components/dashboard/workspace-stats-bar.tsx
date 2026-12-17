"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import {
  FOLION_ICON_TONES,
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
      toneClass: FOLION_ICON_TONES.subjects,
      chipClass: "bg-brand-soft",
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
      toneClass: FOLION_ICON_TONES.reviewers,
      chipClass: "bg-indigo-500/10 dark:bg-indigo-400/15",
      desktopMeta: null,
      ariaLabel: `${reviewers} ${reviewers === 1 ? "reviewer" : "reviewers"} — open reviewers`,
    },
    {
      key: "questions",
      label: "Questions",
      count: questions,
      href: "/quiz",
      icon: QuestionsIcon,
      toneClass: FOLION_ICON_TONES.questions,
      chipClass: "bg-sky-500/10 dark:bg-sky-400/15",
      desktopMeta: null,
      ariaLabel: `${questions} ${questions === 1 ? "question" : "questions"} — open practice quiz`,
    },
  ] as const;

  return (
    <section
      aria-label="Workspace statistics"
      className={cn("grid grid-cols-3 gap-2 sm:gap-3", className)}
    >
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <Link
            key={item.key}
            href={item.href}
            prefetch={false}
            aria-label={item.ariaLabel}
            className={cn(
              "group flex min-h-[116px] min-w-0 flex-col justify-between gap-3 rounded-[18px] border border-border bg-card p-3 shadow-[0_1px_2px_rgba(17,17,24,0.04)] transition-[border-color,box-shadow,transform] duration-200 ease-out",
              "hover:border-border-strong hover:shadow-[0_6px_18px_-8px_rgba(17,17,24,0.18)] active:scale-[0.98] motion-reduce:transform-none",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              "dark:shadow-none dark:hover:shadow-none",
              "sm:rounded-[20px] sm:p-4 md:min-h-[128px] md:p-5"
            )}
          >
            <span
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 ease-out group-hover:scale-105 motion-reduce:transform-none md:h-10 md:w-10",
                item.chipClass
              )}
            >
              <Icon
                className={cn("h-5 w-5", item.toneClass)}
                aria-hidden="true"
              />
            </span>

            <span className="flex min-w-0 flex-col">
              <span className="text-[26px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-foreground min-[375px]:text-[28px] md:text-[32px]">
                {item.count}
              </span>
              <span className="mt-1.5 flex min-w-0 items-center gap-0.5 text-xs font-medium text-muted-foreground transition-colors duration-150 group-hover:text-foreground sm:text-[13px]">
                <span className="truncate">{item.label}</span>
                <ChevronRight
                  className="h-3.5 w-3.5 shrink-0 opacity-60 transition-transform duration-200 ease-out group-hover:translate-x-0.5 motion-reduce:transform-none"
                  aria-hidden="true"
                />
              </span>
              {item.desktopMeta ? (
                <span className="mt-1 hidden text-xs tabular-nums text-subtle-foreground md:block">
                  {item.desktopMeta}
                </span>
              ) : null}
            </span>
          </Link>
        );
      })}
    </section>
  );
}
