import { createClient } from "@/lib/supabase/client";
import {
  DEFAULT_CACHE_TTL_MS,
  ensureCacheScopeForUser,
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
import { fromNetwork, isNetworkUnreachable } from "@/lib/offline/connection";
import { parseQuestionRow, parseStudyItemRow } from "@/lib/validation/schemas";
import { sanitizeRichTextDoc } from "@/lib/rich-text/schema";
import { getSubjectColors } from "@/lib/storage/local-store";
import { normalizeSubjectHexColor } from "@/lib/subjects/colors";
import {
  QUESTION_TYPES,
  isQuizQuestionRecord,
  type CatalogSearchResult,
  type CatalogSnapshot,
  type CatalogVersionInfo,
  type QuestionRecord,
  type QuestionType,
  type RawQuestionRow,
  type StudyItemRecord,
  type TopicQuestionStat,
} from "@/types/database";

// User-keyed in-flight deduplication prevents duplicate fetches across mounts
const inFlightCatalogs = new Map<string, Promise<CatalogLoadResult>>();
const inFlightReviewers = new Map<string, Promise<ReviewerLoadResult>>();
const inFlightTopicItems = new Map<string, Promise<StudyItemRecord[]>>();

export interface CatalogLoadResult {
  snapshot: CatalogSnapshot;
  source: "cache" | "network" | "offline-cache";
}

export interface ReviewerLoadResult {
  reviewer: CachedReviewerRecord | null;
  source: "cache" | "network" | "offline-cache";
}

const QUESTION_SELECT_COLUMNS =
  "id, user_id, topic_id, type, question, question_json, choices, answer, explanation, explanation_json, tags, created_at, updated_at";

const QUESTION_INDEX_COLUMNS = "id, topic_id, type, created_at";

export interface QuestionSelectionIndexEntry {
  id: string;
  topic_id: string;
  type: QuestionType;
  created_at: string;
}

const inFlightSelectionIndexes = new Map<
  string,
  Promise<{ entries: QuestionSelectionIndexEntry[]; offlineFallback: boolean }>
>();

/**
 * The Supabase client, once the session is confirmed. Without a session it
 * would silently read as a signed-out visitor and get empty lists, which would
 * then replace the copy saved for offline use.
 */
async function signedInClient(): Promise<ReturnType<typeof createClient>> {
  const supabase = createClient();
  const { data, error } = await supabase.auth.getSession();
  if (!data.session) {
    throw new Error(error?.message || "Your session has expired.");
  }
  return supabase;
}

async function fetchCatalogVersionFromNetwork(): Promise<CatalogVersionInfo | null> {
  const supabase = await signedInClient();
  const { data, error } = await supabase.rpc("get_my_catalog_version");
  if (error || !Array.isArray(data) || data.length === 0) return null;
  return data[0] as CatalogVersionInfo;
}

const SUBJECT_CATALOG_COLUMNS =
  "id, name, description, color, cover_image_id, cover_position_x, cover_position_y, created_at, updated_at";
const SUBJECT_CATALOG_WITHOUT_COLOR_COLUMNS =
  "id, name, description, cover_image_id, cover_position_x, cover_position_y, created_at, updated_at";
const SUBJECT_CATALOG_LEGACY_COLUMNS =
  "id, name, description, created_at, updated_at";

interface RawCatalogSubjectRow {
  id: string;
  name: string;
  description: string | null;
  color?: string | null;
  cover_image_id?: string | null;
  cover_position_x?: number | null;
  cover_position_y?: number | null;
  created_at: string;
  updated_at: string;
}

function clampCoverAxis(value: unknown): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return 50;
  return Math.round(Math.min(100, Math.max(0, num)));
}

function normalizeCatalogSubject(
  raw: RawCatalogSubjectRow,
  fallbackColorMap?: Record<string, string>
): CatalogSnapshot["subjects"][number] {
  const remoteColor = normalizeSubjectHexColor(raw.color);
  const fallbackColor = fallbackColorMap
    ? normalizeSubjectHexColor(fallbackColorMap[raw.id])
    : null;
  return {
    id: raw.id,
    name: raw.name,
    description: raw.description ?? null,
    color: remoteColor ?? fallbackColor ?? null,
    cover_image_id:
      typeof raw.cover_image_id === "string" && raw.cover_image_id.length > 0
        ? raw.cover_image_id
        : null,
    cover_position_x: clampCoverAxis(raw.cover_position_x ?? 50),
    cover_position_y: clampCoverAxis(raw.cover_position_y ?? 50),
    created_at: raw.created_at,
    updated_at: raw.updated_at,
  };
}

