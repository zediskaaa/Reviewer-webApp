"use client";

import * as React from "react";
import { loadCatalog, type CatalogLoadResult } from "@/lib/cache/repository";
import type { CatalogSnapshot } from "@/types/database";

interface CatalogDerived {
  subjectById: Map<string, CatalogSnapshot["subjects"][number]>;
  topicById: Map<string, CatalogSnapshot["topics"][number]>;
  reviewerById: Map<string, CatalogSnapshot["reviewers"][number]>;
  topicsBySubject: Map<string, CatalogSnapshot["topics"]>;
  reviewersByTopic: Map<string, CatalogSnapshot["reviewers"]>;
  questionCountByTopic: Map<string, number>;
  questionCountBySubject: Map<string, number>;
  reviewerCountBySubject: Map<string, number>;
}

interface CatalogContextValue extends CatalogDerived {
  catalog: CatalogSnapshot | null;
  source: CatalogLoadResult["source"] | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refreshCatalog: () => Promise<void>;
}

const CatalogContext = React.createContext<CatalogContextValue | null>(null);

export function CatalogProvider({ children }: { children: React.ReactNode }) {
  const [catalog, setCatalog] = React.useState<CatalogSnapshot | null>(null);
  const [source, setSource] = React.useState<CatalogLoadResult["source"] | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    void loadCatalog({ forceRefresh: false })
      .then((result) => {
        if (cancelled) return;
        setCatalog(result.snapshot);
        setSource(result.source);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load study catalog. Check your internet connection."
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshCatalog = React.useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const result = await loadCatalog({ forceRefresh: true });
      setCatalog(result.snapshot);
      setSource(result.source);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to refresh study catalog."
      );
      throw err;
    } finally {
      setRefreshing(false);
    }
  }, []);

  const derived = React.useMemo<CatalogDerived>(() => {
    const subjectById = new Map<string, CatalogSnapshot["subjects"][number]>();
    const topicById = new Map<string, CatalogSnapshot["topics"][number]>();
    const reviewerById = new Map<string, CatalogSnapshot["reviewers"][number]>();
    const topicsBySubject = new Map<string, CatalogSnapshot["topics"]>();
    const reviewersByTopic = new Map<string, CatalogSnapshot["reviewers"]>();
    const questionCountByTopic = new Map<string, number>();
    const questionCountBySubject = new Map<string, number>();
    const reviewerCountBySubject = new Map<string, number>();

    if (!catalog) {
      return {
        subjectById,
        topicById,
        reviewerById,
        topicsBySubject,
        reviewersByTopic,
        questionCountByTopic,
        questionCountBySubject,
        reviewerCountBySubject,
      };
    }

    for (const s of catalog.subjects) {
      subjectById.set(s.id, s);
      topicsBySubject.set(s.id, []);
      questionCountBySubject.set(s.id, 0);
      reviewerCountBySubject.set(s.id, 0);
    }

    for (const t of catalog.topics) {
      topicById.set(t.id, t);
      const list = topicsBySubject.get(t.subject_id) ?? [];
      list.push(t);
      topicsBySubject.set(t.subject_id, list);
      reviewersByTopic.set(t.id, []);
      questionCountByTopic.set(t.id, 0);
    }

    for (const r of catalog.reviewers) {
      reviewerById.set(r.id, r);
      const list = reviewersByTopic.get(r.topic_id) ?? [];
      list.push(r);
      reviewersByTopic.set(r.topic_id, list);
      const topic = topicById.get(r.topic_id);
      if (topic) {
        reviewerCountBySubject.set(
          topic.subject_id,
          (reviewerCountBySubject.get(topic.subject_id) ?? 0) + 1
        );
      }
    }

    for (const stat of catalog.questionStats) {
      const count = Number(stat.question_count || 0);
      questionCountByTopic.set(stat.topic_id, count);
      const topic = topicById.get(stat.topic_id);
      if (topic) {
        questionCountBySubject.set(
          topic.subject_id,
          (questionCountBySubject.get(topic.subject_id) ?? 0) + count
        );
      }
    }

    return {
      subjectById,
      topicById,
      reviewerById,
      topicsBySubject,
      reviewersByTopic,
      questionCountByTopic,
      questionCountBySubject,
      reviewerCountBySubject,
    };
  }, [catalog]);

  const value = React.useMemo<CatalogContextValue>(
    () => ({
      ...derived,
      catalog,
      source,
      loading,
      refreshing,
      error,
      refreshCatalog,
    }),
    [derived, catalog, source, loading, refreshing, error, refreshCatalog]
  );

  return (
    <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
  );
}

export function useCatalog(): CatalogContextValue {
  const ctx = React.useContext(CatalogContext);
  if (!ctx) {
    throw new Error("useCatalog must be used inside CatalogProvider");
  }
  return ctx;
}
