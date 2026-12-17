import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  clearAllContentCache,
  deleteCachedReviewer,
  deleteCachedTopicQuestions,
  ensureCacheScopeForUser,
  getCachedCatalog,
  getCachedReviewer,
  getCachedTopicQuestions,
  getCacheStats,
  invalidateCachedReviewer,
  invalidateCachedTopicQuestions,
  isCacheFresh,
  MAX_CACHED_REVIEWERS,
  setCachedCatalog,
  setCachedReviewer,
  setCachedTopicQuestions,
} from "@/lib/cache/indexed-db";
import type { CatalogSnapshot, QuestionRecord } from "@/types/database";

const USER_A = "00000000-0000-4000-8000-00000000000a";
const USER_B = "00000000-0000-4000-8000-00000000000b";

beforeEach(async () => {
  await clearAllContentCache();
});

describe("User-scoped IndexedDB caching layer", () => {
  it("stores and retrieves user-scoped catalog snapshots with TTL validation", async () => {
    await ensureCacheScopeForUser(USER_A);

    const snapshot: CatalogSnapshot = {
      userId: USER_A,
      version: "1700000000|1|1|1|1",
      cachedAt: Date.now(),
      subjects: [
        {
          id: "11111111-1111-4111-8111-111111111101",
          name: "Biology",
          description: null,
          cover_image_id: null,
          cover_position_x: 50,
          cover_position_y: 50,
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        },
      ],
      topics: [],
      reviewers: [],
      questionStats: [],
      totals: { subjects: 1, topics: 0, reviewers: 0, questions: 0 },
    };

    await setCachedCatalog(USER_A, snapshot);
    const cached = await getCachedCatalog(USER_A);
    expect(cached?.version).toBe(snapshot.version);
    expect(await getCachedCatalog(USER_B)).toBeNull();
    expect(isCacheFresh(cached!.cachedAt, 60_000)).toBe(true);
    expect(isCacheFresh(Date.now() - 120_000, 60_000)).toBe(false);
  });

  it("wipes private cached content when a different user signs in on the same browser", async () => {
    await ensureCacheScopeForUser(USER_A);

    const reviewerId = "33333333-3333-4333-8333-333333333101";
    const topicId = "22222222-2222-4222-8222-222222222101";

    await setCachedReviewer(USER_A, {
      id: reviewerId,
      topic_id: topicId,
      title: "Private Notes",
      content: "## Confidential User A Notes",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    });

    expect((await getCachedReviewer(USER_A, reviewerId))?.title).toBe(
      "Private Notes"
    );

    // Account switch wipes User A's cached study content completely
    await ensureCacheScopeForUser(USER_B);

    expect(await getCachedReviewer(USER_A, reviewerId)).toBeNull();
    expect(await getCachedReviewer(USER_B, reviewerId)).toBeNull();
  });

  it("caches and invalidates individual reviewer content and topic question banks", async () => {
    await ensureCacheScopeForUser(USER_A);

    const reviewerId = "33333333-3333-4333-8333-333333333101";
    const topicId = "22222222-2222-4222-8222-222222222101";

    await setCachedReviewer(USER_A, {
      id: reviewerId,
      topic_id: topicId,
      title: "Cellular Respiration",
      content: "## Glycolysis",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    });

    const sampleQ: QuestionRecord = {
      id: "44444444-4444-4444-8444-444444444101",
      user_id: USER_A,
      topic_id: topicId,
      type: "true_or_false",
      question: "ATP is cellular energy currency.",
      choices: null,
      answer: { correct: true },
      explanation: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };

    await setCachedTopicQuestions(
      USER_A,
      topicId,
      [sampleQ],
      "2026-01-01T00:00:00Z"
    );

    const stats = await getCacheStats(USER_A);
    expect(stats.reviewerCount).toBe(1);
    expect(stats.totalCachedQuestions).toBe(1);

    expect((await getCachedReviewer(USER_A, reviewerId))?.content).toBe(
      "## Glycolysis"
    );
    expect(
      (await getCachedTopicQuestions(USER_A, topicId))?.questions
    ).toHaveLength(1);

    await invalidateCachedReviewer(USER_A, reviewerId);
    await invalidateCachedTopicQuestions(USER_A, topicId);

    // Invalidated copies are refetched online but stay readable offline.
    const staleReviewer = await getCachedReviewer(USER_A, reviewerId);
    expect(staleReviewer?.content).toBe("## Glycolysis");
    expect(isCacheFresh(staleReviewer!.cachedAt)).toBe(false);
    const staleBank = await getCachedTopicQuestions(USER_A, topicId);
    expect(staleBank?.questions).toHaveLength(1);
    expect(isCacheFresh(staleBank!.cachedAt)).toBe(false);

    await deleteCachedReviewer(USER_A, reviewerId);
    await deleteCachedTopicQuestions(USER_A, topicId);
    expect(await getCachedReviewer(USER_A, reviewerId)).toBeNull();
    expect(await getCachedTopicQuestions(USER_A, topicId)).toBeNull();
  });

  it("enforces bounded reviewer cache eviction per user", async () => {
    await ensureCacheScopeForUser(USER_A);
    const topicId = "22222222-2222-4222-8222-222222222101";

    for (let i = 0; i < MAX_CACHED_REVIEWERS + 3; i++) {
      await setCachedReviewer(USER_A, {
        id: `rev-${i}`,
        topic_id: topicId,
        title: `Note ${i}`,
        content: `Body ${i}`,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      });
    }

    const stats = await getCacheStats(USER_A);
    expect(stats.reviewerCount).toBe(MAX_CACHED_REVIEWERS);
  });
});
