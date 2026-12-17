import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/study/actions", () => ({
  createSubjectAction: vi.fn(),
  updateSubjectAction: vi.fn(),
  deleteSubjectAction: vi.fn(),
  createTopicAction: vi.fn(),
  updateTopicAction: vi.fn(),
  deleteTopicAction: vi.fn(),
  createReviewerAction: vi.fn(),
  updateReviewerAction: vi.fn(),
  deleteReviewerAction: vi.fn(),
  createQuestionAction: vi.fn(),
  updateQuestionAction: vi.fn(),
  duplicateQuestionAction: vi.fn(),
  deleteQuestionAction: vi.fn(),
  bulkDeleteQuestionsAction: vi.fn(),
  bulkImportQuestionsAction: vi.fn(),
  createFlashcardAction: vi.fn(),
  updateFlashcardAction: vi.fn(),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));

import * as server from "@/features/study/actions";
import { createClient } from "@/lib/supabase/client";
import {
  clearAllContentCache,
  getCachedCatalog,
  getCachedReviewer,
  setCachedCatalog,
  setCachedReviewer,
} from "@/lib/cache/indexed-db";
import {
  clearOutbox,
  coalesceOutboxOp,
  listOutbox,
  type NewOutboxOp,
  type OutboxOp,
} from "@/lib/offline/outbox";
import {
  createReviewerAction,
  createSubjectAction,
  createTopicAction,
  deleteSubjectAction,
  deleteTopicAction,
  forgetServerVersions,
  setOfflineMutationUser,
  updateReviewerAction,
} from "@/lib/offline/study-mutations";
import {
  canRename,
  discardOp,
  keepBoth,
  keepOtherVersion,
  keepThisDevice,
  renameAndRetry,
  syncOutbox,
} from "@/lib/offline/sync";
import type { CatalogSnapshot } from "@/types/database";

const USER = "00000000-0000-4000-8000-0000000000aa";
const SUBJECT = "11111111-1111-4111-8111-111111111111";
const TOPIC = "22222222-2222-4222-8222-222222222222";
const REVIEWER = "33333333-3333-4333-8333-333333333333";
const SERVER_TIME = "2026-12-01T08:00:00.123456+00:00";
const NEWER_TIME = "2026-12-01T09:30:00.654321+00:00";

const mocked = vi.mocked(server);

function setOnline(online: boolean) {
  vi.stubGlobal("navigator", { onLine: online });
}

async function seedCache() {
  const catalog: CatalogSnapshot = {
    userId: USER,
    version: "v1",
    cachedAt: Date.now(),
    subjects: [
      {
        id: SUBJECT,
        name: "Networking",
        description: null,
        color: null,
        cover_image_id: null,
        cover_position_x: 50,
        cover_position_y: 50,
        created_at: SERVER_TIME,
        updated_at: SERVER_TIME,
      },
    ] as unknown as CatalogSnapshot["subjects"],
    topics: [
      {
        id: TOPIC,
        subject_id: SUBJECT,
        name: "OSI Model",
        description: null,
        created_at: SERVER_TIME,
        updated_at: SERVER_TIME,
      },
    ] as unknown as CatalogSnapshot["topics"],
    reviewers: [
      {
        id: REVIEWER,
        topic_id: TOPIC,
        title: "Layers",
        tags: [],
        created_at: SERVER_TIME,
        updated_at: SERVER_TIME,
      },
    ] as unknown as CatalogSnapshot["reviewers"],
    questionStats: [],
    totals: { subjects: 1, topics: 1, reviewers: 1, questions: 0 },
  };
  await setCachedCatalog(USER, catalog);
  await setCachedReviewer(USER, {
    id: REVIEWER,
    topic_id: TOPIC,
    title: "Layers",
    content: "Seven layers",
    content_json: null,
    tags: [],
    created_at: SERVER_TIME,
    updated_at: SERVER_TIME,
  });
}

function reviewerInput(content: string) {
  return { topic_id: TOPIC, title: "Layers", content, content_json: null, tags: [] };
}

beforeEach(async () => {
  await clearAllContentCache();
  await clearOutbox(USER);
  await seedCache();
  setOfflineMutationUser(USER);
  forgetServerVersions();
  vi.clearAllMocks();
});

