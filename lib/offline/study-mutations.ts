/**
 * Offline-aware versions of the study server actions, with the same names and
 * arguments. Online they call the server exactly as before. Offline (or when a
 * request fails for lack of a connection) the edit is saved on the device, shown
 * at once, and queued in the outbox; lib/offline/sync.ts sends it later and
 * stops if the item changed elsewhere in the meantime.
 */
import * as server from "@/features/study/actions";
import type {
  ActionResult,
  GuardedWriteOptions,
  WriteConflict,
} from "@/features/study/actions";
import {
  getAllCachedQuestionBanks,
  getCachedCatalog,
  getCachedReviewer,
  invalidateCatalogCache,
  invalidateCachedReviewer,
} from "@/lib/cache/indexed-db";
import {
  bulkQuestionArraySchema,
  flashcardInputSchema,
  questionInputSchema,
  reviewerInputSchema,
  subjectInputSchema,
  topicInputSchema,
} from "@/lib/validation/schemas";
import {
  buildUniqueCopyQuestionText,
  findDuplicateChoiceText,
  hasDuplicateByKey,
} from "@/lib/validation/duplicates";
import {
  enqueueOutboxOp,
  getOutboxOp,
  listOutbox,
  outboxKey,
  type OutboxEntity,
  type OutboxKind,
} from "@/lib/offline/outbox";
import {
  applyLocalReviewer,
  applyLocalStudyItem,
  applyLocalSubject,
  applyLocalTopic,
  setLocalVersion,
  type StudyItemData,
} from "@/lib/offline/local-apply";
import { FLASHCARD_ONLY_TYPES, type StudyItemRecord } from "@/types/database";

export type { ActionResult };

/** `queued` is set when the edit was saved on the device to sync later. */
export type MutationResult<T = undefined> = ActionResult<T> & { queued?: boolean };

/** For an update or delete: the version of the item the user was looking at. */
export interface WriteOptions {
  baseUpdatedAt?: string | null;
}

let activeUserId: string | null = null;
let syncRequester: (() => void) | null = null;

/** Called by the workspace so offline edits belong to the signed-in user. */
export function setOfflineMutationUser(userId: string | null): void {
  activeUserId = userId;
}

/** Lets the sync manager start a sync after an edit is queued online. */
export function setSyncRequester(request: (() => void) | null): void {
  syncRequester = request;
}

export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /failed to fetch|networkerror|network error|load failed|network request failed|fetch failed|err_internet_disconnected|connection/i.test(
    message
  );
}

function formatIssues(issues: Array<{ path: PropertyKey[]; message: string }>): string {
  const first = issues[0];
  if (!first) return "Validation failed.";
  const path = first.path.map(String).join(".");
  return path ? `${path}: ${first.message}` : first.message;
}

function newId(): string {
  return crypto.randomUUID();
}

function snippet(text: string, max = 80): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

// ---------------------------------------------------------------------------
// Versions this device saved itself
// ---------------------------------------------------------------------------

/**
 * After this device saves an item, a screen may still hold the version from
 * before that save. Remembering which versions our own saves replaced lets the
 * next edit be checked against the newest one instead of reporting a clash
 * with ourselves.
 */
const ownSaves = new Map<string, { latest: string; replaced: Set<string> }>();

function resolveBase(key: string, base: string | null | undefined): string | null {
  if (!base) return null;
  const own = ownSaves.get(key);
  if (own && own.replaced.has(base)) return own.latest;
  return base;
}

/**
 * Records a version this device just wrote: remembered for later edits and
 * stored on the copies saved on the device.
 */
export async function recordServerVersion(
  userId: string,
  entity: OutboxEntity,
  id: string,
  base: string | null,
  updatedAt: string | undefined
): Promise<void> {
  if (!updatedAt) return;
  const key = outboxKey(userId, entity, id);
  const previous = ownSaves.get(key);
  const replaced = new Set(previous?.replaced ?? []);
  if (previous) replaced.add(previous.latest);
  if (base && base !== updatedAt) replaced.add(base);
  ownSaves.set(key, { latest: updatedAt, replaced });
  await setLocalVersion(userId, entity, id, updatedAt);
}

/** Forgets remembered versions (sign-out). */
export function forgetServerVersions(): void {
  ownSaves.clear();
}

