"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  FileText,
  HelpCircle,
  Layers,
  Search,
} from "lucide-react";
import { useCatalog } from "@/components/providers/catalog-provider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { formatRelativeDate } from "@/lib/utils";

function SubjectDetailContent() {
  const params = useParams<{ subjectId: string }>();
  const searchParams = useSearchParams();
  const highlightedTopicId = searchParams.get("topic");
  const {
    catalog,
    loading,
    subjectById,
    topicsBySubject,
    reviewersByTopic,
    questionCountByTopic,
    questionCountBySubject,
    reviewerCountBySubject,
  } = useCatalog();
  const [topicQuery, setTopicQuery] = React.useState("");

  const subject = subjectById.get(params.subjectId);
  const topics = React.useMemo(
    () => topicsBySubject.get(params.subjectId) ?? [],
    [topicsBySubject, params.subjectId]
  );

  const filteredTopics = React.useMemo(() => {
    const q = topicQuery.trim().toLowerCase();
    if (!q) return topics;
    return topics.filter((topic) => {
      if (
        topic.name.toLowerCase().includes(q) ||
        (topic.description ?? "").toLowerCase().includes(q)
      ) {
        return true;
      }
      const notes = reviewersByTopic.get(topic.id) ?? [];
      return notes.some((r) => r.title.toLowerCase().includes(q));
    });
  }, [topics, topicQuery, reviewersByTopic]);

  if (loading && !catalog) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-32 rounded-[22px]" />
        <Skeleton className="h-48 rounded-[22px]" />
      </div>
    );
  }

  if (!subject) {
    return (
      <EmptyState
        icon={BookOpen}
        title="Subject not found"
        description="This subject may have been removed or is not yet published."
        action={
          <Button asChild>
            <Link href="/subjects" prefetch={false}>
              Back to subjects
            </Link>
          </Button>
        }
      />
    );
  }

  const totalQuestions = questionCountBySubject.get(subject.id) ?? 0;
  const totalReviewers = reviewerCountBySubject.get(subject.id) ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Link
          href="/subjects"
          prefetch={false}
          className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Subjects
        </Link>
        <span aria-hidden="true">/</span>
        <span className="truncate font-medium text-foreground">{subject.name}</span>
      </div>

      {/* Subject Hero Bento Card */}
      <Card>
        <CardContent className="flex flex-col gap-5 p-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2 max-w-2xl">
            <h1 className="text-[26px] sm:text-[32px] font-semibold leading-tight tracking-tight text-foreground">
              {subject.name}
            </h1>
            {subject.description ? (
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                {subject.description}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2 pt-1 tabular-nums">
              <Badge variant="default">
                {topics.length} {topics.length === 1 ? "topic" : "topics"}
              </Badge>
              <Badge variant="default">
                {totalReviewers} {totalReviewers === 1 ? "reviewer" : "reviewers"}
              </Badge>
              <Badge variant="brand">
                {totalQuestions} {totalQuestions === 1 ? "question" : "questions"}
              </Badge>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {totalQuestions > 0 ? (
              <>
                <Button asChild>
                  <Link href={`/quiz?subject=${subject.id}`} prefetch={false}>
                    <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                    Practice quiz
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href={`/flashcards?subject=${subject.id}`} prefetch={false}>
                    <Layers className="h-4 w-4" aria-hidden="true" />
                    Flashcards
                  </Link>
                </Button>
              </>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Topic Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-xl font-semibold tracking-tight text-foreground">
          Topics
        </h2>
        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={topicQuery}
            onChange={(e) => setTopicQuery(e.target.value)}
            placeholder="Filter topics or notes..."
            aria-label="Filter topics or reviewer notes"
            className="rounded-full pl-10"
          />
        </div>
      </div>

      {filteredTopics.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={topicQuery ? "No matching topics" : "No topics in this subject yet"}
          description={
            topicQuery
              ? `No topics matched "${topicQuery}".`
              : "Topics and reviewer notes will appear here once added."
          }
        />
      ) : (
        <div className="space-y-4">
          {filteredTopics.map((topic) => {
            const notes = reviewersByTopic.get(topic.id) ?? [];
            const qCount = questionCountByTopic.get(topic.id) ?? 0;
            const highlighted = highlightedTopicId === topic.id;

            return (
              <Card
                key={topic.id}
                className={
                  highlighted ? "border-brand ring-1 ring-brand/25" : undefined
                }
              >
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <CardTitle className="text-lg font-semibold">{topic.name}</CardTitle>
                    {topic.description ? (
                      <p className="text-sm text-muted-foreground">{topic.description}</p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Badge variant="default" className="tabular-nums">
                      <HelpCircle className="h-3 w-3 mr-1" aria-hidden="true" />
                      {qCount} {qCount === 1 ? "question" : "questions"}
                    </Badge>
                    {qCount > 0 ? (
                      <>
                        <Button asChild variant="soft" size="sm" className="h-8 px-3">
                          <Link
                            href={`/quiz?subject=${subject.id}&topic=${topic.id}`}
                            prefetch={false}
                          >
                            Quiz topic
                          </Link>
                        </Button>
                        <Button asChild variant="outline" size="sm" className="h-8 px-3">
                          <Link
                            href={`/flashcards?subject=${subject.id}&topic=${topic.id}`}
                            prefetch={false}
                          >
                            Flashcards
                          </Link>
                        </Button>
                      </>
                    ) : null}
                  </div>
                </CardHeader>

                <CardContent>
                  {notes.length === 0 ? (
                    <p className="rounded-[14px] border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
                      No published reviewer notes for this topic yet.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {notes.map((reviewer) => (
                        <li key={reviewer.id}>
                          <Link
                            href={`/reviewers/${reviewer.id}`}
                            prefetch={false}
                            className="group flex items-center justify-between gap-3 rounded-[16px] border border-border bg-surface-subtle/60 px-4 py-3.5 transition-colors hover:border-border-strong hover:bg-surface-subtle"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-card border border-border text-brand-text">
                                <FileText className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-foreground group-hover:text-brand-text transition-colors">
                                  {reviewer.title}
                                </p>
                                <p className="text-xs text-subtle-foreground">
                                  Updated {formatRelativeDate(reviewer.updated_at)}
                                </p>
                              </div>
                            </div>
                            <ArrowRight
                              className="h-4 w-4 shrink-0 text-subtle-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                              aria-hidden="true"
                            />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function SubjectDetailPage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-32 rounded-[22px]" />
          <Skeleton className="h-48 rounded-[22px]" />
        </div>
      }
    >
      <SubjectDetailContent />
    </React.Suspense>
  );
}