function normalizeCatalogSnapshot(snapshot: CatalogSnapshot): CatalogSnapshot {
  return {
    ...snapshot,
    subjects: snapshot.subjects.map((subject) =>
      normalizeCatalogSubject(subject)
    ),
  };
}

function isMissingSubjectOptionalColumnError(error: {
  code?: string;
  message?: string;
} | null): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  const msg = (error.message ?? "").toLowerCase();
  return (
    msg.includes("color") ||
    msg.includes("cover_image_id") ||
    msg.includes("cover_position_x") ||
    msg.includes("cover_position_y")
  );
}

async function fetchSubjectsForCatalog(
  supabase: ReturnType<typeof createClient>,
  userId: string
): Promise<CatalogSnapshot["subjects"]> {
  const full = await supabase
    .from("subjects")
    .select(SUBJECT_CATALOG_COLUMNS)
    .eq("user_id", userId)
    .order("name", { ascending: true });

  if (!full.error) {
    const rows = (full.data ?? []) as unknown as RawCatalogSubjectRow[];
    return rows.map((row) => normalizeCatalogSubject(row));
  }

  if (isMissingSubjectOptionalColumnError(full.error)) {
    const localColors = getSubjectColors(userId);
    const withCovers = await supabase
      .from("subjects")
      .select(SUBJECT_CATALOG_WITHOUT_COLOR_COLUMNS)
      .eq("user_id", userId)
      .order("name", { ascending: true });
    if (!withCovers.error) {
      const rows = (withCovers.data ?? []) as unknown as RawCatalogSubjectRow[];
      return rows.map((row) => normalizeCatalogSubject(row, localColors));
    }
    if (isMissingSubjectOptionalColumnError(withCovers.error)) {
      const legacy = await supabase
        .from("subjects")
        .select(SUBJECT_CATALOG_LEGACY_COLUMNS)
        .eq("user_id", userId)
        .order("name", { ascending: true });
      if (legacy.error) throw new Error(legacy.error.message);
      const rows = (legacy.data ?? []) as unknown as RawCatalogSubjectRow[];
      return rows.map((row) => normalizeCatalogSubject(row, localColors));
    }
    throw new Error(withCovers.error.message);
  }

  throw new Error(full.error.message);
}

async function fetchFullCatalogFromNetwork(
  userId: string,
  knownVersion?: CatalogVersionInfo | null
): Promise<CatalogSnapshot> {
  const supabase = await signedInClient();

  // Select compact user-owned metadata only — NEVER reviewer `content` or question payloads
  const [subjects, topicsRes, reviewersRes, statsRes, versionInfo] =
    await Promise.all([
      fetchSubjectsForCatalog(supabase, userId),
      supabase
        .from("topics")
        .select("id, subject_id, name, description, created_at, updated_at")
        .eq("user_id", userId)
        .order("name", { ascending: true }),
      supabase
        .from("reviewers")
        .select("id, topic_id, title, tags, created_at, updated_at")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false }),
      supabase.rpc("get_my_topic_question_stats"),
      knownVersion
        ? Promise.resolve(knownVersion)
        : fetchCatalogVersionFromNetwork(),
    ]);

  if (topicsRes.error) throw new Error(topicsRes.error.message);
  if (reviewersRes.error) throw new Error(reviewersRes.error.message);
  // Saving a catalog without its counts would show 0 questions everywhere, so a
  // dropped connection must fail the load and keep the previous copy instead.
  if (statsRes.error && statsRes.error.code !== "PGRST202") {
    throw new Error(statsRes.error.message);
  }

  const topics = topicsRes.data ?? [];
  const rawReviewers = (reviewersRes.data ?? []) as Array<{
    id: string;
    topic_id: string;
    title: string;
    tags?: unknown;
    created_at: string;
    updated_at: string;
  }>;
  const reviewers = rawReviewers.map((r) => ({
    id: r.id,
    topic_id: r.topic_id,
    title: r.title,
    tags: Array.isArray(r.tags)
      ? r.tags.filter((t): t is string => typeof t === "string")
      : [],
    created_at: r.created_at,
    updated_at: r.updated_at,
  }));
  const questionStats: TopicQuestionStat[] = Array.isArray(statsRes.data)
    ? (statsRes.data as TopicQuestionStat[])
    : [];

  const totalQuestions = questionStats.reduce(
    (sum, item) => sum + Number(item.question_count || 0),
    0
  );
  const totalFlashcards = questionStats.reduce(
    (sum, item) => sum + Number(item.flashcard_count ?? item.question_count ?? 0),
    0
  );

  const snapshot: CatalogSnapshot = {
    userId,
    version:
      versionInfo?.catalog_version ??
      `${subjects.length}|${topics.length}|${reviewers.length}|${totalQuestions}|${totalFlashcards}|${Date.now()}`,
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
      flashcards: totalFlashcards,
    },
  };

  await setCachedCatalog(userId, snapshot);
  return snapshot;
}