export function conflictMessage(conflict: WriteConflict, kind: "update" | "delete"): string {
  if (conflict === "deleted") {
    return "This was deleted on another device. Your edit was kept so you can restore it from Review edits.";
  }
  return kind === "delete"
    ? "This was changed on another device, so it wasn't deleted. Open Review edits to choose what to keep."
    : "This was changed on another device, so your edit didn't replace it. Your edit was kept: open Review edits to choose which version to keep.";
}

// ---------------------------------------------------------------------------
// Sending or queueing a write
// ---------------------------------------------------------------------------

async function hasPendingEdits(userId: string): Promise<boolean> {
  return (await listOutbox(userId)).some((op) => op.status === "pending");
}

/** Describes an update or delete so it can be version-checked online too. */
interface GuardedWrite {
  entity: OutboxEntity;
  id: string;
  kind: "update" | "delete";
  payload: unknown;
  /** The version the screen showed, when the caller knows it. */
  explicitBase?: string | null;
  /** The version saved on the device, its name and its parent. */
  describe: (userId: string) => Promise<{
    base: string | null | undefined;
    label: string;
    parentId: string | null;
  }>;
}

const STORAGE_FULL_MESSAGE =
  "Couldn't save this edit on your device. Free up some storage, or reconnect to save it online.";

/**
 * Online with nothing waiting: sent to the server, checked against the version
 * the user saw. A clash is not overwritten: the edit is kept for review.
 * Offline, with edits already waiting, or when the request fails for lack of a
 * connection: saved on the device and queued.
 */
async function runWrite<T>(
  sendToServer: (guard?: GuardedWriteOptions) => Promise<ActionResult<T>>,
  saveOffline: (userId: string) => Promise<MutationResult<T>>,
  guarded?: GuardedWrite
): Promise<MutationResult<T>> {
  const userId = activeUserId;
  if (!userId) return sendToServer();

  const key = guarded ? outboxKey(userId, guarded.entity, guarded.id) : null;
  let mustQueue = typeof navigator !== "undefined" && navigator.onLine === false;
  if (!mustQueue) {
    try {
      // Edits already waiting go first, so this one queues behind them. An
      // item with an edit awaiting review takes this edit into that review.
      mustQueue = (await hasPendingEdits(userId)) || (key ? Boolean(await getOutboxOp(key)) : false);
    } catch {
      mustQueue = false;
    }
  }

  if (!mustQueue) {
    let base: string | null = null;
    let details: Awaited<ReturnType<GuardedWrite["describe"]>> | null = null;
    if (guarded && key) {
      details = await guarded.describe(userId).catch(() => null);
      base = resolveBase(key, guarded.explicitBase ?? details?.base ?? null);
    }
    try {
      const result = await sendToServer(base ? { expectedUpdatedAt: base } : undefined);
      if (result.ok && guarded) {
        await recordServerVersion(userId, guarded.entity, guarded.id, base, result.updatedAt);
      } else if (!result.ok && result.conflict && guarded) {
        await keepForReview(userId, guarded, details, base, result.conflict);
        return { ok: false, error: conflictMessage(result.conflict, guarded.kind), conflict: result.conflict };
      }
      return result;
    } catch (error) {
      if (!isNetworkError(error)) throw error;
    }
  }

  let result: MutationResult<T>;
  try {
    result = await saveOffline(userId);
  } catch {
    return { ok: false, error: STORAGE_FULL_MESSAGE };
  }
  if (result.ok && (typeof navigator === "undefined" || navigator.onLine)) syncRequester?.();
  return result;
}

/** Keeps an online edit that clashed, so the user can choose in Review edits. */
async function keepForReview(
  userId: string,
  guarded: GuardedWrite,
  details: Awaited<ReturnType<GuardedWrite["describe"]>> | null,
  base: string | null,
  conflict: WriteConflict
): Promise<void> {
  try {
    await enqueueOutboxOp(
      {
        userId,
        entity: guarded.entity,
        entityId: guarded.id,
        kind: guarded.kind,
        payload: guarded.kind === "delete" ? null : (guarded.payload as Record<string, unknown>),
        baseUpdatedAt: base,
        parentId: details?.parentId ?? null,
        label: details?.label ?? labelOf(guarded.payload, ENTITY_NAME[guarded.entity]),
      },
      [],
      { status: "conflict", conflict }
    );
    // Show the other device's copy on screens from now on.
    await invalidateCatalogCache(userId);
    if (guarded.entity === "reviewer") await invalidateCachedReviewer(userId, guarded.id);
  } catch {
    // Without storage the edit stays in the open form; the message says why.
  }
}

