import { createClient } from "@/lib/supabase/client";
import {
  DEFAULT_CACHE_TTL_MS,
  getAllCachedQuestionBanks,
  getCachedCatalog,
  getCachedReviewer,
  getCachedTopicQuestions,
  isCacheFresh,
  setCachedCatalog,
  setCachedReviewer,
  setCachedTopicQuestions,
  touchCachedCatalogTimestamp,
  type CachedReviewerRecord,
} from "@/lib/cache/indexed-db";
import { parseQuestionRow } from "@/lib/validation/schemas";
import type {
  CatalogSearchResult,
  CatalogSnapshot,
  CatalogVersionInfo,
  QuestionRecord,
  RawQuestionRow,
  TopicQuestionStat,
} from "@/types/database";

// Deduplicate concurrent client-side fetches across component mounts
let inFlightCatalog: Promise<CatalogLoadResult> | null = null;
const inFlightReviewers = new Map<string, Promise<ReviewerLoadResult>>();
const inFlightTopicQuestions = new Map<string, Promise<QuestionRecord[]>>();

export interface CatalogLoadResult {
  snapshot: CatalogSnapshot;
  source: "cache" | "network" | "offline-cache";
}

export interface ReviewerLoadResult {
  reviewer: CachedReviewerRecord | null;
  source: "cache" | "network" | "offline-cache";
}

async function fetchCatalogVersionFromNetwork(): Promise<CatalogVersionInfo | null> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc("get_catalog_version");
  if (error || !Array.isArray(data) || data.length === 0) return null;
  const row = data[0] as CatalogVersionInfo;
  return row;
}

async function fetchFullCatalogFromNetwork(
  knownVersion?: CatalogVersionInfo | null
): Promise<CatalogSnapshot> {
  const supabase = createClient();

  // Fetch only compact metadata columns — NEVER reviewer `content` or question payloads
  const [subjectsRes, topicsRes, reviewersRes, statsRes, versionInfo] =
    await Promise.all([
      supabase
        .from("subjects")
        .select("id, name, description, updated_at")
        .order("name", { ascending: true }),
      supabase
        .from("topics")
        .select("id, subject_id, name, description, updated_at")
        .order("name", { ascending: true }),
      supabase
        .from("reviewers")
        .select("id, topic_id, title, updated_at")
        .eq("is_published", true)
        .order("updated_at", { ascending: false }),
      supabase.rpc("get_published_topic_question_stats"),
      knownVersion ? Promise.resolve(knownVersion) : fetchCatalogVersionFromNetwork(),
    ]);

  if (subjectsRes.error) throw new Error(subjectsRes.error.message);
  if (topicsRes.error) throw new Error(topicsRes.error.message);
  if (reviewersRes.error) throw new Error(reviewersRes.error.message);

  const subjects = subjectsRes.data ?? [];
  const topics = topicsRes.data ?? [];
  const reviewers = reviewersRes.data ?? [];
  const questionStats: TopicQuestionStat[] = Array.isArray(statsRes.data)
    ? (statsRes.data as TopicQuestionStat[])
    : [];

  const totalQuestions = questionStats.reduce(
    (sum, item) => sum + Number(item.question_count || 0),
    0
  );

  const snapshot: CatalogSnapshot = {
    version:
      versionInfo?.catalog_version ??
      `${subjects.length}|${topics.length}|${reviewers.length}|${totalQuestions}|${Date.now()}`,
    cachedAt: Date.now(),
    subjects,
    topics,
    reviewers,
    questionStats,
    totals: {
      subjects: subjects.length,
      topics: topics.length,
      reviewers: reviewers.length,
      questions: totalQuestions,
    },
  };

  await setCachedCatalog(snapshot);
  return snapshot;
}

/**
 * Cache-first catalog loader with lightweight version revalidation and offline fallback.
 */
