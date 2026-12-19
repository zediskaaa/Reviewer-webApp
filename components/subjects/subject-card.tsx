"use client";

import * as React from "react";
import Link from "next/link";
import { MoreHorizontal } from "lucide-react";
import { DeleteIcon, EditIcon } from "@/components/icons/folion-icons";
import { useResolvedStudyImage } from "@/hooks/use-resolved-study-image";
import { SUBJECT_COVER_GRADIENT } from "@/components/subjects/subject-cover-field";
import { normalizeSubjectHexColor } from "@/lib/subjects/colors";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  color?: string | null;
  cover_image_id: string | null;
  cover_position_x: number;
  cover_position_y: number;
}

interface SubjectCardProps {
  userId: string;
  subject: SubjectCardItem;
  topicCount: number;
  reviewerCount: number;
  questionCount: number;
  onEdit: () => void;
  onDelete: () => void;
}

export function SubjectCard({
  userId,
  subject,
  topicCount,
  reviewerCount,
  questionCount,
  onEdit,
  onDelete,
}: SubjectCardProps) {
  const resolvedCover = useResolvedStudyImage(userId, subject.cover_image_id);
  const [loadedUrl, setLoadedUrl] = React.useState<string | null>(null);

  const coverUrl = resolvedCover?.url ?? null;
  const hasCover = Boolean(subject.cover_image_id && coverUrl);
  const isImageReady = Boolean(coverUrl && loadedUrl === coverUrl);
  const subjectColor = normalizeSubjectHexColor(subject.color);

  return (
    <Card
      className={cn(
        "group relative isolate flex min-h-[260px] flex-col justify-between overflow-hidden cursor-pointer transition-[border-color,background-color,box-shadow] duration-200 has-[a.card-stretch-link:focus-visible]:ring-2 has-[a.card-stretch-link:focus-visible]:ring-ring",
        hasCover
          ? "dark border-border bg-card text-foreground hover:border-border-strong"
          : "hover:bg-surface-subtle"
      )}
    >
      {/* Full-card clickable overlay link — direct child of Card so filter/overflow never clips it */}
      <Link
        href={`/subjects/${subject.id}`}
        prefetch={false}
        aria-label={`Open ${subject.name}`}
        className="card-stretch-link absolute inset-0 z-[2] rounded-[24px] focus-visible:outline-none"
      />

      {/* Full-bleed background cover image + flat scrim that keeps text readable */}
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
              "folio-label flex min-w-0 items-center gap-2.5 tabular-nums",
              hasCover && "text-foreground"
            )}
          >
            {subjectColor ? (
              <span
                aria-hidden="true"
                style={{ backgroundColor: subjectColor }}
                className="h-2 w-2 shrink-0 rounded-full"
              />
            ) : null}
            {topicCount} {topicCount === 1 ? "topic" : "topics"}
          </span>

          <div className="flex items-center gap-1">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button data-requires-online
                  variant="ghost"
                  size="iconSm"
                  className={cn(
                    "relative z-10 rounded-full",
                    hasCover
                      ? "text-foreground"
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

        <CardTitle className="line-clamp-2 break-words pb-1 font-sans text-[20px] sm:text-[22px] font-semibold leading-[1.3] tracking-[-0.015em]">
          {subject.name}
        </CardTitle>
        {subject.description ? (
          <p
            className={cn(
              "mt-1 line-clamp-2 max-w-[48ch] text-sm leading-relaxed",
              hasCover
                ? "text-foreground"
                : "text-muted-foreground"
            )}
          >
            {subject.description}
          </p>
        ) : null}
      </CardHeader>

      <CardContent className="pt-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p
            className={cn(
              "text-sm tabular-nums",
              hasCover ? "text-foreground" : "text-muted-foreground"
            )}
          >
            {reviewerCount} {reviewerCount === 1 ? "note" : "notes"} ·{" "}
            {questionCount} {questionCount === 1 ? "question" : "questions"}
          </p>

          <div className="ml-auto flex items-center gap-4">
            {questionCount > 0 ? (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="relative z-10 text-foreground"
              >
                <Link
                  href={`/quiz?subject=${subject.id}`}
                  prefetch={false}
                >
                  Quiz
                </Link>
              </Button>
            ) : null}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