/** The server copy that `createClient()` returns for a single-row read. */
function serverRowIs(row: Record<string, unknown> | null) {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: row, error: null }),
  };
  vi.mocked(createClient).mockReturnValue({ from: () => query } as never);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Outbox merging", () => {
  const base: NewOutboxOp = {
    userId: USER,
    entity: "reviewer",
    entityId: REVIEWER,
    kind: "update",
    payload: { content: "a" },
    baseUpdatedAt: SERVER_TIME,
    parentId: TOPIC,
    label: "Layers",
  };

  it("sends one create with the latest content when an offline item is edited", () => {
    const created = coalesceOutboxOp(null, { ...base, kind: "create", baseUpdatedAt: null })!;
    const merged = coalesceOutboxOp(created, { ...base, payload: { content: "b" } })!;
    expect(merged.kind).toBe("create");
    expect(merged.payload).toEqual({ content: "b" });
    expect(merged.seq).toBe(created.seq);
  });

  it("sends nothing for an item created and deleted offline", () => {
    const created = coalesceOutboxOp(null, { ...base, kind: "create", baseUpdatedAt: null })!;
    expect(coalesceOutboxOp(created, { ...base, kind: "delete", payload: null })).toBeNull();
  });

  it("keeps checking against the first version seen across several edits", () => {
    const first = coalesceOutboxOp(null, base)!;
    const second = coalesceOutboxOp(first, {
      ...base,
      payload: { content: "c" },
      baseUpdatedAt: "2026-12-02T00:00:00+00:00",
    })!;
    expect(second.baseUpdatedAt).toBe(SERVER_TIME);
    const deleted = coalesceOutboxOp(second, { ...base, kind: "delete", payload: null })!;
    expect(deleted.kind).toBe("delete");
    expect(deleted.baseUpdatedAt).toBe(SERVER_TIME);
  });
});

describe("Editing offline", () => {
  it("saves the edit on the device and queues it without calling the server", async () => {
    setOnline(false);
    const res = await updateReviewerAction(REVIEWER, reviewerInput("Edited offline"));
    expect(res).toMatchObject({ ok: true, queued: true });
    expect(mocked.updateReviewerAction).not.toHaveBeenCalled();

    expect((await getCachedReviewer(USER, REVIEWER))?.content).toBe("Edited offline");
    // The version stays the server's, so the edit is checked against it.
    expect((await getCachedReviewer(USER, REVIEWER))?.updated_at).toBe(SERVER_TIME);
    await updateReviewerAction(REVIEWER, reviewerInput("Edited again"));

    const ops = await listOutbox(USER);
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({
      kind: "update",
      baseUpdatedAt: SERVER_TIME,
      payload: reviewerInput("Edited again"),
    });
  });

  it("refuses a duplicate name offline, like the server would", async () => {
    setOnline(false);
    const res = await createSubjectAction({ name: "networking", description: "" });
    expect(res.ok).toBe(false);
    expect(await listOutbox(USER)).toHaveLength(0);
  });

  it("shows new subjects and topics at once and keeps their ids when synced", async () => {
    setOnline(false);
    const subject = await createSubjectAction({ name: "Security", description: "" });
    expect(subject.ok).toBe(true);
    const subjectId = subject.ok ? subject.data.id : "";
    const topic = await createTopicAction({ subject_id: subjectId, name: "Firewalls" });
    const topicId = topic.ok ? topic.data.id : "";

    const catalog = await getCachedCatalog(USER);
    expect(catalog?.subjects.map((s) => s.name)).toContain("Security");
    expect(catalog?.topics.find((t) => t.id === topicId)?.subject_id).toBe(subjectId);

    setOnline(true);
    mocked.createSubjectAction.mockResolvedValue({ ok: true, data: { id: subjectId } });
    mocked.createTopicAction.mockResolvedValue({ ok: true, data: { id: topicId } });
    const summary = await syncOutbox(USER);

    expect(summary).toMatchObject({ synced: 2, conflicts: 0, errors: 0 });
    // Parent first, each with the id chosen offline.
    expect(mocked.createSubjectAction).toHaveBeenCalledWith(expect.anything(), { id: subjectId });
    expect(mocked.createTopicAction).toHaveBeenCalledWith(expect.anything(), { id: topicId });
    expect(mocked.createSubjectAction.mock.invocationCallOrder[0]).toBeLessThan(
      mocked.createTopicAction.mock.invocationCallOrder[0]!
    );
    expect(await listOutbox(USER)).toHaveLength(0);
  });

  it("never sends a topic that was created and then deleted offline", async () => {
    setOnline(false);
    const topic = await createTopicAction({ subject_id: SUBJECT, name: "Temp" });
    await deleteTopicAction(topic.ok ? topic.data.id : "");
    expect(await listOutbox(USER)).toHaveLength(0);
  });

  it("drops waiting edits inside a subject that is deleted offline", async () => {
    setOnline(false);
    await updateReviewerAction(REVIEWER, reviewerInput("Edited offline"));
    await deleteSubjectAction(SUBJECT);
    const ops = await listOutbox(USER);
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ entity: "subject", kind: "delete" });
    expect((await getCachedCatalog(USER))?.reviewers).toHaveLength(0);
  });
});

