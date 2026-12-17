import {
  loadReviewerContent,
  loadStudyItemsForTopics,
} from "@/lib/cache/repository";
import {
  getCachedReviewer,
  getCachedTopicQuestions,
} from "@/lib/cache/indexed-db";
import { listOutbox } from "@/lib/offline/outbox";
import { readStorageJson, writeStorageJson } from "@/lib/storage/local-store";
import type { CatalogSnapshot } from "@/types/database";

/** Most recently updated reviewers kept on the device for offline use. */
export const MAX_OFFLINE_REVIEWERS = 50;
/** Topics fetched per request, well under Supabase's 1,000-row page. */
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
  for (const reviewer of selectOfflineReviewers(catalog)) {
    pages.push(`/reviewers/${reviewer.id}`);
  }
  for (const subject of catalog.subjects) {
    pages.push(`/subjects/${subject.id}`);
  }
  for (const topic of catalog.topics) {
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

async function runLimited<T>(
  items: T[],
  limit: number,
  task: (item: T) => Promise<void>,
  shouldStop: () => boolean
): Promise<void> {
  const queue = [...items];
  const worker = async () => {
    while (queue.length > 0 && !shouldStop()) {
      const item = queue.shift() as T;
      try {
        await task(item);
      } catch {
        // One failed item never stops the rest.
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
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
 * Loads the editors that open on demand (reviewer, question, flashcard and
 * bulk import), so offline editing works even if they were never opened.
 * Returns every app bundle this page has loaded, for the service worker to keep.
 */
async function loadOnDemandEditors(): Promise<string[]> {
  await Promise.allSettled([
    import("@/components/reviewers/reviewer-editor-dialog"),
    import("@/components/questions/question-form-dialog"),
    import("@/components/questions/bulk-import-dialog"),
    import("@/components/flashcards/flashcard-editor-dialog"),
    import("@/components/editor/rich-text-editor"),
  ]);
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

let running: Promise<void> | null = null;

/**
 * Downloads what the app needs to work offline, while online: the content of
 * the most recent reviewers, every topic's questions and flashcards, and the
 * workspace pages themselves (through the service worker). Runs quietly in the
 * background and skips work that is already up to date.
 */
export function prepareOfflineAccess(
  userId: string,
  catalog: CatalogSnapshot,
  options?: { force?: boolean; isCancelled?: () => boolean }
): Promise<void> {
  if (running) return running;

  running = (async () => {
    if (typeof window === "undefined" || !navigator.onLine) return;
    if (isSaveDataOn() && !options?.force) return;

    // Offline edits sync first, so downloads never replace them on this device.
    if ((await listOutbox(userId)).some((op) => op.status === "pending")) return;

    const stop = () => !navigator.onLine || Boolean(options?.isCancelled?.());
    const previous = getOfflineSyncState(userId);
    const now = Date.now();
    const buildId = currentBuildId();

    // Pages are also due when the saved copies were cleared (sign-out, storage cleanup).
    const savedPages = await getSavedOfflinePageCount();
    const pagesMissing =
      savedPages !== null && savedPages < Math.min(previous?.pages ?? 1, OFFLINE_STATIC_PAGES.length);
    const pagesDue =
      options?.force ||
      pagesMissing ||
      !previous ||
      previous.buildId !== buildId ||
      previous.catalogVersion !== catalog.version ||
      now - previous.pagesAt > PAGE_REFRESH_INTERVAL_MS;

    const reviewers = selectOfflineReviewers(catalog);
    const topicIds = catalog.topics.map((t) => t.id);

    // Checked on every run: the comparison reads only IndexedDB, and only what
    // is missing (for example after sign-out) or changed is downloaded.
    const reviewersToFetch: typeof reviewers = [];
    for (const reviewer of reviewers) {
      const cached = await getCachedReviewer(userId, reviewer.id);
      if (!cached || cached.updated_at !== reviewer.updated_at) {
        reviewersToFetch.push(reviewer);
      }
    }
    await runLimited(
      reviewersToFetch,
      3,
      async (reviewer) => {
        await loadReviewerContent(userId, reviewer.id, reviewer.updated_at, true);
      },
      stop
    );

    const statByTopic = new Map(catalog.questionStats.map((s) => [s.topic_id, s]));
    const topicsToFetch: string[] = [];
    for (const topicId of topicIds) {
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
    await runLimited(
      batches,
      2,
      async (batch) => {
        await loadStudyItemsForTopics(userId, batch, catalog, true);
      },
      stop
    );
    if (stop()) return;
    const dataAt = Date.now();

    let pagesAt = previous?.pagesAt ?? 0;
    let pages = previous?.pages ?? 0;
    if (pagesDue && !stop()) {
      const pageList = buildOfflinePageList(catalog);
      // A new deployment or a day passing replaces the saved pages; otherwise
      // only pages not saved yet are fetched.
      const refresh =
        options?.force ||
        !previous ||
        previous.buildId !== buildId ||
        now - previous.pagesAt > PAGE_REFRESH_INTERVAL_MS;
      const assets = await loadOnDemandEditors();
      const result = await warmPagesInServiceWorker(pageList, Boolean(refresh), assets);
      if (result?.ok) {
        pagesAt = Date.now();
        pages = result.saved;
      }
    }

    writeStorageJson<OfflineSyncState>(stateKey(userId), {
      catalogVersion: catalog.version,
      buildId,
      dataAt,
      pagesAt,
      reviewers: reviewers.length,
      topics: topicIds.length,
      pages,
    });
  })().finally(() => {
    running = null;
  });

  return running;
}