const ENTITY_NAME: Record<OutboxEntity, string> = {
  subject: "Subject",
  topic: "Topic",
  reviewer: "Reviewer",
  question: "Question",
  flashcard: "Flashcard",
};

function labelOf(input: unknown, fallback: string): string {
  if (input && typeof input === "object") {
    const record = input as Record<string, unknown>;
    const text = record.title ?? record.name ?? record.question;
    if (typeof text === "string" && text.trim()) return snippet(text);
  }
  return fallback;
}

function parentOf(input: unknown, field: "subject_id" | "topic_id"): string | null {
  if (input && typeof input === "object") {
    const value = (input as Record<string, unknown>)[field];
    if (typeof value === "string") return value;
  }
  return null;
}

/** The server version this device last saw, unless an edit is already waiting. */
async function baseFor(
  userId: string,
  entity: OutboxEntity,
  id: string,
  current: string | null | undefined
): Promise<string | null> {
  const waiting = await getOutboxOp(outboxKey(userId, entity, id));
  if (waiting) return waiting.baseUpdatedAt;
  return current ?? null;
}

async function findStudyItem(
  userId: string,
  id: string
): Promise<StudyItemRecord | null> {
  for (const bank of await getAllCachedQuestionBanks(userId)) {
    const found = bank.questions.find((q) => q.id === id);
    if (found) return found;
  }
  return null;
}

function studyItemEntity(type: string): OutboxEntity {
  return (FLASHCARD_ONLY_TYPES as readonly string[]).includes(type) ? "flashcard" : "question";
}

// ---------------------------------------------------------------------------
// Subjects
// ---------------------------------------------------------------------------

export function createSubjectAction(input: unknown): Promise<MutationResult<{ id: string }>> {
  return runWrite(
    () => server.createSubjectAction(input),
    async (userId) => {
      const parsed = subjectInputSchema.safeParse(input);
      if (!parsed.success) return { ok: false, error: formatIssues(parsed.error.issues) };
      const catalog = await getCachedCatalog(userId);
      if (catalog && hasDuplicateByKey(parsed.data.name, catalog.subjects, (s) => s.name)) {
        return { ok: false, error: `A subject named "${parsed.data.name}" already exists.` };
      }
      const id = newId();
      await applyLocalSubject(userId, "create", id, parsed.data);
      await enqueueOutboxOp({
        userId,
        entity: "subject",
        entityId: id,
        kind: "create",
        payload: input as Record<string, unknown>,
        baseUpdatedAt: null,
        parentId: null,
        label: parsed.data.name,
      });
      return { ok: true, data: { id }, queued: true };
    }
  );
}

export function updateSubjectAction(
  id: string,
  input: unknown,
  options?: WriteOptions
): Promise<MutationResult> {
  return runWrite(
    (guard) => server.updateSubjectAction(id, input, guard),
    async (userId) => {
      const parsed = subjectInputSchema.safeParse(input);
      if (!parsed.success) return { ok: false, error: formatIssues(parsed.error.issues) };
      const catalog = await getCachedCatalog(userId);
      if (catalog && hasDuplicateByKey(parsed.data.name, catalog.subjects, (s) => s.name, id)) {
        return { ok: false, error: `A subject named "${parsed.data.name}" already exists.` };
      }
      const current = catalog?.subjects.find((s) => s.id === id);
      const base = await baseFor(userId, "subject", id, current?.updated_at);
      await applyLocalSubject(userId, "update", id, parsed.data);
      await enqueueOutboxOp({
        userId,
        entity: "subject",
        entityId: id,
        kind: "update",
        payload: input as Record<string, unknown>,
        baseUpdatedAt: base,
        parentId: null,
        label: parsed.data.name,
      });
      return { ok: true, data: undefined, queued: true };
    },
    subjectGuard(id, "update", input, options)
  );
}