export async function loadCatalog(
  userId: string,
  options?: { forceRefresh?: boolean; ttlMs?: number }
): Promise<CatalogLoadResult> {
  await ensureCacheScopeForUser(userId);

  if (!options?.forceRefresh) {
    const existing = inFlightCatalogs.get(userId);
    if (existing) return existing;
  }

  const run = async (): Promise<CatalogLoadResult> => {
    const ttlMs = options?.ttlMs ?? DEFAULT_CACHE_TTL_MS;
    const rawCached = await getCachedCatalog(userId);
    const hasCoverFields = Boolean(
      rawCached &&
        rawCached.subjects.every(
          (s) =>
            "cover_image_id" in (s as unknown as Record<string, unknown>) &&
            "color" in (s as unknown as Record<string, unknown>)
        )
    );
    const cached = rawCached ? normalizeCatalogSnapshot(rawCached) : null;

    if (
      cached &&
      hasCoverFields &&
      !options?.forceRefresh &&
      isCacheFresh(cached.cachedAt, ttlMs)
    ) {
      return { snapshot: cached, source: "cache" };
    }

    const fetchLatest = async (): Promise<CatalogLoadResult> => {
      if (cached && hasCoverFields) {
        const versionInfo = await fetchCatalogVersionFromNetwork();
        if (versionInfo && versionInfo.catalog_version === cached.version) {
          await touchCachedCatalogTimestamp(userId);
          return {
            snapshot: { ...cached, cachedAt: Date.now() },
            source: "cache",
          };
        }
        const refreshed = await fetchFullCatalogFromNetwork(userId, versionInfo);
        return { snapshot: refreshed, source: "network" };
      }

      const fresh = await fetchFullCatalogFromNetwork(userId);
      return { snapshot: fresh, source: "network" };
    };

    try {
      return await fromNetwork(fetchLatest, {
        saved: cached ? "all" : "none",
        force: options?.forceRefresh,
      });
    } catch (err) {
      if (cached) {
        return { snapshot: cached, source: "offline-cache" };
      }
      throw err;
    }
  };

  const promise = run().finally(() => {
    inFlightCatalogs.delete(userId);
  });

  if (!options?.forceRefresh) {
    inFlightCatalogs.set(userId, promise);
  }

  return promise;
}

