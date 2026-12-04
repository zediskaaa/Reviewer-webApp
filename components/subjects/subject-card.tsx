"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, MoreHorizontal } from "lucide-react";
import {
  DeleteIcon,
  EditIcon,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
  topicCount: number;
  topicNames?: readonly string[];
  reviewerCount: number;
  questionCount: number;
  accentTintClass: string;
  onEdit: () => void;
  onDelete: () => void;
}

const MAX_TOPIC_PREVIEW_PILLS = 3;

export function SubjectCard({
  userId,
  subject,
  topicCount,
  topicNames,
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
      {/* Full-card clickable overlay link — direct child of Card so filter/overflow never clips it */}
      <Link
        href={`/subjects/${subject.id}`}
        prefetch={false}
        aria-label={`Open ${subject.name}`}
        className="card-stretch-link absolute inset-0 z-[2] rounded-[22px] focus-visible:outline-none"
      />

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
          <SubjectsIcon
            className={cn(
              "h-7 w-7 shrink-0 transition-[transform,color] duration-200 ease-out group-hover:scale-[1.04] motion-reduce:transform-none",
              hasCover
                ? "text-white/95 drop-shadow-[0_1px_5px_rgba(0,0,0,0.45)]"
                : accentTintClass
            )}
            aria-hidden="true"
          />

          <div className="flex items-center gap-1">
            <Badge
              variant="default"
              className={cn(
                "mr-0.5 tabular-nums",
                hasCover &&
                  "border border-white/15 bg-black/55 text-white/95 backdrop-blur-md"
              )}
            >
              {topicCount} {topicCount === 1 ? "topic" : "topics"}
            </Badge>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="iconSm"
                  className={cn(
                    "relative z-10 rounded-full",
                    hasCover
                      ? "text-white/90 hover:bg-black/45 hover:text-white"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  aria-label={`More actions for ${subject.name}`}
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
                <DropdownMenuItem onSelect={onEdit}>
                  <EditIcon
                    className="h-4 w-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  Edit subject
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem destructive onSelect={onDelete}>
                  <DeleteIcon className="h-4 w-4" aria-hidden="true" />
                  Delete subject
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <CardTitle
          className={cn(
            "line-clamp-2 text-lg font-semibold leading-snug transition-colors",
            hasCover
              ? "text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)] group-hover:text-white/90"
              : "group-hover:text-brand-text"
          )}
        >
          {subject.name}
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

        {topicNames && topicNames.length > 0 ? (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {topicNames.slice(0, MAX_TOPIC_PREVIEW_PILLS).map((name, idx) => (
              <span
                key={`${name}-${idx}`}
                className={cn(
                  "max-w-[140px] truncate rounded-full px-2 py-0.5 text-[11px] font-medium",
                  hasCover
                    ? "border border-white/15 bg-black/45 text-white/90 backdrop-blur-xs"
                    : "bg-surface-subtle text-muted-foreground"
                )}
              >
                {name}
              </span>
            ))}
            {topicNames.length > MAX_TOPIC_PREVIEW_PILLS ? (
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums",
                  hasCover
                    ? "bg-white/15 text-white/90"
                    : "bg-brand-soft/60 text-brand-text"
                )}
              >
                +{topicNames.length - MAX_TOPIC_PREVIEW_PILLS} more
              </span>
            ) : null}
          </div>
        ) : null}
      </CardHeader>

      <CardContent className="pt-2">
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