function subjectGuard(
  id: string,
  kind: "update" | "delete",
  input: unknown,
  options?: WriteOptions
): GuardedWrite {
  return {
    entity: "subject",
    id,
    kind,
    payload: input,
    explicitBase: options?.baseUpdatedAt,
    describe: async (userId) => {
      const current = (await getCachedCatalog(userId))?.subjects.find((s) => s.id === id);
      return {
        base: current?.updated_at,
        label: labelOf(input, current?.name ?? "Subject"),
        parentId: null,
      };
    },
  };
}

export function deleteSubjectAction(id: string, options?: WriteOptions): Promise<MutationResult> {
  return runWrite(
    (guard) => server.deleteSubjectAction(id, guard),
    async (userId) => {
      const catalog = await getCachedCatalog(userId);
      const current = catalog?.subjects.find((s) => s.id === id);
      const topicIds = catalog?.topics.filter((t) => t.subject_id === id).map((t) => t.id) ?? [];
      const base = await baseFor(userId, "subject", id, current?.updated_at);
      await applyLocalSubject(userId, "delete", id);
      await enqueueOutboxOp(
        {
          userId,
          entity: "subject",
          entityId: id,
          kind: "delete",
          payload: null,
          baseUpdatedAt: base,
          parentId: null,
          label: current?.name ?? "Subject",
        },
        [id, ...topicIds]
      );
      return { ok: true, data: undefined, queued: true };
    },
    subjectGuard(id, "delete", null, options)
  );
}

// ---------------------------------------------------------------------------
// Topics
// ---------------------------------------------------------------------------

export function createTopicAction(input: unknown): Promise<MutationResult<{ id: string }>> {
  return runWrite(
    () => server.createTopicAction(input),
    async (userId) => {
      const parsed = topicInputSchema.safeParse(input);
      if (!parsed.success) return { ok: false, error: formatIssues(parsed.error.issues) };
      const catalog = await getCachedCatalog(userId);
      const siblings = catalog?.topics.filter((t) => t.subject_id === parsed.data.subject_id) ?? [];
      if (hasDuplicateByKey(parsed.data.name, siblings, (t) => t.name)) {
        return {
          ok: false,
          error: `A topic named "${parsed.data.name}" already exists in this subject.`,
        };
      }
      const id = newId();
      await applyLocalTopic(userId, "create", id, parsed.data);
      await enqueueOutboxOp({
        userId,
        entity: "topic",
        entityId: id,
        kind: "create",
        payload: input as Record<string, unknown>,
        baseUpdatedAt: null,
        parentId: parsed.data.subject_id,
        label: parsed.data.name,
      });
      return { ok: true, data: { id }, queued: true };
    }
  );
}

export function updateTopicAction(
  id: string,
  input: unknown,
  options?: WriteOptions
): Promise<MutationResult> {
  return runWrite(
    (guard) => server.updateTopicAction(id, input, guard),
    async (userId) => {
      const parsed = topicInputSchema.safeParse(input);
      if (!parsed.success) return { ok: false, error: formatIssues(parsed.error.issues) };
      const catalog = await getCachedCatalog(userId);
      const siblings = catalog?.topics.filter((t) => t.subject_id === parsed.data.subject_id) ?? [];
      if (hasDuplicateByKey(parsed.data.name, siblings, (t) => t.name, id)) {
        return {
          ok: false,
          error: `A topic named "${parsed.data.name}" already exists in this subject.`,
        };
      }
      const current = catalog?.topics.find((t) => t.id === id);
      const base = await baseFor(userId, "topic", id, current?.updated_at);
      await applyLocalTopic(userId, "update", id, parsed.data);
      await enqueueOutboxOp({
        userId,
        entity: "topic",
        entityId: id,
        kind: "update",
        payload: input as Record<string, unknown>,
        baseUpdatedAt: base,
        parentId: parsed.data.subject_id,
        label: parsed.data.name,
      });
      return { ok: true, data: undefined, queued: true };
    },
    topicGuard(id, "update", input, options)
  );
}

