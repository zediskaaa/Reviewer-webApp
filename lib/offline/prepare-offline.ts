import {
  loadReviewerContent,
  loadStudyItemsForTopics,
} from "@/lib/cache/repository";
import {
  MAX_CACHED_REVIEWERS,
  getAllCachedQuestionBanks,
  getCachedReviewer,
  getCachedTopicQuestions,
  getUserCachedReviewers,
} from "@/lib/cache/indexed-db";
import { MAX_CACHED_IMAGES } from "@/lib/cache/image-cache";
import { downloadStudyImage } from "@/lib/images/storage";
import { readStorageJson, writeStorageJson } from "@/lib/storage/local-store";
import type { CatalogSnapshot } from "@/types/database";

/** Most recently updated reviewers kept on the device for offline use. */
export const MAX_OFFLINE_REVIEWERS = MAX_CACHED_REVIEWERS;
/**
 * Pages hold no study data, only the app shell, and the service worker opens
 * any other reviewer, subject or topic from a saved page of the same kind. So
 * only some of each are saved, which keeps the download quick.
 */
const MAX_PAGES_PER_KIND = 30;
const TOPIC_BATCH_SIZE = 5;
/** A full refresh of saved pages at most this often, or on a new deployment. */
const PAGE_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** Workspace pages that open without a connection (see public/sw.js). */
export const OFFLINE_STATIC_PAGES = [
  "/",
  "/subjects",
  "/reviewers",
  "/flashcards",
  "/memorize",
  "/quiz",
  "/mistakes",
  "/bookmarks",
  "/settings",
] as const;

export interface OfflineSyncState {
  catalogVersion: string;
  buildId: string;
  dataAt: number;
  pagesAt: number;
  reviewers: number;
  topics: number;
  pages: number;
  images?: number;
  /** Items that could not be saved; they are tried again on the next run. */
  failed?: number;
}

function stateKey(userId: string): string {
  return `folionz:offline-sync:${userId}`;
}

export function getOfflineSyncState(userId: string): OfflineSyncState | null {
  return readStorageJson<OfflineSyncState | null>(stateKey(userId), null);
}

function currentBuildId(): string {
  return process.env.NEXT_PUBLIC_BUILD_ID ?? "local";
}

/** Reviewers to keep offline: the most recently updated first. */
export function selectOfflineReviewers(
  catalog: CatalogSnapshot
): CatalogSnapshot["reviewers"] {
  return [...catalog.reviewers]
    .sort((a, b) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0))
    .slice(0, MAX_OFFLINE_REVIEWERS);
}

/** Every page the service worker should keep for this catalog. */
export function buildOfflinePageList(catalog: CatalogSnapshot): string[] {
  const pages: string[] = [...OFFLINE_STATIC_PAGES];
  for (const reviewer of selectOfflineReviewers(catalog).slice(0, MAX_PAGES_PER_KIND)) {
    pages.push(`/reviewers/${reviewer.id}`);
  }
  for (const subject of catalog.subjects.slice(0, MAX_PAGES_PER_KIND)) {
    pages.push(`/subjects/${subject.id}`);
  }
  for (const topic of catalog.topics.slice(0, MAX_PAGES_PER_KIND)) {
    pages.push(`/subjects/${topic.subject_id}/topics/${topic.id}`);
  }
  return pages;
}

function isSaveDataOn(): boolean {
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection;
  return Boolean(connection?.saveData);
}