export async function loadCatalog(options?: {
  forceRefresh?: boolean;
  ttlMs?: number;
}): Promise<CatalogLoadResult> {
  if (!options?.forceRefresh && inFlightCatalog) {
    return inFlightCatalog;
  }

  const run = async (): Promise<CatalogLoadResult> => {
    const ttlMs = options?.ttlMs ?? DEFAULT_CACHE_TTL_MS;
    const cached = await getCachedCatalog();

    if (cached && !options?.forceRefresh && isCacheFresh(cached.cachedAt, ttlMs)) {
      return { snapshot: cached, source: "cache" };
    }

    try {
      // Lightweight version check avoids re-downloading catalog metadata when unchanged
      if (cached) {
        const versionInfo = await fetchCatalogVersionFromNetwork();
        if (versionInfo && versionInfo.catalog_version === cached.version) {
          await touchCachedCatalogTimestamp();
          return {
            snapshot: { ...cached, cachedAt: Date.now() },
            source: "cache",
          };
        }
        const refreshed = await fetchFullCatalogFromNetwork(versionInfo);
        return { snapshot: refreshed, source: "network" };
      }

      const fresh = await fetchFullCatalogFromNetwork();
      return { snapshot: fresh, source: "network" };
    } catch (err) {
      if (cached) {
        return { snapshot: cached, source: "offline-cache" };
      }
      throw err;
    }
  };

  const promise = run().finally(() => {
    inFlightCatalog = null;
  });

  if (!options?.forceRefresh) {
    inFlightCatalog = promise;
  }

  return promise;
}

/**
 * Cache-first reviewer content loader: fetches `content` only when opened or updated.
 */
export async function loadReviewerContent(
  reviewerId: string,
  expectedUpdatedAt?: string,
  forceRefresh = false
): Promise<ReviewerLoadResult> {
  const key = `${reviewerId}:${forceRefresh ? "force" : "normal"}`;
  const existingPromise = inFlightReviewers.get(key);
  if (existingPromise) return existingPromise;

  const promise = (async (): Promise<ReviewerLoadResult> => {
    const cached = await getCachedReviewer(reviewerId);

    if (cached && !forceRefresh) {
      const versionMatches =
        !expectedUpdatedAt || cached.updated_at === expectedUpdatedAt;
      if (versionMatches && isCacheFresh(cached.cachedAt)) {
        return { reviewer: cached, source: "cache" };
      }
    }

    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("reviewers")
        .select("id, topic_id, title, content, updated_at")
        .eq("id", reviewerId)
        .eq("is_published", true)
        .maybeSingle();

      if (error) throw new Error(error.message);
      if (!data) {
        return { reviewer: null, source: "network" };
      }

      await setCachedReviewer(data);
      const saved: CachedReviewerRecord = {
        ...data,
        cachedAt: Date.now(),
      };
      return { reviewer: saved, source: "network" };
    } catch (err) {
      if (cached) {
        return { reviewer: cached, source: "offline-cache" };
      }
      throw err;
    }
  })().finally(() => {
    inFlightReviewers.delete(key);
  });

  inFlightReviewers.set(key, promise);
  return promise;
}

/**
 * Fetches questions strictly for the requested topic IDs using IndexedDB snapshots first.
 * Never downloads the entire question bank unnecessarily.
 */