export async function loadReviewerContent(
  userId: string,
  reviewerId: string,
  expectedUpdatedAt?: string,
  forceRefresh = false
): Promise<ReviewerLoadResult> {
  const key = `${userId}:${reviewerId}:${forceRefresh ? "force" : "normal"}`;
  const existing = inFlightReviewers.get(key);
  if (existing) return existing;

  const promise = (async (): Promise<ReviewerLoadResult> => {
    const cached = await getCachedReviewer(userId, reviewerId);

    if (cached && !forceRefresh) {
      const versionMatches =
        !expectedUpdatedAt || cached.updated_at === expectedUpdatedAt;
      if (versionMatches && isCacheFresh(cached.cachedAt)) {
        return { reviewer: cached, source: "cache" };
      }
    }

    try {
      const { data, error } = await fromNetwork(
        async () => {
          const supabase = await signedInClient();
          return supabase
            .from("reviewers")
            .select(
              "id, topic_id, title, content, content_json, tags, created_at, updated_at"
            )
            .eq("id", reviewerId)
            .eq("user_id", userId)
            .maybeSingle();
        },
        { saved: cached ? "all" : "none", force: forceRefresh }
      );

      if (error) throw new Error(error.message);
      if (!data) return { reviewer: null, source: "network" };

      const normalized = {
        id: data.id,
        topic_id: data.topic_id,
        title: data.title,
        content: data.content,
        content_json: data.content_json
          ? sanitizeRichTextDoc(data.content_json)
          : null,
        tags: Array.isArray(data.tags) ? (data.tags as string[]) : [],
        created_at: data.created_at,
        updated_at: data.updated_at,
      };

      await setCachedReviewer(userId, normalized);
      const saved: CachedReviewerRecord = {
        cacheKey: `${userId}:${data.id}`,
        userId,
        ...normalized,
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

/** Supabase returns at most this many rows per request. */
const QUESTION_PAGE_SIZE = 1000;

function savedShare(
  topicIds: string[],
  banks: Array<{ topicId: string; cached: unknown }>
): "all" | "some" | "none" {
  const wanted = new Set(topicIds);
  const saved = banks.filter((b) => b.cached && wanted.has(b.topicId)).length;
  return saved === wanted.size ? "all" : saved > 0 ? "some" : "none";
}

/**
 * Loads ALL study items (6 quiz question types + 3 manual flashcard types)
 * for the requested topics with IndexedDB caching.
 */
export async function loadStudyItemsForTopics(
  userId: string,
  topicIds: string[],
  catalog?: CatalogSnapshot | null,
  forceRefresh = false
): Promise<{ items: StudyItemRecord[]; offlineFallback: boolean }> {
  const uniqueTopicIds = Array.from(new Set(topicIds.filter(Boolean)));
  if (uniqueTopicIds.length === 0) {
    return { items: [], offlineFallback: false };
  }

  const statMap = new Map<string, TopicQuestionStat>();
  for (const stat of catalog?.questionStats ?? []) {
    statMap.set(stat.topic_id, stat);
  }

  const cachedBanks = await Promise.all(
    uniqueTopicIds.map(async (topicId) => ({
      topicId,
      cached: await getCachedTopicQuestions(userId, topicId),
    }))
  );

  const missingOrStale: string[] = [];
  const collected = new Map<string, StudyItemRecord[]>();

  for (const { topicId, cached } of cachedBanks) {
    const stat = statMap.get(topicId);
    const totalCount = stat
      ? Number(stat.flashcard_count ?? stat.question_count ?? 0)
      : undefined;
    if (totalCount === 0 && !forceRefresh) {
      collected.set(topicId, []);
      continue;
    }

    const versionMatches =
      !stat?.latest_updated_at ||
      cached?.latest_updated_at === stat.latest_updated_at;

    if (
      cached &&
      !forceRefresh &&
      versionMatches &&
      isCacheFresh(cached.cachedAt)
    ) {
      collected.set(topicId, cached.questions);
    } else {
      missingOrStale.push(topicId);
    }
  }

  let offlineFallback = false;

  if (missingOrStale.length > 0) {
    const batchKey = `${userId}:${[...missingOrStale].sort().join(",")}`;
    let batchPromise = inFlightTopicItems.get(batchKey);

    if (!batchPromise) {
      batchPromise = (async () => {
        const supabase = await signedInClient();
        const parsed: StudyItemRecord[] = [];
        // Page by page: a single request silently stops at the row limit and
        // would save a topic with some of its questions missing.
        for (let offset = 0; ; offset += QUESTION_PAGE_SIZE) {
          const { data, error } = await supabase
            .from("questions")
            .select(QUESTION_SELECT_COLUMNS)
            .eq("user_id", userId)
            .in("topic_id", missingOrStale)
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
            .range(offset, offset + QUESTION_PAGE_SIZE - 1);

          if (error) throw new Error(error.message);

          const rows = (data ?? []) as RawQuestionRow[];
          for (const row of rows) {
            const valid = parseStudyItemRow(row);
            if (valid) parsed.push(valid);
          }
          if (rows.length < QUESTION_PAGE_SIZE) break;
        }
        return parsed;
      })().finally(() => {
        inFlightTopicItems.delete(batchKey);
      });

      inFlightTopicItems.set(batchKey, batchPromise);
    }

    try {
      const pending = batchPromise;
      // It may fail after we stopped waiting, when nobody is listening any more.
      pending.catch(() => {});
      const fetched = await fromNetwork(() => pending, {
        saved: savedShare(missingOrStale, cachedBanks),
        force: forceRefresh,
      });
      const byTopic = new Map<string, StudyItemRecord[]>();
      for (const topicId of missingOrStale) {
        byTopic.set(topicId, []);
      }
      for (const item of fetched) {
        const arr = byTopic.get(item.topic_id) ?? [];
        arr.push(item);
        byTopic.set(item.topic_id, arr);
      }

      await Promise.all(
        Array.from(byTopic.entries()).map(([topicId, list]) => {
          collected.set(topicId, list);
          const statTs =
            statMap.get(topicId)?.latest_updated_at ??
            list[list.length - 1]?.updated_at ??
            new Date().toISOString();
          return setCachedTopicQuestions(userId, topicId, list, statTs);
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

  const allItems: StudyItemRecord[] = [];
  for (const topicId of uniqueTopicIds) {
    const list = collected.get(topicId);
    if (list) allItems.push(...list);
  }

  return { items: allItems, offlineFallback };
}

/**
 * Ultra-lightweight metadata index loader for Smart Question Rotation.
 *
 * Reuses fresh IndexedDB topic caches first; for uncached topics, retrieves ONLY
 * `(id, topic_id, type, created_at)` in batched 1,000-row pages rather than
 * downloading full question/explanation JSON payloads for hundreds or thousands
 * of unselected questions.
 */
export async function loadQuestionSelectionIndex(
  userId: string,
  topicIds: string[],
  catalog?: CatalogSnapshot | null
): Promise<{
  entries: QuestionSelectionIndexEntry[];
  offlineFallback: boolean;
}> {
  const uniqueTopicIds = Array.from(new Set(topicIds.filter(Boolean)));
  if (uniqueTopicIds.length === 0) {
    return { entries: [], offlineFallback: false };
  }

  const statMap = new Map<string, TopicQuestionStat>();
  for (const stat of catalog?.questionStats ?? []) {
    statMap.set(stat.topic_id, stat);
  }

  const cachedBanks = await Promise.all(
    uniqueTopicIds.map(async (topicId) => ({
      topicId,
      cached: await getCachedTopicQuestions(userId, topicId),
    }))
  );

  const collected = new Map<string, QuestionSelectionIndexEntry[]>();
  const missingTopicIds: string[] = [];

  for (const { topicId, cached } of cachedBanks) {
    const stat = statMap.get(topicId);
    const quizCount = stat ? Number(stat.question_count ?? 0) : undefined;
    if (quizCount === 0) {
      collected.set(topicId, []);
      continue;
    }

    const versionMatches =
      !stat?.latest_updated_at ||
      cached?.latest_updated_at === stat.latest_updated_at;

    if (cached && versionMatches && isCacheFresh(cached.cachedAt)) {
      collected.set(
        topicId,
        cached.questions.filter(isQuizQuestionRecord).map((q) => ({
          id: q.id,
          topic_id: q.topic_id,
          type: q.type,
          created_at: q.created_at,
        }))
      );
    } else {
      missingTopicIds.push(topicId);
    }
  }

  let offlineFallback = false;

  if (missingTopicIds.length > 0) {
    const batchKey = `${userId}:${[...missingTopicIds].sort().join(",")}`;
    let batchPromise = inFlightSelectionIndexes.get(batchKey);

    if (!batchPromise) {
      batchPromise = (async () => {
        const supabase = await signedInClient();
        const quizTypes = [...QUESTION_TYPES];
        const PAGE_SIZE = 1000;
        const rows: QuestionSelectionIndexEntry[] = [];
        let offset = 0;

        while (true) {
          const { data, error } = await supabase
            .from("questions")
            .select(QUESTION_INDEX_COLUMNS)
            .eq("user_id", userId)
            .in("topic_id", missingTopicIds)
            .in("type", quizTypes)
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
            .range(offset, offset + PAGE_SIZE - 1);

          if (error) throw new Error(error.message);

          const chunk = (data ?? []) as Array<{
            id: string;
            topic_id: string;
            type: string;
            created_at: string;
          }>;
          for (const row of chunk) {
            if (quizTypes.includes(row.type as QuestionType)) {
              rows.push({
                id: row.id,
                topic_id: row.topic_id,
                type: row.type as QuestionType,
                created_at: row.created_at,
              });
            }
          }

          if (chunk.length < PAGE_SIZE) break;
          offset += PAGE_SIZE;
        }

        return { entries: rows, offlineFallback: false };
      })().finally(() => {
        inFlightSelectionIndexes.delete(batchKey);
      });

      inFlightSelectionIndexes.set(batchKey, batchPromise);
    }

    try {
      const pending = batchPromise;
      // It may fail after we stopped waiting, when nobody is listening any more.
      pending.catch(() => {});
      const { entries: fetched } = await fromNetwork(() => pending, {
        saved: savedShare(missingTopicIds, cachedBanks),
      });
      const byTopic = new Map<string, QuestionSelectionIndexEntry[]>();
      for (const tid of missingTopicIds) {
        byTopic.set(tid, []);
      }
      for (const item of fetched) {
        const list = byTopic.get(item.topic_id) ?? [];
        list.push(item);
        byTopic.set(item.topic_id, list);
      }
      for (const [tid, list] of byTopic.entries()) {
        collected.set(tid, list);
      }
    } catch {
      offlineFallback = true;
      for (const { topicId, cached } of cachedBanks) {
        if (!collected.has(topicId) && cached) {
          collected.set(
            topicId,
            cached.questions.filter(isQuizQuestionRecord).map((q) => ({
              id: q.id,
              topic_id: q.topic_id,
              type: q.type,
              created_at: q.created_at,
            }))
          );
        }
      }
    }
  }

  const allEntries: QuestionSelectionIndexEntry[] = [];
  for (const tid of uniqueTopicIds) {
    const list = collected.get(tid);
    if (list) allEntries.push(...list);
  }

  return { entries: allEntries, offlineFallback };
}

/**
 * Reads already-cached quiz question IDs per topic strictly from local IndexedDB
 * (zero network requests) so coverage indicators can intersect live cached IDs.
 */
export async function getCachedQuizQuestionIdsByTopic(
  userId: string,
  topicIds: string[]
): Promise<Map<string, Set<string>>> {
  const uniqueTopicIds = Array.from(new Set(topicIds.filter(Boolean)));
  const result = new Map<string, Set<string>>();
  if (uniqueTopicIds.length === 0) return result;

  const banks = await Promise.all(
    uniqueTopicIds.map(async (topicId) => ({
      topicId,
      cached: await getCachedTopicQuestions(userId, topicId),
    }))
  );

  for (const { topicId, cached } of banks) {
    if (!cached) continue;
    const ids = new Set<string>();
    for (const item of cached.questions) {
      if (isQuizQuestionRecord(item)) {
        ids.add(item.id);
      }
    }
    result.set(topicId, ids);
  }

  return result;
}

/**
 * Loads ONLY quiz-compatible questions (6 core quiz types).
 * Flashcard-only records (Basic, Cloze, Image Occlusion) are excluded automatically.
 */
export async function loadQuestionsForTopics(
  userId: string,
  topicIds: string[],
  catalog?: CatalogSnapshot | null,
  forceRefresh = false
): Promise<{ questions: QuestionRecord[]; offlineFallback: boolean }> {
  const { items, offlineFallback } = await loadStudyItemsForTopics(
    userId,
    topicIds,
    catalog,
    forceRefresh
  );
  return {
    questions: items.filter(isQuizQuestionRecord),
    offlineFallback,
  };
}

export async function loadQuestionsByIds(
  userId: string,
  questionIds: string[]
): Promise<{ questions: QuestionRecord[]; offlineFallback: boolean }> {
  const uniqueIds = Array.from(new Set(questionIds.filter(Boolean)));
  if (uniqueIds.length === 0) return { questions: [], offlineFallback: false };

  const banks = await getAllCachedQuestionBanks(userId);
  const cachedMap = new Map<string, QuestionRecord>();
  for (const bank of banks) {
    for (const q of bank.questions) {
      if (isQuizQuestionRecord(q)) {
        cachedMap.set(q.id, q);
      }
    }
  }

  const missingIds = uniqueIds.filter((id) => !cachedMap.has(id));
  let offlineFallback = false;

  if (missingIds.length > 0) {
    try {
      const { data, error } = await fromNetwork(
        async () => {
          const supabase = await signedInClient();
          return supabase
            .from("questions")
            .select(QUESTION_SELECT_COLUMNS)
            .eq("user_id", userId)
            .in("id", missingIds);
        },
        { saved: cachedMap.size > 0 ? "some" : "none" }
      );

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
 * Hybrid user-scoped search: searches cached subjects/topics/reviewers/questions/tags locally first,
 * and falls back to the indexed server-side `search_my_catalog` RPC when no local matches exist.
 */
export async function searchStudyContent(
  userId: string,
  query: string,
  catalog: CatalogSnapshot | null
): Promise<CatalogSearchResult[]> {
  const normalized = query.trim().toLowerCase();
  if (normalized.length < 2) return [];

  const results: CatalogSearchResult[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (item: CatalogSearchResult) => {
    const k = `${item.entity_type}:${item.entity_id}`;
    if (seenKeys.has(k)) return;
    seenKeys.add(k);
    results.push(item);
  };

  if (catalog && catalog.userId === userId) {
    const subjectById = new Map(catalog.subjects.map((s) => [s.id, s]));
    const topicById = new Map(catalog.topics.map((t) => [t.id, t]));

    for (const subject of catalog.subjects) {
      if (
        subject.name.toLowerCase().includes(normalized) ||
        (subject.description ?? "").toLowerCase().includes(normalized)
      ) {
        pushUnique({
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
        pushUnique({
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
      const tagMatch = (reviewer.tags ?? []).some((t) =>
        t.toLowerCase().includes(normalized)
      );
      if (reviewer.title.toLowerCase().includes(normalized) || tagMatch) {
        const topic = topicById.get(reviewer.topic_id);
        const subject = topic ? subjectById.get(topic.subject_id) : undefined;
        pushUnique({
          entity_type: "reviewer",
          entity_id: reviewer.id,
          title: reviewer.title,
          subtitle: [subject?.name, topic?.name].filter(Boolean).join(" · "),
          subject_id: topic?.subject_id ?? "",
          topic_id: reviewer.topic_id,
        });
      }
    }

    const cachedBanks = await getAllCachedQuestionBanks(userId);
    let questionMatches = 0;
    for (const bank of cachedBanks) {
      if (questionMatches >= 8) break;
      const topic = topicById.get(bank.topic_id);
      const subject = topic ? subjectById.get(topic.subject_id) : undefined;
      for (const q of bank.questions) {
        if (questionMatches >= 8) break;
        const tagMatch = (q.tags ?? []).some((t) =>
          t.toLowerCase().includes(normalized)
        );
        if (
          q.question.toLowerCase().includes(normalized) ||
          (q.explanation ?? "").toLowerCase().includes(normalized) ||
          tagMatch
        ) {
          pushUnique({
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

    if (results.length >= 6 || catalog.totals.questions === 0) {
      return results.slice(0, 16);
    }
  }

  if (isNetworkUnreachable()) return results.slice(0, 16);

  try {
    const { data } = await fromNetwork(
      async () => {
        const supabase = await signedInClient();
        return supabase.rpc("search_my_catalog", {
          search_query: normalized,
          result_limit: 16,
        });
      },
      { saved: "some" }
    );
    if (Array.isArray(data)) {
      for (const row of data as CatalogSearchResult[]) {
        pushUnique(row);
      }
    }
  } catch {
    // Offline: return local matches gathered so far
  }

  return results.slice(0, 16);
}