function topicGuard(
  id: string,
  kind: "update" | "delete",
  input: unknown,
  options?: WriteOptions
): GuardedWrite {
  return {
    entity: "topic",
    id,
    kind,
    payload: input,
    explicitBase: options?.baseUpdatedAt,
    describe: async (userId) => {
      const current = (await getCachedCatalog(userId))?.topics.find((t) => t.id === id);
      return {
        base: current?.updated_at,
        label: labelOf(input, current?.name ?? "Topic"),
        parentId: parentOf(input, "subject_id") ?? current?.subject_id ?? null,
      };
    },
  };
}

export function deleteTopicAction(id: string, options?: WriteOptions): Promise<MutationResult> {
  return runWrite(
    (guard) => server.deleteTopicAction(id, guard),
    async (userId) => {
      const catalog = await getCachedCatalog(userId);
      const current = catalog?.topics.find((t) => t.id === id);
      const base = await baseFor(userId, "topic", id, current?.updated_at);
      await applyLocalTopic(userId, "delete", id);
      await enqueueOutboxOp(
        {
          userId,
          entity: "topic",
          entityId: id,
          kind: "delete",
          payload: null,
          baseUpdatedAt: base,
          parentId: current?.subject_id ?? null,
          label: current?.name ?? "Topic",
        },
        [id]
      );
      return { ok: true, data: undefined, queued: true };
    },
    topicGuard(id, "delete", null, options)
  );
}

// ---------------------------------------------------------------------------
// Reviewers
// ---------------------------------------------------------------------------

export function createReviewerAction(input: unknown): Promise<MutationResult<{ id: string }>> {
  return runWrite(
    () => server.createReviewerAction(input),
    async (userId) => {
      const parsed = reviewerInputSchema.safeParse(input);
      if (!parsed.success) return { ok: false, error: formatIssues(parsed.error.issues) };
      const catalog = await getCachedCatalog(userId);
      const siblings = catalog?.reviewers.filter((r) => r.topic_id === parsed.data.topic_id) ?? [];
      if (hasDuplicateByKey(parsed.data.title, siblings, (r) => r.title)) {
        return {
          ok: false,
          error: `A reviewer titled "${parsed.data.title}" already exists in this topic.`,
        };
      }
      const id = newId();
      await applyLocalReviewer(userId, "create", id, parsed.data);
      await enqueueOutboxOp({
        userId,
        entity: "reviewer",
        entityId: id,
        kind: "create",
        payload: input as Record<string, unknown>,
        baseUpdatedAt: null,
        parentId: parsed.data.topic_id,
        label: parsed.data.title,
      });
      return { ok: true, data: { id }, queued: true };
    }
  );
}

export function updateReviewerAction(
  id: string,
  input: unknown,
  options?: WriteOptions
): Promise<MutationResult> {
  return runWrite(
    (guard) => server.updateReviewerAction(id, input, guard),
    async (userId) => {
      const parsed = reviewerInputSchema.safeParse(input);
      if (!parsed.success) return { ok: false, error: formatIssues(parsed.error.issues) };
      const catalog = await getCachedCatalog(userId);
      const siblings = catalog?.reviewers.filter((r) => r.topic_id === parsed.data.topic_id) ?? [];
      if (hasDuplicateByKey(parsed.data.title, siblings, (r) => r.title, id)) {
        return {
          ok: false,
          error: `A reviewer titled "${parsed.data.title}" already exists in this topic.`,
        };
      }
      const current = catalog?.reviewers.find((r) => r.id === id);
      const base = await baseFor(userId, "reviewer", id, current?.updated_at);
      await applyLocalReviewer(userId, "update", id, parsed.data);
      await enqueueOutboxOp({
        userId,
        entity: "reviewer",
        entityId: id,
        kind: "update",
        payload: input as Record<string, unknown>,
        baseUpdatedAt: base,
        parentId: parsed.data.topic_id,
        label: parsed.data.title,
      });
      return { ok: true, data: undefined, queued: true };
    },
    reviewerGuard(id, "update", input, options)
  );
}

function reviewerGuard(
  id: string,
  kind: "update" | "delete",
  input: unknown,
  options?: WriteOptions
): GuardedWrite {
  return {
    entity: "reviewer",
    id,
    kind,
    payload: input,
    explicitBase: options?.baseUpdatedAt,
    describe: async (userId) => {
      const listed = (await getCachedCatalog(userId))?.reviewers.find((r) => r.id === id);
      const saved = listed ? null : await getCachedReviewer(userId, id);
      return {
        base: listed?.updated_at ?? saved?.updated_at,
        label: labelOf(input, listed?.title ?? saved?.title ?? "Reviewer"),
        parentId: parentOf(input, "topic_id") ?? listed?.topic_id ?? saved?.topic_id ?? null,
      };
    },
  };
}