describe("Syncing and conflicts", () => {
  async function queueReviewerEdit(): Promise<OutboxOp> {
    setOnline(false);
    await updateReviewerAction(REVIEWER, reviewerInput("Phone version"));
    setOnline(true);
    return (await listOutbox(USER))[0]!;
  }

  it("sends the edit with the version it was based on", async () => {
    await queueReviewerEdit();
    mocked.updateReviewerAction.mockResolvedValue({ ok: true, data: undefined });
    const summary = await syncOutbox(USER);
    expect(summary.synced).toBe(1);
    expect(mocked.updateReviewerAction).toHaveBeenCalledWith(
      REVIEWER,
      reviewerInput("Phone version"),
      { expectedUpdatedAt: SERVER_TIME }
    );
    expect(await listOutbox(USER)).toHaveLength(0);
  });

  it("sets the edit aside, without overwriting, when it changed elsewhere", async () => {
    await queueReviewerEdit();
    mocked.updateReviewerAction.mockResolvedValue({
      ok: false,
      error: "This item was changed on another device.",
      conflict: "changed",
    });
    const summary = await syncOutbox(USER);
    expect(summary.conflicts).toBe(1);
    const [op] = await listOutbox(USER);
    expect(op).toMatchObject({ status: "conflict", conflict: "changed" });

    // A second sync does not retry it on its own.
    await syncOutbox(USER);
    expect(mocked.updateReviewerAction).toHaveBeenCalledTimes(1);
  });

  it("keeps this device's copy only when the user chooses it", async () => {
    await queueReviewerEdit();
    mocked.updateReviewerAction.mockResolvedValueOnce({
      ok: false,
      error: "changed",
      conflict: "changed",
    });
    await syncOutbox(USER);
    const [op] = await listOutbox(USER);

    mocked.updateReviewerAction.mockResolvedValueOnce({ ok: true, data: undefined });
    const result = await keepThisDevice(op!);
    expect(result.ok).toBe(true);
    expect(mocked.updateReviewerAction).toHaveBeenLastCalledWith(
      REVIEWER,
      reviewerInput("Phone version"),
      undefined
    );
    expect(await listOutbox(USER)).toHaveLength(0);
  });

  it("keeps both by saving this device's copy as a new reviewer", async () => {
    await queueReviewerEdit();
    mocked.updateReviewerAction.mockResolvedValueOnce({
      ok: false,
      error: "changed",
      conflict: "changed",
    });
    await syncOutbox(USER);
    const [op] = await listOutbox(USER);

    mocked.createReviewerAction.mockResolvedValueOnce({ ok: true, data: { id: "new" } });
    await keepBoth(op!);
    const [payload, options] = mocked.createReviewerAction.mock.calls[0]!;
    expect(payload).toMatchObject({ title: "Layers (copy from this device)", content: "Phone version" });
    expect((options as { id: string }).id).not.toBe(REVIEWER);
    expect(await listOutbox(USER)).toHaveLength(0);
  });

  it("can keep an item deleted elsewhere deleted, removing it here too", async () => {
    await queueReviewerEdit();
    mocked.updateReviewerAction.mockResolvedValueOnce({
      ok: false,
      error: "deleted",
      conflict: "deleted",
    });
    await syncOutbox(USER);
    const [op] = await listOutbox(USER);
    await keepOtherVersion(op!);
    expect(await listOutbox(USER)).toHaveLength(0);
    expect(await getCachedReviewer(USER, REVIEWER)).toBeNull();
  });

  it("trusts the Android app's connected signal before the WebView catches up", async () => {
    await queueReviewerEdit();
    setOnline(false);
    mocked.updateReviewerAction.mockResolvedValue({ ok: true, data: undefined });
    expect((await syncOutbox(USER)).synced).toBe(0);
    expect((await syncOutbox(USER, { assumeOnline: true })).synced).toBe(1);
  });

  it("stops and keeps the rest when the connection drops mid-sync", async () => {
    await queueReviewerEdit();
    mocked.updateReviewerAction.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const summary = await syncOutbox(USER);
    expect(summary).toMatchObject({ synced: 0, remaining: 1 });
    expect((await listOutbox(USER))[0]?.status).toBe("pending");
  });
});