export async function loadQuestionsForTopics(
  topicIds: string[],
  catalog?: CatalogSnapshot | null,
  forceRefresh = false
): Promise<{ questions: QuestionRecord[]; offlineFallback: boolean }> {
  const uniqueTopicIds = Array.from(new Set(topicIds.filter(Boolean)));
  if (uniqueTopicIds.length === 0) {
    return { questions: [], offlineFallback: false };
  }

  const statMap = new Map<string, TopicQuestionStat>();
  for (const stat of catalog?.questionStats ?? []) {
    statMap.set(stat.topic_id, stat);
  }

  const cachedBanks = await Promise.all(
    uniqueTopicIds.map(async (topicId) => ({
      topicId,
      cached: await getCachedTopicQuestions(topicId),
    }))
  );

  const missingOrStale: string[] = [];
  const collected = new Map<string, QuestionRecord[]>();

  for (const { topicId, cached } of cachedBanks) {
    const stat = statMap.get(topicId);
    const hasNoQuestionsInCatalog = stat !== undefined && stat.question_count === 0;
    if (hasNoQuestionsInCatalog && !forceRefresh) {
      collected.set(topicId, []);
      continue;
    }

    const versionMatches =
      !stat?.latest_updated_at ||
      cached?.latest_updated_at === stat.latest_updated_at;

    if (cached && !forceRefresh && versionMatches && isCacheFresh(cached.cachedAt)) {
      collected.set(topicId, cached.questions);
    } else {
      missingOrStale.push(topicId);
    }
  }

  let offlineFallback = false;

  if (missingOrStale.length > 0) {
    const batchKey = [...missingOrStale].sort().join(",");
    let batchPromise = inFlightTopicQuestions.get(batchKey);

    if (!batchPromise) {
      batchPromise = (async () => {
        const supabase = createClient();
        const { data, error } = await supabase
          .from("questions")
          .select(
            "id, topic_id, type, question, choices, answer, explanation, is_published, created_at, updated_at"
          )
          .in("topic_id", missingOrStale)
          .eq("is_published", true)
          .order("created_at", { ascending: true });

        if (error) throw new Error(error.message);

        const parsed: QuestionRecord[] = [];
        for (const row of (data ?? []) as RawQuestionRow[]) {
          const valid = parseQuestionRow(row);
          if (valid) parsed.push(valid);
        }
        return parsed;
      })().finally(() => {
        inFlightTopicQuestions.delete(batchKey);
      });

      inFlightTopicQuestions.set(batchKey, batchPromise);
    }

    try {
      const fetched = await batchPromise;
      const byTopic = new Map<string, QuestionRecord[]>();
      for (const topicId of missingOrStale) {
        byTopic.set(topicId, []);
      }
      for (const q of fetched) {
        const arr = byTopic.get(q.topic_id) ?? [];
        arr.push(q);
        byTopic.set(q.topic_id, arr);
      }

      await Promise.all(
        Array.from(byTopic.entries()).map(([topicId, list]) => {
          collected.set(topicId, list);
          const statTs =
            statMap.get(topicId)?.latest_updated_at ??
            list[list.length - 1]?.updated_at ??
            new Date().toISOString();
          return setCachedTopicQuestions(topicId, list, statTs);
        })
      );
    } catch {
      offlineFallback = true;
      for (const { topicId, cached } of cachedBanks) {
        if (!collected.has(topicId) && cached) {
          collected.set(topicId, cached.questions);
        }
      }
    }
  }

  const allQuestions: QuestionRecord[] = [];
  for (const topicId of uniqueTopicIds) {
    const list = collected.get(topicId);
    if (list) allQuestions.push(...list);
  }

  return { questions: allQuestions, offlineFallback };
}

/**
 * Loads specific questions by ID (used for Mistakes & Bookmarked Questions),
 * resolving from IndexedDB first and querying Supabase only for missing IDs.
 */
export async function loadQuestionsByIds(
  questionIds: string[]
): Promise<{ questions: QuestionRecord[]; offlineFallback: boolean }> {
  const uniqueIds = Array.from(new Set(questionIds.filter(Boolean)));
  if (uniqueIds.length === 0) return { questions: [], offlineFallback: false };

  const banks = await getAllCachedQuestionBanks();
  const cachedMap = new Map<string, QuestionRecord>();
  for (const bank of banks) {
    for (const q of bank.questions) {
      cachedMap.set(q.id, q);
    }
  }

  const missingIds = uniqueIds.filter((id) => !cachedMap.has(id));
  let offlineFallback = false;

  if (missingIds.length > 0) {
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("questions")
        .select(
          "id, topic_id, type, question, choices, answer, explanation, is_published, created_at, updated_at"
        )
        .in("id", missingIds)
        .eq("is_published", true);

      if (error) throw new Error(error.message);

      for (const row of (data ?? []) as RawQuestionRow[]) {
        const parsed = parseQuestionRow(row);
        if (parsed) cachedMap.set(parsed.id, parsed);
      }
    } catch {
      offlineFallback = true;
    }
  }

  const ordered = uniqueIds
    .map((id) => cachedMap.get(id))
    .filter((q): q is QuestionRecord => Boolean(q));

  return { questions: ordered, offlineFallback };
}