export function deleteReviewerAction(id: string, options?: WriteOptions): Promise<MutationResult> {
  return runWrite(
    (guard) => server.deleteReviewerAction(id, guard),
    async (userId) => {
      const catalog = await getCachedCatalog(userId);
      const current = catalog?.reviewers.find((r) => r.id === id);
      const base = await baseFor(userId, "reviewer", id, current?.updated_at);
      await applyLocalReviewer(userId, "delete", id);
      await enqueueOutboxOp({
        userId,
        entity: "reviewer",
        entityId: id,
        kind: "delete",
        payload: null,
        baseUpdatedAt: base,
        parentId: current?.topic_id ?? null,
        label: current?.title ?? "Reviewer",
      });
      return { ok: true, data: undefined, queued: true };
    },
    reviewerGuard(id, "delete", null, options)
  );
}

// ---------------------------------------------------------------------------
// Questions & flashcards (one table)
// ---------------------------------------------------------------------------

async function queueStudyItemWrite(
  userId: string,
  entity: OutboxEntity,
  kind: OutboxKind,
  id: string,
  input: unknown,
  data: StudyItemData | null,
  existing: StudyItemRecord | null
): Promise<void> {
  const base = await baseFor(userId, entity, id, existing?.updated_at);
  await applyLocalStudyItem(userId, kind, id, data, existing?.topic_id ?? null);
  await enqueueOutboxOp({
    userId,
    entity,
    entityId: id,
    kind,
    payload: kind === "delete" ? null : (input as Record<string, unknown>),
    baseUpdatedAt: kind === "create" ? null : base,
    parentId: data?.topic_id ?? existing?.topic_id ?? null,
    label: snippet(data?.question ?? existing?.question ?? "Question"),
  });
}

function makeStudyItemCreate(entity: "question" | "flashcard") {
  const schema = entity === "question" ? questionInputSchema : flashcardInputSchema;
  return (input: unknown): Promise<MutationResult<{ id: string }>> =>
    runWrite(
      () =>
        entity === "question"
          ? server.createQuestionAction(input)
          : server.createFlashcardAction(input),
      async (userId) => {
        const parsed = schema.safeParse(input);
        if (!parsed.success) return { ok: false, error: formatIssues(parsed.error.issues) };
        if (parsed.data.type === "multiple_choice") {
          const dup = findDuplicateChoiceText(parsed.data.choices);
          if (dup) {
            return {
              ok: false,
              error: `Duplicate multiple-choice option: "${dup}". Each option must be unique.`,
            };
          }
        }
        const id = newId();
        await queueStudyItemWrite(userId, entity, "create", id, input, parsed.data as StudyItemData, null);
        return { ok: true, data: { id }, queued: true };
      }
    );
}

function studyItemGuard(
  entity: "question" | "flashcard",
  id: string,
  kind: "update" | "delete",
  input: unknown,
  options?: WriteOptions
): GuardedWrite {
  return {
    entity,
    id,
    kind,
    payload: input,
    explicitBase: options?.baseUpdatedAt,
    describe: async (userId) => {
      const existing = await findStudyItem(userId, id);
      return {
        base: existing?.updated_at,
        label: labelOf(input, existing ? snippet(existing.question) : ENTITY_NAME[entity]),
        parentId: parentOf(input, "topic_id") ?? existing?.topic_id ?? null,
      };
    },
  };
}

