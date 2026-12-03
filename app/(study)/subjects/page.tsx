"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  FileText,
  HelpCircle,
  Search,
} from "lucide-react";
import { useCatalog } from "@/components/providers/catalog-provider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";

export default function SubjectsPage() {
  const {
    catalog,
    loading,
    topicsBySubject,
    reviewerCountBySubject,
    questionCountBySubject,
  } = useCatalog();
  const [filter, setFilter] = React.useState("");

  const filteredSubjects = React.useMemo(() => {
    const subjects = catalog?.subjects ?? [];
    const q = filter.trim().toLowerCase();
    if (!q) return subjects;
    return subjects.filter((subject) => {
      const matchesSubject =
        subject.name.toLowerCase().includes(q) ||
        (subject.description ?? "").toLowerCase().includes(q);
      if (matchesSubject) return true;
      const topics = topicsBySubject.get(subject.id) ?? [];
      return topics.some((t) => t.name.toLowerCase().includes(q));
    });
  }, [catalog, filter, topicsBySubject]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[28px] sm:text-[34px] font-semibold tracking-tight text-foreground">
            Subjects
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Browse subjects and topics to study reviewer notes or start practice drills.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter subjects or topics..."
            aria-label="Filter subjects or topics"
            className="rounded-full pl-10"
          />
        </div>
      </div>

      {loading && !catalog ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-56 rounded-[22px]" />
          <Skeleton className="h-56 rounded-[22px]" />
          <Skeleton className="h-56 rounded-[22px]" />
        </div>
      ) : filteredSubjects.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={filter ? "No matching subjects" : "No subjects available yet"}
          description={
            filter
              ? `Nothing matched "${filter}". Try a different keyword.`
              : "Published subjects and topics will appear here once added."
          }
          action={
            filter ? (
              <Button variant="outline" onClick={() => setFilter("")}>
                Clear filter
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredSubjects.map((subject) => {
            const topics = topicsBySubject.get(subject.id) ?? [];
            const reviewerCount = reviewerCountBySubject.get(subject.id) ?? 0;
            const questionCount = questionCountBySubject.get(subject.id) ?? 0;

            return (
              <Card
                key={subject.id}
                className="flex flex-col justify-between transition-colors duration-150 hover:border-border-strong"
              >
                <CardHeader className="pb-3">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-soft text-brand-text">
                      <BookOpen className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <Badge variant="default">
                      {topics.length} {topics.length === 1 ? "topic" : "topics"}
                    </Badge>
                  </div>
                  <CardTitle className="text-lg font-semibold leading-snug">
                    <Link
                      href={`/subjects/${subject.id}`}
                      prefetch={false}
                      className="hover:text-brand-text transition-colors"
                    >
                      {subject.name}
                    </Link>
                  </CardTitle>
                  {subject.description ? (
                    <p className="mt-1 line-clamp-2 text-sm text-muted-foreground leading-relaxed">
                      {subject.description}
                    </p>
                  ) : null}
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Preview topics */}
                  {topics.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {topics.slice(0, 3).map((topic) => (
                        <Link
                          key={topic.id}
                          href={`/subjects/${subject.id}?topic=${topic.id}`}
                          prefetch={false}
                          className="rounded-full border border-border bg-surface-subtle px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground"
                        >
                          {topic.name}
                        </Link>
                      ))}
                      {topics.length > 3 ? (
                        <span className="rounded-full px-2 py-1 text-xs text-subtle-foreground">
                          +{topics.length - 3} more
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="flex items-center justify-between border-t border-border pt-4">
                    <div className="flex items-center gap-3.5 text-xs text-muted-foreground tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <FileText className="h-3.5 w-3.5 text-subtle-foreground" aria-hidden="true" />
                        {reviewerCount} {reviewerCount === 1 ? "note" : "notes"}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <HelpCircle className="h-3.5 w-3.5 text-subtle-foreground" aria-hidden="true" />
                        {questionCount} {questionCount === 1 ? "question" : "questions"}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {questionCount > 0 ? (
                        <Button asChild variant="soft" size="sm" className="h-8 px-3">
                          <Link href={`/quiz?subject=${subject.id}`} prefetch={false}>
                            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            Quiz
                          </Link>
                        </Button>
                      ) : null}
                      <Button asChild variant="outline" size="sm" className="h-8 px-3">
                        <Link href={`/subjects/${subject.id}`} prefetch={false}>
                          Open
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
