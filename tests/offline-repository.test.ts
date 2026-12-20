import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCachedCatalog, setCachedCatalog } from "@/lib/cache/indexed-db";
import { loadCatalog, loadStudyItemsForTopics } from "@/lib/cache/repository";
import type { CatalogSnapshot } from "@/types/database";

const db = vi.hoisted(() => ({
  signedIn: true,
  tables: {} as Record<string, unknown[]>,
  rpcError: null as { message: string; code?: string } | null,
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getSession: async () => ({
        data: { session: db.signedIn ? { user: { id: "u1" } } : null },
        error: null,
      }),
    },
    rpc: async () => ({ data: db.rpcError ? null : [], error: db.rpcError }),
    from(table: string) {
      // Like Supabase: never more than 1,000 rows per request.
      let range = [0, 999] as [number, number];
      const query: Record<string, unknown> = {};
      for (const name of ["select", "eq", "in", "order", "limit"]) query[name] = () => query;
      query.range = (from: number, to: number) => {
        range = [from, Math.min(to, from + 999)];
        return query;
      };
      query.then = (resolve: (value: unknown) => unknown) =>
        Promise.resolve({
          data: (db.tables[table] ?? []).slice(range[0], range[1] + 1),
          error: null,
        }).then(resolve);
      return query;
    },
  }),
}));

const USER = "00000000-0000-4000-8000-0000000000aa";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const savedCatalog = {
  userId: USER,
  version: "v-saved",
  cachedAt: 1,
  subjects: [{ id: uuid(1), name: "Anatomy" }],
  topics: [{ id: uuid(2), subject_id: uuid(1), name: "Bones" }],
  reviewers: [],
  questionStats: [],
  totals: { subjects: 1, topics: 1, reviewers: 0, questions: 3 },
} as unknown as CatalogSnapshot;

describe("Keeping the saved copy safe", () => {
  beforeEach(async () => {
    db.signedIn = true;
    db.rpcError = null;
    db.tables = {};
    await setCachedCatalog(USER, savedCatalog);
  });

  it("never replaces the saved library with empty lists when the login expired", async () => {
    db.signedIn = false;
    const result = await loadCatalog(USER, { forceRefresh: true });
    expect(result.source).toBe("offline-cache");
    expect(result.snapshot.subjects).toHaveLength(1);
    expect((await getCachedCatalog(USER))?.subjects).toHaveLength(1);
  });

  it("never saves a library without its question counts", async () => {
    db.rpcError = { message: "Failed to fetch" };
    await loadCatalog(USER, { forceRefresh: true });
    expect((await getCachedCatalog(USER))?.version).toBe("v-saved");
  });

  it("saves every question of a topic with more than 1,000 of them", async () => {
    db.tables.questions = Array.from({ length: 1205 }, (_, i) => ({
      id: uuid(1000 + i),
      topic_id: uuid(2),
      user_id: USER,
      type: "identification",
      question: `Question ${i}`,
      question_json: null,
      choices: null,
      answer: { acceptedAnswers: ["a"], caseSensitive: false },
      explanation: null,
      explanation_json: null,
      tags: [],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    }));
    const result = await loadStudyItemsForTopics(USER, [uuid(2)], savedCatalog, true);
    expect(result.items).toHaveLength(1205);
  });
});