describe("Editing online", () => {
  it("checks an online save against the version on the device and stores the new one", async () => {
    setOnline(true);
    mocked.updateReviewerAction.mockResolvedValue({ ok: true, data: undefined, updatedAt: NEWER_TIME });
    const res = await updateReviewerAction(REVIEWER, reviewerInput("Saved online"));
    expect(res.ok).toBe(true);
    expect(mocked.updateReviewerAction).toHaveBeenCalledWith(
      REVIEWER,
      reviewerInput("Saved online"),
      { expectedUpdatedAt: SERVER_TIME }
    );
    expect((await getCachedCatalog(USER))?.reviewers[0]?.updated_at).toBe(NEWER_TIME);
    expect((await getCachedReviewer(USER, REVIEWER))?.updated_at).toBe(NEWER_TIME);
  });

  it("does not report a clash with this device's own earlier save", async () => {
    setOnline(true);
    mocked.updateReviewerAction.mockResolvedValueOnce({ ok: true, data: undefined, updatedAt: NEWER_TIME });
    await updateReviewerAction(REVIEWER, reviewerInput("First"), { baseUpdatedAt: SERVER_TIME });
    // The screen still holds the version from before that save.
    mocked.updateReviewerAction.mockResolvedValueOnce({ ok: true, data: undefined });
    await updateReviewerAction(REVIEWER, reviewerInput("Second"), { baseUpdatedAt: SERVER_TIME });
    expect(mocked.updateReviewerAction).toHaveBeenLastCalledWith(
      REVIEWER,
      reviewerInput("Second"),
      { expectedUpdatedAt: NEWER_TIME }
    );
  });

  it("keeps an online edit that clashes for review instead of overwriting", async () => {
    setOnline(true);
    mocked.updateReviewerAction.mockResolvedValue({ ok: false, error: "changed", conflict: "changed" });
    const res = await updateReviewerAction(REVIEWER, reviewerInput("From the phone"));
    expect(res.ok).toBe(false);
    expect(res.ok ? undefined : res.conflict).toBe("changed");
    const [op] = await listOutbox(USER);
    expect(op).toMatchObject({
      status: "conflict",
      conflict: "changed",
      kind: "update",
      baseUpdatedAt: SERVER_TIME,
      payload: reviewerInput("From the phone"),
    });
  });

  it("adds a new edit to one already waiting for review", async () => {
    setOnline(true);
    mocked.updateReviewerAction.mockResolvedValueOnce({ ok: false, error: "changed", conflict: "changed" });
    await updateReviewerAction(REVIEWER, reviewerInput("First try"));
    vi.clearAllMocks();

    const res = await updateReviewerAction(REVIEWER, reviewerInput("Second try"));
    expect(res).toMatchObject({ ok: true, queued: true });
    const ops = await listOutbox(USER);
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ status: "pending", payload: reviewerInput("Second try") });
  });
});