/** Runs `task` over the items, a few at a time. Returns how many failed. */
async function runLimited<T>(
  items: T[],
  limit: number,
  /** Resolves to false when the item could not be saved. */
  task: (item: T) => Promise<boolean>,
  shouldStop: () => boolean
): Promise<number> {
  const queue = [...items];
  let saved = 0;
  const worker = async () => {
    while (queue.length > 0 && !shouldStop()) {
      const item = queue.shift() as T;
      try {
        if (await task(item)) saved += 1;
      } catch {
        // One failed item never stops the rest.
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return items.length - saved;
}

interface WarmPagesResult {
  ok: boolean;
  saved: number;
  failed: number;
}

/** Sends a message to the active service worker and waits for its reply. */
async function askServiceWorker<T>(
  message: Record<string, unknown>,
  timeoutMs: number
): Promise<T | null> {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  const worker = registration?.active;
  if (!worker) return null;

  return new Promise<T | null>((resolve) => {
    const channel = new MessageChannel();
    const timer = window.setTimeout(() => resolve(null), timeoutMs);
    channel.port1.onmessage = (event: MessageEvent<T>) => {
      window.clearTimeout(timer);
      resolve(event.data ?? null);
    };
    worker.postMessage(message, [channel.port2]);
  });
}

/** Number of pages the service worker has saved, or null without one. */
export async function getSavedOfflinePageCount(): Promise<number | null> {
  const reply = await askServiceWorker<{ ok: boolean; pages: number }>(
    { type: "GET_OFFLINE_STATUS" },
    5000
  );
  return reply?.ok ? reply.pages : null;
}

function warmPagesInServiceWorker(
  pages: string[],
  refresh: boolean,
  assets: string[]
): Promise<WarmPagesResult | null> {
  // Generous: ~100 pages two at a time on a slow phone connection.
  return askServiceWorker<WarmPagesResult>(
    { type: "WARM_PAGES", urls: pages, keep: pages, refresh, assets },
    5 * 60 * 1000
  );
}

/**
 * Every app bundle this page has loaded, for the service worker to keep, so
 * the study screens still have their code offline.
 */
function collectLoadedAssets(): string[] {
  const assets = new Set<string>();
  for (const entry of performance.getEntriesByType("resource")) {
    try {
      const url = new URL(entry.name);
      if (url.origin === window.location.origin && url.pathname.startsWith("/_next/static/")) {
        assets.add(url.pathname + url.search);
      }
    } catch {
      // Ignore entries that are not URLs.
    }
  }
  return Array.from(assets);
}

/** Images used by the saved reviewers, questions and subject covers. */
async function collectImageIds(
  userId: string,
  catalog: CatalogSnapshot
): Promise<string[]> {
  const ids = new Set<string>();
  for (const subject of catalog.subjects) {
    if (subject.cover_image_id) ids.add(subject.cover_image_id);
  }
  const scan = (content: unknown) => {
    const json = JSON.stringify(content) ?? "";
    for (const match of json.matchAll(/"imageId":"([0-9a-f-]{36})"/gi)) {
      ids.add(match[1] as string);
    }
  };
  for (const reviewer of await getUserCachedReviewers(userId)) {
    scan(reviewer.content_json);
  }
  for (const bank of await getAllCachedQuestionBanks(userId)) {
    scan(bank.questions);
  }
  return Array.from(ids).slice(0, MAX_CACHED_IMAGES);
}

let running: Promise<OfflineSyncState | null> | null = null;
let generation = 0;

/** Stops a running download, so nothing is saved again after signing out. */
export function stopOfflinePreparation(): void {
  generation += 1;
}

/**
 * Downloads what the app needs to work offline, while online: the content of
 * the most recent reviewers, every topic's questions and flashcards, their
 * images, and the workspace pages themselves (through the service worker).
 * Runs quietly in the background and skips work that is already up to date.
 *
 * Resolves to what is saved, or null when the download did not finish.
 */
export function prepareOfflineAccess(
  userId: string,
  catalog: CatalogSnapshot,
  options?: { force?: boolean }
): Promise<OfflineSyncState | null> {
  const force = Boolean(options?.force);
  if (running && !force) return running;

  // "Download now" must do its own full run, not settle for a background one.
  const before: Promise<unknown> = running ?? Promise.resolve();
  const current = before
    .catch(() => {})
    .then(() => runPreparation(userId, catalog, force))
    .finally(() => {
      if (running === current) running = null;
    });
  running = current;
  return current;
}

async function runPreparation(
  userId: string,
  catalog: CatalogSnapshot,
  force: boolean
): Promise<OfflineSyncState | null> {
  if (typeof window === "undefined" || !navigator.onLine) return null;
  if (isSaveDataOn() && !force) return null;

  const startedGeneration = generation;
  const stop = () => !navigator.onLine || generation !== startedGeneration;
  const previous = getOfflineSyncState(userId);
  const now = Date.now();
  const buildId = currentBuildId();

  // Pages are also due when the saved copies were cleared (sign-out, storage cleanup).
  const pageList = buildOfflinePageList(catalog);
  const savedPages = await getSavedOfflinePageCount();
  const pagesMissing = savedPages !== null && savedPages < pageList.length;
  const refreshPages =
    force ||
    !previous ||
    previous.buildId !== buildId ||
    now - previous.pagesAt > PAGE_REFRESH_INTERVAL_MS;
  const pagesDue =
    refreshPages || pagesMissing || previous.catalogVersion !== catalog.version;

  const reviewers = selectOfflineReviewers(catalog);

  // Checked on every run: the comparison reads only IndexedDB, and only what
  // is missing (for example after sign-out) or changed is downloaded.
  const reviewersToFetch: typeof reviewers = [];
  for (const reviewer of reviewers) {
    const cached = await getCachedReviewer(userId, reviewer.id);
    if (!cached || cached.updated_at !== reviewer.updated_at) {
      reviewersToFetch.push(reviewer);
    }
  }
  const failedReviewers = await runLimited(
    reviewersToFetch,
    3,
    async (reviewer) => {
      const res = await loadReviewerContent(userId, reviewer.id, reviewer.updated_at, true);
      return res.source === "network";
    },
    stop
  );

  const statByTopic = new Map(catalog.questionStats.map((s) => [s.topic_id, s]));
  const topicsToFetch: string[] = [];
  for (const { id: topicId } of catalog.topics) {
    const stat = statByTopic.get(topicId);
    const count = Number(stat?.flashcard_count ?? stat?.question_count ?? 0);
    if (!stat || count === 0) continue;
    const cached = await getCachedTopicQuestions(userId, topicId);
    if (!cached || cached.latest_updated_at !== stat.latest_updated_at) {
      topicsToFetch.push(topicId);
    }
  }
  const batches: string[][] = [];
  for (let i = 0; i < topicsToFetch.length; i += TOPIC_BATCH_SIZE) {
    batches.push(topicsToFetch.slice(i, i + TOPIC_BATCH_SIZE));
  }
  const failedBatches = await runLimited(
    batches,
    2,
    async (batch) => {
      const res = await loadStudyItemsForTopics(userId, batch, catalog, true);
      return !res.offlineFallback;
    },
    stop
  );

  let images = previous?.images ?? 0;
  let failedImages = 0;
  if (
    pagesDue ||
    previous?.images === undefined ||
    previous.failed ||
    reviewersToFetch.length > 0 ||
    topicsToFetch.length > 0
  ) {
    const imageIds = await collectImageIds(userId, catalog);
    failedImages = await runLimited(
      imageIds,
      3,
      (imageId) => downloadStudyImage(userId, imageId),
      stop
    );
    images = imageIds.length - failedImages;
  }

  if (stop()) return null;
  const dataAt = Date.now();

  let pagesAt = previous?.pagesAt ?? 0;
  let pages = previous?.pages ?? 0;
  let savedBuildId = previous?.buildId ?? "";
  let failedPages = 0;
  if (pagesDue) {
    // A new deployment or a day passing replaces the saved pages; otherwise
    // only pages not saved yet are fetched.
    const result = await warmPagesInServiceWorker(
      pageList,
      refreshPages,
      collectLoadedAssets()
    );
    if (result?.ok) {
      pages = result.saved;
      failedPages = result.failed;
    } else {
      failedPages = pageList.length;
    }
    // Only a complete set counts as refreshed, so a partial one is tried again.
    if (failedPages === 0) {
      pagesAt = Date.now();
      savedBuildId = buildId;
    }
  }
  if (stop()) return null;

  const state: OfflineSyncState = {
    catalogVersion: catalog.version,
    buildId: savedBuildId,
    dataAt,
    pagesAt,
    reviewers: reviewers.length - failedReviewers,
    topics: catalog.topics.length,
    pages,
    images,
    failed: failedReviewers + failedBatches + failedImages + failedPages,
  };
  writeStorageJson<OfflineSyncState>(stateKey(userId), state);
  return state;
}