/**
 * Hybrid search: searches cached catalog + loaded question banks locally first,
 * with a lightweight indexed server RPC fallback only when catalog cache isn't available.
 */
export async function searchStudyContent(
  query: string,
  catalog: CatalogSnapshot | null
): Promise<CatalogSearchResult[]> {
  const normalized = query.trim().toLowerCase();
  if (normalized.length < 2) return [];

  const results: CatalogSearchResult[] = [];

  if (catalog) {
    const subjectById = new Map(catalog.subjects.map((s) => [s.id, s]));
    const topicById = new Map(catalog.topics.map((t) => [t.id, t]));

    for (const subject of catalog.subjects) {
      if (
        subject.name.toLowerCase().includes(normalized) ||
        (subject.description ?? "").toLowerCase().includes(normalized)
      ) {
        results.push({
          entity_type: "subject",
          entity_id: subject.id,
          title: subject.name,
          subtitle: subject.description ?? "Subject",
          subject_id: subject.id,
          topic_id: null,
        });
      }
    }

    for (const topic of catalog.topics) {
      if (
        topic.name.toLowerCase().includes(normalized) ||
        (topic.description ?? "").toLowerCase().includes(normalized)
      ) {
        const subject = subjectById.get(topic.subject_id);
        results.push({
          entity_type: "topic",
          entity_id: topic.id,
          title: topic.name,
          subtitle: subject?.name ?? "Topic",
          subject_id: topic.subject_id,
          topic_id: topic.id,
        });
      }
    }

    for (const reviewer of catalog.reviewers) {
      if (reviewer.title.toLowerCase().includes(normalized)) {
        const topic = topicById.get(reviewer.topic_id);
        const subject = topic ? subjectById.get(topic.subject_id) : undefined;
        results.push({
          entity_type: "reviewer",
          entity_id: reviewer.id,
          title: reviewer.title,
          subtitle: [subject?.name, topic?.name].filter(Boolean).join(" · "),
          subject_id: topic?.subject_id ?? "",
          topic_id: reviewer.topic_id,
        });
      }
    }

    // Search questions only inside already-loaded IndexedDB question banks
    const cachedBanks = await getAllCachedQuestionBanks();
    let questionMatches = 0;
    for (const bank of cachedBanks) {
      if (questionMatches >= 8) break;
      const topic = topicById.get(bank.topic_id);
      const subject = topic ? subjectById.get(topic.subject_id) : undefined;
      for (const q of bank.questions) {
        if (questionMatches >= 8) break;
        if (
          q.question.toLowerCase().includes(normalized) ||
          (q.explanation ?? "").toLowerCase().includes(normalized)
        ) {
          results.push({
            entity_type: "question",
            entity_id: q.id,
            title: q.question,
            subtitle: [subject?.name, topic?.name].filter(Boolean).join(" · "),
            subject_id: topic?.subject_id ?? "",
            topic_id: q.topic_id,
          });
          questionMatches += 1;
        }
      }
    }

    return results.slice(0, 16);
  }

  // Fallback to indexed server-side RPC with bounded limit
  const supabase = createClient();
  const { data } = await supabase.rpc("search_published_catalog", {
    search_query: normalized,
    result_limit: 12,
  });

  if (!Array.isArray(data)) return [];
  return data as CatalogSearchResult[];
}