describe("Sync safety", () => {
  async function queueReviewerEdit(content = "Phone version") {
    setOnline(false);
    await updateReviewerAction(REVIEWER, reviewerInput(content));
    setOnline(true);
  }

  it("needs no review when the other device already has the same content", async () => {
    await queueReviewerEdit("Same everywhere");
    mocked.updateReviewerAction.mockResolvedValue({ ok: false, error: "changed", conflict: "changed" });
    serverRowIs({ topic_id: TOPIC, title: "Layers", content: "Same everywhere", updated_at: NEWER_TIME });
    const summary = await syncOutbox(USER);
    expect(summary).toMatchObject({ synced: 1, conflicts: 0 });
    expect(await listOutbox(USER)).toHaveLength(0);
    expect((await getCachedReviewer(USER, REVIEWER))?.updated_at).toBe(NEWER_TIME);
  });

  it("still asks when the other device's content differs", async () => {
    await queueReviewerEdit("Mine");
    mocked.updateReviewerAction.mockResolvedValue({ ok: false, error: "changed", conflict: "changed" });
    serverRowIs({ topic_id: TOPIC, title: "Layers", content: "Theirs", updated_at: NEWER_TIME });
    expect((await syncOutbox(USER)).conflicts).toBe(1);
  });

  it("keeps edits waiting while the session has expired", async () => {
    await queueReviewerEdit();
    mocked.updateReviewerAction.mockResolvedValue({
      ok: false,
      error: "Your session has expired. Please sign in again to continue.",
    });
    const summary = await syncOutbox(USER);
    expect(summary).toMatchObject({ errors: 0, remaining: 1, blocked: "sign-in" });
    expect((await listOutbox(USER))[0]).toMatchObject({ status: "pending", attempts: 1 });
  });

  it("asks for a reload when the app was updated while open", async () => {
    await queueReviewerEdit();
    mocked.updateReviewerAction.mockRejectedValue(
      new Error('Failed to find Server Action "abc". This request might be from an older or newer deployment.')
    );
    const summary = await syncOutbox(USER);
    expect(summary).toMatchObject({ errors: 0, remaining: 1, blocked: "reload" });
    expect((await listOutbox(USER))[0]?.status).toBe("pending");
  });

  it("waits to send what is inside a new topic until the topic is saved", async () => {
    setOnline(false);
    const topic = await createTopicAction({ subject_id: SUBJECT, name: "Routing" });
    const topicId = topic.ok ? topic.data.id : "";
    await createReviewerAction({
      topic_id: topicId,
      title: "Static routes",
      content: "Notes",
      content_json: null,
      tags: [],
    });
    setOnline(true);

    mocked.createTopicAction.mockResolvedValue({ ok: false, error: "Something odd happened." });
    const summary = await syncOutbox(USER);
    expect(summary).toMatchObject({ errors: 1, remaining: 1 });
    expect(mocked.createReviewerAction).not.toHaveBeenCalled();

    // Discarding the topic also discards what was made inside it.
    const topicOp = (await listOutbox(USER)).find((op) => op.entity === "topic")!;
    await discardOp(topicOp);
    expect(await listOutbox(USER)).toHaveLength(0);
    expect((await getCachedCatalog(USER))?.topics.some((t) => t.id === topicId)).toBe(false);
  });

  it("can save an edit under a new name when the name is taken", async () => {
    setOnline(false);
    await createSubjectAction({ name: "Security", description: "" });
    setOnline(true);
    mocked.createSubjectAction.mockResolvedValue({
      ok: false,
      error: 'A subject named "Security" already exists.',
    });
    await syncOutbox(USER);
    let [op] = await listOutbox(USER);
    expect(canRename(op!)).toBe(true);

    await renameAndRetry(op!);
    [op] = await listOutbox(USER);
    expect(op).toMatchObject({ status: "pending", label: "Security (from this device)" });
    expect(op!.payload).toMatchObject({ name: "Security (from this device)" });

    await syncOutbox(USER);
    [op] = await listOutbox(USER);
    await renameAndRetry(op!);
    [op] = await listOutbox(USER);
    expect(op!.payload).toMatchObject({ name: "Security (from this device 2)" });
  });
});
