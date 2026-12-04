"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Pencil, Trash2 } from "lucide-react";
import {
  PracticeQuizIcon,
  QuestionsIcon,
  ReviewersIcon,
  SubjectsIcon,
} from "@/components/icons/folion-icons";
import { useResolvedStudyImage } from "@/hooks/use-resolved-study-image";
import { SUBJECT_COVER_GRADIENT } from "@/components/subjects/subject-cover-field";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export interface SubjectCardItem {
  id: string;
  name: string;
  description: string | null;
  cover_image_id: string | null;
  cover_position_x: number;
  cover_position_y: number;
}

interface SubjectCardProps {
  userId: string;
  subject: SubjectCardItem;
  topics: Array<{ id: string; name: string }>;
  reviewerCount: number;
  questionCount: number;
  accentTintClass: string;
  onEdit: () => void;
  onDelete: () => void;
}

export function SubjectCard({
  userId,
  subject,
  topics,
  reviewerCount,
  questionCount,
  accentTintClass,
  onEdit,
  onDelete,
}: SubjectCardProps) {
  const resolvedCover = useResolvedStudyImage(userId, subject.cover_image_id);
  const [loadedUrl, setLoadedUrl] = React.useState<string | null>(null);

  const coverUrl = resolvedCover?.url ?? null;
  const hasCover = Boolean(subject.cover_image_id && coverUrl);
  const isImageReady = Boolean(coverUrl && loadedUrl === coverUrl);

  return (
    <Card
      className={cn(
        "group relative isolate flex flex-col justify-between overflow-hidden cursor-pointer transition-[border-color,background-color,box-shadow] duration-200 has-[a.card-stretch-link:focus-visible]:ring-2 has-[a.card-stretch-link:focus-visible]:ring-ring",
        hasCover
          ? "border-black/10 dark:border-white/12 bg-[#121218] hover:border-black/20 dark:hover:border-white/25"
          : "hover:border-border-strong hover:bg-surface-subtle/35"
      )}
    >
      {/* Full-bleed background cover image + refined bottom-darkening gradient */}
      {hasCover && coverUrl ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={coverUrl}
            alt=""
            decoding="async"
            onLoad={() => setLoadedUrl(coverUrl)}
            style={{
              objectPosition: `${subject.cover_position_x}% ${subject.cover_position_y}%`,
            }}
            className={cn(
              "h-full w-full object-cover transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none group-hover:scale-[1.03] motion-reduce:group-hover:scale-100",
              isImageReady ? "opacity-100" : "opacity-0"
            )}
          />
          <div
            style={{ background: SUBJECT_COVER_GRADIENT }}
            className="absolute inset-0 transition-opacity duration-300"
          />
        </div>
      ) : null}

      <CardHeader className="pb-3">
        <div className="mb-3 flex items-center justify-between gap-2">
          <span
            className={cn(
              "flex h-10 w-10 items-center justify-center rounded-2xl transition-colors",
              hasCover
                ? "border border-white/15 bg-brand/55 text-white backdrop-blur-md"
                : accentTintClass
            )}
          >
            <SubjectsIcon className="h-[22px] w-[22px]" aria-hidden="true" />
          </span>

          <div className="flex items-center gap-1">
            <Badge
              variant="default"
              className={cn(
                "mr-1 tabular-nums",
                hasCover &&
                  "border border-white/15 bg-black/55 text-white/95 backdrop-blur-md"
              )}
            >
              {topics.length} {topics.length === 1 ? "topic" : "topics"}
            </Badge>
            <IconTooltip label="Edit subject">
              <Button
                variant="ghost"
                size="iconSm"
                className={cn(
                  "relative z-10",
                  hasCover &&
                    "bg-black/30 text-white/90 backdrop-blur-sm hover:bg-black/55 hover:text-white"
                )}
                aria-label={`Edit ${subject.name}`}
                onClick={onEdit}
              >
                <Pencil
                  className={cn(
                    "h-3.5 w-3.5",
                    hasCover ? "text-current" : "text-muted-foreground"
                  )}
                  aria-hidden="true"
                />
              </Button>
            </IconTooltip>
            <IconTooltip label="Delete subject">
              <Button
                variant="ghost"
                size="iconSm"
                className={cn(
                  "relative z-10",
                  hasCover
                    ? "bg-black/30 text-rose-300 backdrop-blur-sm hover:bg-rose-500/30 hover:text-rose-200"
                    : "text-destructive-text hover:bg-destructive-soft hover:text-destructive-text"
                )}
                aria-label={`Delete ${subject.name}`}
                onClick={onDelete}
              >
                <Trash2
                  className="h-3.5 w-3.5 text-current"
                  aria-hidden="true"
                />
              </Button>
            </IconTooltip>
          </div>
        </div>

        <CardTitle
          className={cn(
            "text-lg font-semibold leading-snug",
            hasCover && "text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)]"
          )}
        >
          <Link
            href={`/subjects/${subject.id}`}
            prefetch={false}
            className={cn(
              "card-stretch-link line-clamp-2 transition-colors focus-visible:outline-none after:absolute after:inset-0 after:z-0 after:rounded-[22px] after:content-['']",
              hasCover
                ? "text-white group-hover:text-white/90"
                : "group-hover:text-brand-text"
            )}
          >
            {subject.name}
          </Link>
        </CardTitle>
        {subject.description ? (
          <p
            className={cn(
              "mt-1 line-clamp-2 text-sm leading-relaxed",
              hasCover
                ? "text-white/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
                : "text-muted-foreground"
            )}
          >
            {subject.description}
          </p>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-4">
        {topics.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {topics.slice(0, 3).map((topic) => (
              <Link
                key={topic.id}
                href={`/subjects/${subject.id}?topic=${topic.id}`}
                prefetch={false}
                className={cn(
                  "relative z-10 max-w-[180px] truncate rounded-full border px-2.5 py-1 text-xs transition-colors",
                  hasCover
                    ? "border-white/15 bg-black/55 text-white/95 backdrop-blur-md hover:border-white/30 hover:bg-black/70 hover:text-white"
                    : "border-border bg-surface-subtle text-muted-foreground hover:border-border-strong hover:text-foreground"
                )}
              >
                {topic.name}
              </Link>
            ))}
            {topics.length > 3 ? (
              <span
                className={cn(
                  "rounded-full px-2 py-1 text-xs",
                  hasCover ? "text-white/75" : "text-subtle-foreground"
                )}
              >
                +{topics.length - 3} more
              </span>
            ) : null}
          </div>
        ) : null}

        <div
          className={cn(
            "flex items-center justify-between border-t pt-4",
            hasCover ? "border-white/15" : "border-border"
          )}
        >
          <div
            className={cn(
              "flex items-center gap-3.5 text-xs tabular-nums",
              hasCover ? "text-white/85" : "text-muted-foreground"
            )}
          >
            <span className="inline-flex items-center gap-1">
              <ReviewersIcon
                className={cn(
                  "h-3.5 w-3.5",
                  hasCover ? "text-white/70" : "text-subtle-foreground"
                )}
                aria-hidden="true"
              />
              {reviewerCount} {reviewerCount === 1 ? "note" : "notes"}
            </span>
            <span className="inline-flex items-center gap-1">
              <QuestionsIcon
                className={cn(
                  "h-3.5 w-3.5",
                  hasCover ? "text-white/70" : "text-subtle-foreground"
                )}
                aria-hidden="true"
              />
              {questionCount}{" "}
              {questionCount === 1 ? "question" : "questions"}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {questionCount > 0 ? (
              <Button
                asChild
                variant="soft"
                size="sm"
                className={cn(
                  "relative z-10 h-8 px-3",
                  hasCover &&
                    "border border-white/15 bg-brand/85 text-white backdrop-blur-sm hover:bg-brand"
                )}
              >
                <Link
                  href={`/quiz?subject=${subject.id}`}
                  prefetch={false}
                >
                  <PracticeQuizIcon
                    className="h-3.5 w-3.5"
                    aria-hidden="true"
                  />
                  Quiz
                </Link>
              </Button>
            ) : null}
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
                hasCover
                  ? "border-white/25 bg-black/55 text-white backdrop-blur-md group-hover:border-white/40 group-hover:bg-black/75"
                  : "border-border bg-card text-foreground group-hover:border-border-strong group-hover:bg-surface-subtle"
              )}
            >
              Open
              <ArrowRight
                className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
