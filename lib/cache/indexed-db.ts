import type {
  CatalogSnapshot,
  ReviewerRow,
  RichTextDoc,
  StudyItemRecord,
} from "@/types/database";
import {
  clearAllImageCache,
  ensureImageCacheScopeForUser,
} from "@/lib/cache/image-cache";

const DB_NAME = "reviewer_webapp_cache_v2";
const DB_VERSION = 1;

const STORES = {
  meta: "meta",
  reviewers: "reviewers",
  questionBanks: "question_banks",
} as const;

export const DEFAULT_CACHE_TTL_MS = Number(
  process.env.NEXT_PUBLIC_CACHE_TTL_MS ?? 900_000
);

// Offline study keeps the reviewers and every topic's questions on the device.
export const MAX_CACHED_REVIEWERS = 200;
export const MAX_CACHED_TOPIC_BANKS = 300;

export interface CachedReviewerRecord {
  cacheKey: string;
  userId: string;
  id: string;
  topic_id: string;
  title: string;
  content: string;
  content_json?: RichTextDoc | null;
  tags?: string[];
  created_at: string;
  updated_at: string;
  cachedAt: number;
}

export interface CachedTopicQuestionBank {
  cacheKey: string;
  userId: string;
  topic_id: string;
  latest_updated_at: string;
  cachedAt: number;
  questions: StudyItemRecord[];
}

export interface CacheStats {
  hasCatalog: boolean;
  catalogCachedAt: number | null;
  reviewerCount: number;
  questionBankTopicCount: number;
  totalCachedQuestions: number;
}

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}

function catalogKey(userId: string): string {
  return `catalog:${userId}`;
}

function reviewerKey(userId: string, reviewerId: string): string {
  return `${userId}:${reviewerId}`;
}

function bankKey(userId: string, topicId: string): string {
  return `${userId}:${topicId}`;
}

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error("IndexedDB is not available"));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.meta)) {
        db.createObjectStore(STORES.meta);
      }
      if (!db.objectStoreNames.contains(STORES.reviewers)) {
        const store = db.createObjectStore(STORES.reviewers, {
          keyPath: "cacheKey",
        });
        store.createIndex("by_user", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.questionBanks)) {
        const store = db.createObjectStore(STORES.questionBanks, {
          keyPath: "cacheKey",
        });
        store.createIndex("by_user", "userId", { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Failed to open IndexedDB"));
    request.onblocked = () =>
      reject(new Error("IndexedDB open was blocked by another tab"));
  });
}