function makeStudyItemUpdate(entity: "question" | "flashcard") {
  const schema = entity === "question" ? questionInputSchema : flashcardInputSchema;
  return (id: string, input: unknown, options?: WriteOptions): Promise<MutationResult> =>
    runWrite(
      (guard) =>
        entity === "question"
          ? server.updateQuestionAction(id, input, guard)
          : server.updateFlashcardAction(id, input, guard),
      async (userId) => {
        const parsed = schema.safeParse(input);
        if (!parsed.success) return { ok: false, error: formatIssues(parsed.error.issues) };
        if (parsed.data.type === "multiple_choice") {
          const dup = findDuplicateChoiceText(parsed.data.choices);
          if (dup) {
            return {
              ok: false,
              error: `Duplicate multiple-choice option: "${dup}". Each option must be unique.`,
            };
          }
        }
        const existing = await findStudyItem(userId, id);
        await queueStudyItemWrite(
          userId,
          entity,
          "update",
          id,
          input,
          parsed.data as StudyItemData,
          existing
        );
        return { ok: true, data: undefined, queued: true };
      },
      studyItemGuard(entity, id, "update", input, options)
    );
}

export const createQuestionAction = makeStudyItemCreate("question");
export const updateQuestionAction = makeStudyItemUpdate("question");
export const createFlashcardAction = makeStudyItemCreate("flashcard");
export const updateFlashcardAction = makeStudyItemUpdate("flashcard");

export function deleteQuestionAction(id: string, options?: WriteOptions): Promise<MutationResult> {
  return runWrite(
    (guard) => server.deleteQuestionAction(id, guard),
    async (userId) => {
      const existing = await findStudyItem(userId, id);
      const entity = existing ? studyItemEntity(existing.type) : "question";
      await queueStudyItemWrite(userId, entity, "delete", id, null, null, existing);
      return { ok: true, data: undefined, queued: true };
    },
    // Questions and flashcards share one table, so either name finds it.
    studyItemGuard("question", id, "delete", null, options)
  );
}

export function duplicateQuestionAction(id: string): Promise<MutationResult<{ id: string }>> {
  return runWrite(
    () => server.duplicateQuestionAction(id),
    async (userId) => {
      const source = await findStudyItem(userId, id);
      if (!source) return { ok: false, error: "Question not found." };
      const banks = await getAllCachedQuestionBanks(userId);
      const siblings =
        banks
          .find((b) => b.topic_id === source.topic_id)
          ?.questions.filter((q) => q.type === source.type)
          .map((q) => q.question) ?? [];
      const input = {
        topic_id: source.topic_id,
        type: source.type,
        question: buildUniqueCopyQuestionText(source.question, siblings, 2000),
        question_json: source.question_json ?? null,
        choices: source.choices,
        answer: source.answer,
        explanation: source.explanation ?? null,
        explanation_json: source.explanation_json ?? null,
        tags: source.tags ?? [],
      };
      const newItemId = newId();
      await queueStudyItemWrite(
        userId,
        studyItemEntity(source.type),
        "create",
        newItemId,
        input,
        input as StudyItemData,
        null
      );
      return { ok: true, data: { id: newItemId }, queued: true };
    }
  );
}

export function bulkDeleteQuestionsAction(
  ids: unknown
): Promise<MutationResult<{ deletedCount: number }>> {
  return runWrite(
    () => server.bulkDeleteQuestionsAction(ids),
    async (userId) => {
      const list = Array.isArray(ids)
        ? Array.from(new Set(ids.filter((v): v is string => typeof v === "string")))
        : [];
      if (list.length === 0) return { ok: false, error: "Select at least one question to delete." };
      for (const id of list) {
        const existing = await findStudyItem(userId, id);
        const entity = existing ? studyItemEntity(existing.type) : "question";
        await queueStudyItemWrite(userId, entity, "delete", id, null, null, existing);
      }
      return { ok: true, data: { deletedCount: list.length }, queued: true };
    }
  );
}

export function bulkImportQuestionsAction(
  items: unknown
): Promise<MutationResult<{ insertedCount: number }>> {
  return runWrite(
    () => server.bulkImportQuestionsAction(items),
    async (userId) => {
      const parsed = bulkQuestionArraySchema.safeParse(items);
      if (!parsed.success) return { ok: false, error: formatIssues(parsed.error.issues) };
      const rawItems = items as unknown[];
      for (let i = 0; i < parsed.data.length; i += 1) {
        const item = parsed.data[i]!;
        await queueStudyItemWrite(
          userId,
          "question",
          "create",
          newId(),
          rawItems[i],
          item as StudyItemData,
          null
        );
      }
      return { ok: true, data: { insertedCount: parsed.data.length }, queued: true };
    }
  );
}
