import { isOffline } from "@/lib/offline/connection";

const IMAGE_CACHE_DB_NAME = "reviewer_webapp_images_v1";
const IMAGE_CACHE_DB_VERSION = 1;

const STORES = {
  meta: "meta",
  blobs: "blobs",
} as const;

// Room for a full account (20 MB of images), so downloads are never evicted.
export const MAX_CACHED_IMAGES = 200;
export const MAX_CACHED_IMAGE_BYTES = 24 * 1024 * 1024; // 24 MB local LRU cap
export const IMAGE_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface CachedImageRecord {
  cacheKey: string;
  userId: string;
  imageId: string;
  storagePath: string;
  mimeType: string;
  byteSize: number;
  width: number;
  height: number;
  blob: Blob;
  cachedAt: number;
  lastAccessedAt: number;
}

export interface ImageCacheStats {
  count: number;
  totalBytes: number;
}

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}

function makeKey(userId: string, imageId: string): string {
  return `${userId}:${imageId}`;
}

function isRecordExpired(record: CachedImageRecord, now = Date.now()): boolean {
  // Offline there is nothing to replace it with, so an old copy still counts.
  return !isOffline() && now - record.cachedAt > IMAGE_CACHE_TTL_MS;
}

function openImageDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error("IndexedDB is not available"));
      return;
    }

    const req = indexedDB.open(IMAGE_CACHE_DB_NAME, IMAGE_CACHE_DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.meta)) {
        db.createObjectStore(STORES.meta);
      }
      if (!db.objectStoreNames.contains(STORES.blobs)) {
        const store = db.createObjectStore(STORES.blobs, { keyPath: "cacheKey" });
        store.createIndex("by_user", "userId", { unique: false });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error("Failed to open image cache DB"));
    req.onblocked = () =>
      reject(new Error("Image cache IndexedDB open was blocked"));
  });
}

async function withImageStore<T>(
  storeName: (typeof STORES)[keyof typeof STORES],
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T | null> {
  if (!isIndexedDbAvailable()) return null;
  let db: IDBDatabase | null = null;
  try {
    db = await openImageDb();
    return await new Promise<T>((resolve, reject) => {
      const tx = db!.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = action(store);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () =>
        reject(req.error ?? new Error("Image cache request failed"));
    });
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

export async function ensureImageCacheScopeForUser(
  userId: string
): Promise<void> {
  const owner = await withImageStore<string | undefined>(
    STORES.meta,
    "readonly",
    (store) => store.get("active_user_id")
  );
  if (owner && owner !== userId) {
    await clearAllImageCache();
  }
  await withImageStore(STORES.meta, "readwrite", (store) =>
    store.put(userId, "active_user_id")
  );
}

export async function getUserCachedImages(
  userId: string,
  now = Date.now()
): Promise<CachedImageRecord[]> {
  const list = await withImageStore<CachedImageRecord[]>(
    STORES.blobs,
    "readonly",
    (store) => store.index("by_user").getAll(userId)
  );
  if (!list || list.length === 0) return [];

  const valid: CachedImageRecord[] = [];
  const expiredIds: string[] = [];

  for (const item of list) {
    if (isRecordExpired(item, now)) {
      expiredIds.push(item.imageId);
    } else {
      valid.push(item);
    }
  }

  if (expiredIds.length > 0) {
    void Promise.all(
      expiredIds.map((id) => deleteCachedImageBlob(userId, id))
    );
  }

  return valid;
}

export async function getCachedImageBlob(
  userId: string,
  imageId: string,
  now = Date.now()
): Promise<CachedImageRecord | null> {
  const record = await withImageStore<CachedImageRecord | undefined>(
    STORES.blobs,
    "readonly",
    (store) => store.get(makeKey(userId, imageId))
  );
  if (!record || record.userId !== userId) return null;

  if (isRecordExpired(record, now)) {
    await deleteCachedImageBlob(userId, imageId);
    return null;
  }

  // Touch LRU timestamp asynchronously without blocking render
  const updated: CachedImageRecord = {
    ...record,
    lastAccessedAt: now,
  };
  void withImageStore(STORES.blobs, "readwrite", (store) => store.put(updated));

  return record;
}

export async function setCachedImageBlob(
  userId: string,
  entry: Omit<
    CachedImageRecord,
    "cacheKey" | "userId" | "cachedAt" | "lastAccessedAt" | "storagePath"
  > & { storagePath?: string },
  now = Date.now()
): Promise<void> {
  await ensureImageCacheScopeForUser(userId);
  const record: CachedImageRecord = {
    cacheKey: makeKey(userId, entry.imageId),
    userId,
    imageId: entry.imageId,
    storagePath: entry.storagePath ?? "",
    mimeType: entry.mimeType,
    byteSize: entry.byteSize,
    width: entry.width,
    height: entry.height,
    blob: entry.blob,
    cachedAt: now,
    lastAccessedAt: now,
  };

  await withImageStore(STORES.blobs, "readwrite", (store) => store.put(record));

  // Enforce bounded LRU cache (max count AND max total bytes)
  const existing = await getUserCachedImages(userId, now);
  let totalBytes = existing.reduce((sum, item) => sum + item.byteSize, 0);
  if (
    existing.length <= MAX_CACHED_IMAGES &&
    totalBytes <= MAX_CACHED_IMAGE_BYTES
  ) {
    return;
  }

  const orderedOldestFirst = [...existing].sort(
    (a, b) => a.lastAccessedAt - b.lastAccessedAt
  );
  const toEvict: CachedImageRecord[] = [];
  let remainingCount = existing.length;

  for (const item of orderedOldestFirst) {
    if (
      remainingCount <= MAX_CACHED_IMAGES &&
      totalBytes <= MAX_CACHED_IMAGE_BYTES
    ) {
      break;
    }
    if (item.imageId === entry.imageId) continue;
    toEvict.push(item);
    remainingCount -= 1;
    totalBytes -= item.byteSize;
  }

  if (toEvict.length > 0) {
    await Promise.all(
      toEvict.map((item) => deleteCachedImageBlob(userId, item.imageId))
    );
  }
}

export async function deleteCachedImageBlob(
  userId: string,
  imageId: string
): Promise<void> {
  await withImageStore(STORES.blobs, "readwrite", (store) =>
    store.delete(makeKey(userId, imageId))
  );
}

export async function clearAllImageCache(): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  let db: IDBDatabase | null = null;
  try {
    db = await openImageDb();
    await Promise.all([
      new Promise<void>((resolve, reject) => {
        const tx = db!.transaction(STORES.meta, "readwrite");
        tx.objectStore(STORES.meta).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }),
      new Promise<void>((resolve, reject) => {
        const tx = db!.transaction(STORES.blobs, "readwrite");
        tx.objectStore(STORES.blobs).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }),
    ]);
  } catch {
    // Ignore cache wipe errors on restricted storage environments
  } finally {
    db?.close();
  }
}

export async function getImageCacheStats(
  userId: string
): Promise<ImageCacheStats> {
  const list = await getUserCachedImages(userId);
  return {
    count: list.length,
    totalBytes: list.reduce((sum, item) => sum + item.byteSize, 0),
  };
}