async function withStore<T>(
  storeName: (typeof STORES)[keyof typeof STORES],
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T | null> {
  if (!isIndexedDbAvailable()) return null;
  let db: IDBDatabase | null = null;
  try {
    db = await openCacheDb();
    return await new Promise<T>((resolve, reject) => {
      const tx = db!.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = action(store);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () =>
        reject(req.error ?? new Error("IndexedDB request failed"));
    });
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

export function isCacheFresh(
  cachedAt: number,
  ttlMs: number = DEFAULT_CACHE_TTL_MS
): boolean {
  return Date.now() - cachedAt < ttlMs;
}

/**
 * Ensures the browser's IndexedDB caches (content + private images) belong
 * exclusively to `userId`. Wipes all private cached content on account switch.
 */
export async function ensureCacheScopeForUser(userId: string): Promise<void> {
  const lastOwner = await withStore<string | undefined>(
    STORES.meta,
    "readonly",
    (store) => store.get("active_user_id")
  );

  if (lastOwner && lastOwner !== userId) {
    await clearAllContentCache();
  }

  await ensureImageCacheScopeForUser(userId);
  await withStore(STORES.meta, "readwrite", (store) =>
    store.put(userId, "active_user_id")
  );
}

// Catalog Snapshot (User-Scoped)
export async function getCachedCatalog(
  userId: string
): Promise<CatalogSnapshot | null> {
  const result = await withStore<CatalogSnapshot | undefined>(
    STORES.meta,
    "readonly",
    (store) => store.get(catalogKey(userId))
  );
  if (!result || result.userId !== userId) return null;
  return result;
}

export async function setCachedCatalog(
  userId: string,
  snapshot: CatalogSnapshot
): Promise<void> {
  await withStore(STORES.meta, "readwrite", (store) =>
    store.put({ ...snapshot, userId }, catalogKey(userId))
  );
}

export async function touchCachedCatalogTimestamp(
  userId: string
): Promise<void> {
  const existing = await getCachedCatalog(userId);
  if (!existing) return;
  await setCachedCatalog(userId, { ...existing, cachedAt: Date.now() });
}

/**
 * Marks the catalog as out of date. The next online load fetches it again,
 * while the old copy stays available offline (with any offline edits).
 */
export async function invalidateCatalogCache(userId: string): Promise<void> {
  const existing = await getCachedCatalog(userId);
  if (!existing) return;
  await setCachedCatalog(userId, { ...existing, cachedAt: 0, version: "" });
}

// Individual Reviewers (User-Scoped + Bounded)
export async function getCachedReviewer(
  userId: string,
  reviewerId: string
): Promise<CachedReviewerRecord | null> {
  const result = await withStore<CachedReviewerRecord | undefined>(
    STORES.reviewers,
    "readonly",
    (store) => store.get(reviewerKey(userId, reviewerId))
  );
  if (!result || result.userId !== userId) return null;
  return result;
}

export async function setCachedReviewer(
  userId: string,
  reviewer: Pick<
    ReviewerRow,
    | "id"
    | "topic_id"
    | "title"
    | "content"
    | "content_json"
    | "tags"
    | "created_at"
    | "updated_at"
  >
): Promise<void> {
  const record: CachedReviewerRecord = {
    cacheKey: reviewerKey(userId, reviewer.id),
    userId,
    id: reviewer.id,
    topic_id: reviewer.topic_id,
    title: reviewer.title,
    content: reviewer.content,
    content_json: reviewer.content_json ?? null,
    tags: reviewer.tags ?? [],
    created_at: reviewer.created_at,
    updated_at: reviewer.updated_at,
    cachedAt: Date.now(),
  };
  await withStore(STORES.reviewers, "readwrite", (store) => store.put(record));

  // Enforce bounded reviewer cache size per user (evict oldest)
  // Counting first avoids reading every saved reviewer on each save.
  const count = await withStore<number>(STORES.reviewers, "readonly", (store) =>
    store.index("by_user").count(userId)
  );
  if ((count ?? 0) > MAX_CACHED_REVIEWERS) {
    const userReviewers = await getUserCachedReviewers(userId);
    const toEvict = [...userReviewers]
      .sort((a, b) => a.cachedAt - b.cachedAt)
      .slice(0, userReviewers.length - MAX_CACHED_REVIEWERS);
    await Promise.all(toEvict.map((r) => deleteCachedReviewer(userId, r.id)));
  }
}

export async function getUserCachedReviewers(
  userId: string
): Promise<CachedReviewerRecord[]> {
  const all = await withStore<CachedReviewerRecord[]>(
    STORES.reviewers,
    "readonly",
    (store) => store.index("by_user").getAll(userId)
  );
  return all ?? [];
}

/**
 * Marks a reviewer as out of date: refetched on the next online load, still
 * readable offline.
 */
export async function invalidateCachedReviewer(
  userId: string,
  reviewerId: string
): Promise<void> {
  const existing = await getCachedReviewer(userId, reviewerId);
  if (!existing) return;
  await withStore(STORES.reviewers, "readwrite", (store) =>
    store.put({ ...existing, cachedAt: 0 })
  );
}

/** Removes a reviewer from the device (eviction, or deleted offline). */
export async function deleteCachedReviewer(
  userId: string,
  reviewerId: string
): Promise<void> {
  await withStore(STORES.reviewers, "readwrite", (store) =>
    store.delete(reviewerKey(userId, reviewerId))
  );
}

// Topic Study Item Banks (Quiz Questions + Flashcards — User-Scoped + Bounded)
export async function getCachedTopicQuestions(
  userId: string,
  topicId: string
): Promise<CachedTopicQuestionBank | null> {
  const result = await withStore<CachedTopicQuestionBank | undefined>(
    STORES.questionBanks,
    "readonly",
    (store) => store.get(bankKey(userId, topicId))
  );
  if (!result || result.userId !== userId) return null;
  return result;
}

export async function setCachedTopicQuestions(
  userId: string,
  topicId: string,
  questions: StudyItemRecord[],
  latestUpdatedAt: string
): Promise<void> {
  const record: CachedTopicQuestionBank = {
    cacheKey: bankKey(userId, topicId),
    userId,
    topic_id: topicId,
    latest_updated_at: latestUpdatedAt,
    cachedAt: Date.now(),
    questions,
  };
  await withStore(STORES.questionBanks, "readwrite", (store) =>
    store.put(record)
  );

  const count = await withStore<number>(STORES.questionBanks, "readonly", (store) =>
    store.index("by_user").count(userId)
  );
  if ((count ?? 0) > MAX_CACHED_TOPIC_BANKS) {
    const userBanks = await getAllCachedQuestionBanks(userId);
    const toEvict = [...userBanks]
      .sort((a, b) => a.cachedAt - b.cachedAt)
      .slice(0, userBanks.length - MAX_CACHED_TOPIC_BANKS);
    await Promise.all(
      toEvict.map((b) => deleteCachedTopicQuestions(userId, b.topic_id))
    );
  }
}

export async function getAllCachedQuestionBanks(
  userId: string
): Promise<CachedTopicQuestionBank[]> {
  const result = await withStore<CachedTopicQuestionBank[]>(
    STORES.questionBanks,
    "readonly",
    (store) => store.index("by_user").getAll(userId)
  );
  return result ?? [];
}

/**
 * Marks a topic's questions as out of date: refetched on the next online load,
 * still usable offline.
 */
export async function invalidateCachedTopicQuestions(
  userId: string,
  topicId: string
): Promise<void> {
  const existing = await getCachedTopicQuestions(userId, topicId);
  if (!existing) return;
  await withStore(STORES.questionBanks, "readwrite", (store) =>
    store.put({ ...existing, cachedAt: 0, latest_updated_at: "" })
  );
}

/** Removes a topic's questions from the device (eviction, or deleted offline). */
export async function deleteCachedTopicQuestions(
  userId: string,
  topicId: string
): Promise<void> {
  await withStore(STORES.questionBanks, "readwrite", (store) =>
    store.delete(bankKey(userId, topicId))
  );
}

export async function clearAllContentCache(): Promise<void> {
  await clearAllImageCache();
  if (!isIndexedDbAvailable()) return;
  let db: IDBDatabase | null = null;
  try {
    db = await openCacheDb();
    await Promise.all([
      new Promise<void>((resolve, reject) => {
        const tx = db!.transaction(STORES.meta, "readwrite");
        tx.objectStore(STORES.meta).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }),
      new Promise<void>((resolve, reject) => {
        const tx = db!.transaction(STORES.reviewers, "readwrite");
        tx.objectStore(STORES.reviewers).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }),
      new Promise<void>((resolve, reject) => {
        const tx = db!.transaction(STORES.questionBanks, "readwrite");
        tx.objectStore(STORES.questionBanks).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }),
    ]);
  } catch {
    // Ignore errors when clearing cache
  } finally {
    db?.close();
  }
}

export async function getCacheStats(userId: string): Promise<CacheStats> {
  const [catalog, reviewers, banks] = await Promise.all([
    getCachedCatalog(userId),
    getUserCachedReviewers(userId),
    getAllCachedQuestionBanks(userId),
  ]);

  const totalCachedQuestions = banks.reduce(
    (sum, bank) => sum + bank.questions.length,
    0
  );

  return {
    hasCatalog: Boolean(catalog),
    catalogCachedAt: catalog?.cachedAt ?? null,
    reviewerCount: reviewers.length,
    questionBankTopicCount: banks.length,
    totalCachedQuestions,
  };
}
