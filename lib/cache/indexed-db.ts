import type {
  CatalogSnapshot,
  QuestionRecord,
  ReviewerRow,
} from "@/types/database";

const DB_NAME = "reviewer_webapp_cache";
const DB_VERSION = 1;

const STORES = {
  meta: "meta",
  reviewers: "reviewers",
  questionBanks: "question_banks",
} as const;

export const DEFAULT_CACHE_TTL_MS = Number(
  process.env.NEXT_PUBLIC_CACHE_TTL_MS ?? 900_000
);

export interface CachedReviewerRecord {
  id: string;
  topic_id: string;
  title: string;
  content: string;
  updated_at: string;
  cachedAt: number;
}

export interface CachedTopicQuestionBank {
  topic_id: string;
  latest_updated_at: string;
  cachedAt: number;
  questions: QuestionRecord[];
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
        db.createObjectStore(STORES.reviewers, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORES.questionBanks)) {
        db.createObjectStore(STORES.questionBanks, { keyPath: "topic_id" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open IndexedDB"));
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
      req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
    });
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

export function isCacheFresh(cachedAt: number, ttlMs: number = DEFAULT_CACHE_TTL_MS): boolean {
  return Date.now() - cachedAt < ttlMs;
}

// Catalog Snapshot
export async function getCachedCatalog(): Promise<CatalogSnapshot | null> {
  const result = await withStore<CatalogSnapshot | undefined>(
    STORES.meta,
    "readonly",
    (store) => store.get("catalog")
  );
  return result ?? null;
}

export async function setCachedCatalog(snapshot: CatalogSnapshot): Promise<void> {
  await withStore(STORES.meta, "readwrite", (store) => store.put(snapshot, "catalog"));
}

export async function touchCachedCatalogTimestamp(): Promise<void> {
  const existing = await getCachedCatalog();
  if (!existing) return;
  await setCachedCatalog({ ...existing, cachedAt: Date.now() });
}

// Individual Reviewers
export async function getCachedReviewer(
  reviewerId: string
): Promise<CachedReviewerRecord | null> {
  const result = await withStore<CachedReviewerRecord | undefined>(
    STORES.reviewers,
    "readonly",
    (store) => store.get(reviewerId)
  );
  return result ?? null;
}

export async function setCachedReviewer(
  reviewer: Pick<ReviewerRow, "id" | "topic_id" | "title" | "content" | "updated_at">
): Promise<void> {
  const record: CachedReviewerRecord = {
    id: reviewer.id,
    topic_id: reviewer.topic_id,
    title: reviewer.title,
    content: reviewer.content,
    updated_at: reviewer.updated_at,
    cachedAt: Date.now(),
  };
  await withStore(STORES.reviewers, "readwrite", (store) => store.put(record));
}

export async function invalidateCachedReviewer(reviewerId: string): Promise<void> {
  await withStore(STORES.reviewers, "readwrite", (store) => store.delete(reviewerId));
}

// Topic Question Banks
export async function getCachedTopicQuestions(
  topicId: string
): Promise<CachedTopicQuestionBank | null> {
  const result = await withStore<CachedTopicQuestionBank | undefined>(
    STORES.questionBanks,
    "readonly",
    (store) => store.get(topicId)
  );
  return result ?? null;
}

export async function setCachedTopicQuestions(
  topicId: string,
  questions: QuestionRecord[],
  latestUpdatedAt: string
): Promise<void> {
  const record: CachedTopicQuestionBank = {
    topic_id: topicId,
    latest_updated_at: latestUpdatedAt,
    cachedAt: Date.now(),
    questions,
  };
  await withStore(STORES.questionBanks, "readwrite", (store) => store.put(record));
}

export async function getAllCachedQuestionBanks(): Promise<CachedTopicQuestionBank[]> {
  const result = await withStore<CachedTopicQuestionBank[]>(
    STORES.questionBanks,
    "readonly",
    (store) => store.getAll()
  );
  return result ?? [];
}

export async function invalidateCachedTopicQuestions(topicId: string): Promise<void> {
  await withStore(STORES.questionBanks, "readwrite", (store) => store.delete(topicId));
}

export async function invalidateCatalogCache(): Promise<void> {
  await withStore(STORES.meta, "readwrite", (store) => store.delete("catalog"));
}

export async function clearAllContentCache(): Promise<void> {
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

export async function getCacheStats(): Promise<CacheStats> {
  const [catalog, reviewers, banks] = await Promise.all([
    getCachedCatalog(),
    withStore<CachedReviewerRecord[]>(STORES.reviewers, "readonly", (s) => s.getAll()),
    getAllCachedQuestionBanks(),
  ]);

  const totalCachedQuestions = banks.reduce(
    (sum, bank) => sum + bank.questions.length,
    0
  );

  return {
    hasCatalog: Boolean(catalog),
    catalogCachedAt: catalog?.cachedAt ?? null,
    reviewerCount: reviewers?.length ?? 0,
    questionBankTopicCount: banks.length,
    totalCachedQuestions,
  };
}
