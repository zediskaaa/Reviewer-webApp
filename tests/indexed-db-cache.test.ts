import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  clearAllContentCache,
  getCachedCatalog,
  getCachedReviewer,
  getCachedTopicQuestions,
  getCacheStats,
  invalidateCachedReviewer,
  invalidateCachedTopicQuestions,
  isCacheFresh,
  setCachedCatalog,
  setCachedReviewer,
  setCachedTopicQuestions,
} from "@/lib/cache/indexed-db";
import type { CatalogSnapshot, QuestionRecord } from "@/types/database";

beforeEach(async () => {
  await clearAllContentCache();
});

describe("IndexedDB caching layer", () => {
  it("stores and retrieves catalog snapshots with TTL validation", async () => {
    const snapshot: CatalogSnapshot = {
      version: "1700000000|1|1|1|1",
      cachedAt: Date.now(),
      subjects: [
        {
          id: "11111111-1111-4111-8111-111111111101",
          name: "Biology",
          description: null,
          updated_at: "2026-01-01T00:00:00Z",
        },
      ],
      topics: [],
      reviewers: [],
      questionStats: [],
      totals: { subjects: 1, topics: 0, reviewers: 0, questions: 0 },
    };

    await setCachedCatalog(snapshot);
    const cached = await getCachedCatalog();
    expect(cached?.version).toBe(snapshot.version);
    expect(isCacheFresh(cached!.cachedAt, 60_000)).toBe(true);
    expect(isCacheFresh(Date.now() - 120_000, 60_000)).toBe(false);
  });

  it("caches and invalidates individual reviewer content and topic question banks", async () => {
    const reviewerId = "33333333-3333-4333-8333-333333333101";
    const topicId = "22222222-2222-4222-8222-222222222101";

    await setCachedReviewer({
      id: reviewerId,
      topic_id: topicId,
      title: "Cellular Respiration",
      content: "## Glycolysis",
      updated_at: "2026-01-01T00:00:00Z",
    });

    const sampleQ: QuestionRecord = {
      id: "44444444-4444-4444-8444-444444444101",
      topic_id: topicId,
      type: "true_or_false",
      question: "ATP is cellular energy currency.",
      choices: null,
      answer: { correct: true },
      explanation: null,
      is_published: true,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };

    await setCachedTopicQuestions(topicId, [sampleQ], "2026-01-01T00:00:00Z");

    const stats = await getCacheStats();
    expect(stats.reviewerCount).toBe(1);
    expect(stats.totalCachedQuestions).toBe(1);

    expect((await getCachedReviewer(reviewerId))?.content).toBe("## Glycolysis");
    expect((await getCachedTopicQuestions(topicId))?.questions).toHaveLength(1);

    await invalidateCachedReviewer(reviewerId);
    await invalidateCachedTopicQuestions(topicId);

    expect(await getCachedReviewer(reviewerId)).toBeNull();
    expect(await getCachedTopicQuestions(topicId)).toBeNull();
  });
});
