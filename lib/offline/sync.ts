/**
 * Sends offline edits (the outbox) to the server once there is a connection.
 *
 * Every update and delete is checked against the version this device last saw.
 * If the item was changed or deleted elsewhere in the meantime, nothing is
 * overwritten: the edit is set aside as a conflict for the user to settle with
 * keepThisDevice, keepOtherVersion or keepBoth.
 */
import * as server from "@/features/study/actions";
import type { ActionResult } from "@/features/study/actions";
import { createClient } from "@/lib/supabase/client";
import {
  invalidateCatalogCache,
  invalidateCachedReviewer,
  invalidateCachedTopicQuestions,
} from "@/lib/cache/indexed-db";
import {
  applyLocalReviewer,
  applyLocalStudyItem,
  applyLocalSubject,
  applyLocalTopic,
} from "@/lib/offline/local-apply";
import {
  getOutboxOp,
  listOutbox,
  putOutboxOp,
  removeOutboxOp,
  type OutboxOp,
} from "@/lib/offline/outbox";
import { isNetworkError, recordServerVersion } from "@/lib/offline/study-mutations";

export const SYNC_COMPLETE_EVENT = "folionz-sync-complete";

export interface SyncSummary {
  synced: number;
  conflicts: number;
  errors: number;
  /** Still waiting: the connection dropped, or the server was busy. */
  remaining: number;
  /** Why sending stopped, when the user can do something about it. */
  blocked?: "sign-in" | "reload";
}

/** Tries a temporary failure gets before it is shown for review instead. */
const MAX_TRANSIENT_ATTEMPTS = 6;

/** The app was updated while open: its old code can't reach the new server. */
function isStaleAppError(message: string): boolean {
  return /server action|older or newer deployment|unexpected response was received/i.test(message);
}

/** The server failed for a reason that may pass: try again later. */
function isTransientError(message: string): boolean {
  return /connection interrupted|took too long|too many requests|session has expired|sign in again|^failed to (create|update|delete|save|import)|something went wrong|timeout|timed out|503|502|504|service unavailable/i.test(
    message
  );
}

function needsSignIn(message: string): boolean {
  return /session has expired|sign in again|authentication required|not authenticated/i.test(message);
}

interface SendOptions {
  /** Skip the version check: the user chose this device's copy. */
  force?: boolean;
  /** Send a create for an item deleted elsewhere (restore). */
  asCreate?: boolean;
}

/** Calls the matching server action for one outbox entry. */
function sendOp(op: OutboxOp, options: SendOptions = {}): Promise<ActionResult<unknown>> {
  const guard =
    options.force || !op.baseUpdatedAt ? undefined : { expectedUpdatedAt: op.baseUpdatedAt };
  const kind = options.asCreate ? "create" : op.kind;
  const payload = op.payload ?? {};
  const create = { id: op.entityId };

  switch (op.entity) {
    case "subject":
      if (kind === "create") return server.createSubjectAction(payload, create);
      if (kind === "update") return server.updateSubjectAction(op.entityId, payload, guard);
      return server.deleteSubjectAction(op.entityId, guard);
    case "topic":
      if (kind === "create") return server.createTopicAction(payload, create);
      if (kind === "update") return server.updateTopicAction(op.entityId, payload, guard);
      return server.deleteTopicAction(op.entityId, guard);
    case "reviewer":
      if (kind === "create") return server.createReviewerAction(payload, create);
      if (kind === "update") return server.updateReviewerAction(op.entityId, payload, guard);
      return server.deleteReviewerAction(op.entityId, guard);
    case "question":
      if (kind === "create") return server.createQuestionAction(payload, create);
      if (kind === "update") return server.updateQuestionAction(op.entityId, payload, guard);
      return server.deleteQuestionAction(op.entityId, guard);
    case "flashcard":
      if (kind === "create") return server.createFlashcardAction(payload, create);
      if (kind === "update") return server.updateFlashcardAction(op.entityId, payload, guard);
      return server.deleteQuestionAction(op.entityId, guard);
  }
}

/** Marks what an entry touched as out of date, so the server copy loads next. */
async function refreshLocalCopies(userId: string, ops: OutboxOp[]): Promise<void> {
  await invalidateCatalogCache(userId);
  for (const op of ops) {
    if (op.entity === "reviewer") await invalidateCachedReviewer(userId, op.entityId);
    if ((op.entity === "question" || op.entity === "flashcard") && op.parentId) {
      await invalidateCachedTopicQuestions(userId, op.parentId);
    }
  }
}

function announceSync(userId: string, summary: SyncSummary): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(SYNC_COMPLETE_EVENT, { detail: { userId, summary } }));
}

const TABLE_FOR: Record<OutboxOp["entity"], "subjects" | "topics" | "reviewers" | "questions"> = {
  subject: "subjects",
  topic: "topics",
  reviewer: "reviewers",
  question: "questions",
  flashcard: "questions",
};

let running: Promise<SyncSummary> | null = null;

/** One sync at a time across every open tab of the app. */
async function withSyncLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks?.request) return task();
  return locks.request("folionz-outbox-sync", task) as Promise<T>;
}

/** Field values that decide whether two copies are the same. */
const COMPARED_FIELDS: Record<OutboxOp["entity"], string[]> = {
  subject: ["name", "description"],
  topic: ["subject_id", "name", "description"],
  reviewer: ["topic_id", "title", "content"],
  question: ["topic_id", "type", "question", "choices", "answer", "explanation"],
  flashcard: ["topic_id", "type", "question", "choices", "answer", "explanation"],
};

function sameValue(a: unknown, b: unknown): boolean {
  const norm = (v: unknown) => (v === undefined || v === "" ? null : v);
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

/**
 * A clash where the other device already has exactly this edit (for example
 * the same change made twice, or a save whose reply was lost) needs no review.
 * Returns the server's version when that is the case.
 */
async function alreadyMatches(op: OutboxOp): Promise<string | null> {
  if (op.kind !== "update" || !op.payload) return null;
  try {
    const supabase = createClient();
    const fields = COMPARED_FIELDS[op.entity];
    const { data, error } = await supabase
      .from(TABLE_FOR[op.entity])
      .select([...fields, "updated_at"].join(", "))
      .eq("id", op.entityId)
      .maybeSingle();
    if (error || !data) return null;
    const row = data as unknown as Record<string, unknown>;
    const payload = op.payload;
    const same = fields.every((field) => !(field in payload) || sameValue(row[field], payload[field]));
    return same ? ((row.updated_at as string) ?? null) : null;
  } catch {
    return null;
  }
}

/**
 * Sends every waiting edit, oldest first. Safe to call often, from any tab.
 * `assumeOnline` trusts a native "connected" signal when the WebView has not
 * caught up yet.
 */
export function syncOutbox(
  userId: string,
  options?: { assumeOnline?: boolean }
): Promise<SyncSummary> {
  if (running) return running;

  running = withSyncLock(() => runSync(userId, options)).finally(() => {
    running = null;
  });
  return running;
}

async function runSync(
  userId: string,
  options?: { assumeOnline?: boolean }
): Promise<SyncSummary> {
  const summary: SyncSummary = { synced: 0, conflicts: 0, errors: 0, remaining: 0 };
  const all = await listOutbox(userId);
  const pending = all.filter((op) => op.status === "pending");
  if (pending.length === 0 || (!navigator.onLine && !options?.assumeOnline)) {
    summary.remaining = pending.length;
    return summary;
  }

  // Items created here that have not reached the server: what belongs inside
  // them waits until they do.
  const unsent = new Set(all.filter((op) => op.kind === "create").map((op) => op.entityId));

  const done: OutboxOp[] = [];
  for (let i = 0; i < pending.length; i += 1) {
    // Another tab may have sent or changed it already.
    const op = await getOutboxOp(pending[i]!.key);
    if (!op || op.status !== "pending") continue;

    if (op.parentId && unsent.has(op.parentId)) {
      summary.remaining += 1;
      continue;
    }

    let result: ActionResult<unknown>;
    try {
      result = await sendOp(op);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error ?? "");
      if (isNetworkError(error)) {
        // Offline again: the rest waits for the next connection.
        summary.remaining += pending.length - i;
        break;
      }
      if (isStaleAppError(message)) {
        summary.remaining += pending.length - i;
        summary.blocked = "reload";
        break;
      }
      result = { ok: false, error: message || "Sync failed." };
    }

    if (result.ok) {
      await removeOutboxOp(op);
      if (op.kind !== "delete") {
        await recordServerVersion(userId, op.entity, op.entityId, op.baseUpdatedAt, result.updatedAt);
      }
      if (op.kind === "create") unsent.delete(op.entityId);
      done.push(op);
      summary.synced += 1;
      continue;
    }

    if (result.conflict === "changed") {
      const matching = await alreadyMatches(op);
      if (matching) {
        await removeOutboxOp(op);
        await recordServerVersion(userId, op.entity, op.entityId, op.baseUpdatedAt, matching);
        done.push(op);
        summary.synced += 1;
        continue;
      }
    }

    if (result.conflict) {
      await putOutboxOp({ ...op, status: "conflict", conflict: result.conflict, updatedAt: Date.now() });
      summary.conflicts += 1;
      continue;
    }

    const attempts = (op.attempts ?? 0) + 1;
    if (isTransientError(result.error) && attempts < MAX_TRANSIENT_ATTEMPTS) {
      // Signed out or the server is busy: keep it waiting and stop for now.
      await putOutboxOp({ ...op, attempts, updatedAt: Date.now() });
      summary.remaining += pending.length - i;
      if (needsSignIn(result.error)) summary.blocked = "sign-in";
      break;
    }

    await putOutboxOp({ ...op, status: "error", error: result.error, attempts, updatedAt: Date.now() });
    summary.errors += 1;
  }

  if (done.length > 0) await refreshLocalCopies(userId, done);
  announceSync(userId, summary);
  return summary;
}

// ---------------------------------------------------------------------------
// Settling conflicts and refused edits
// ---------------------------------------------------------------------------

export interface OtherVersion {
  exists: boolean;
  title: string;
  detail: string;
  updatedAt: string | null;
}

function preview(text: unknown, max = 160): string {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/** The copy on the server now, for showing next to this device's copy. */
export async function fetchOtherVersion(op: OutboxOp): Promise<OtherVersion | null> {
  try {
    const supabase = createClient();
    const table = TABLE_FOR[op.entity];
    const columns =
      table === "reviewers"
        ? "title, content, updated_at"
        : table === "questions"
          ? "question, explanation, updated_at"
          : "name, description, updated_at";
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .eq("id", op.entityId)
      .maybeSingle();
    if (error) return null;
    if (!data) return { exists: false, title: "", detail: "", updatedAt: null };
    const row = data as unknown as Record<string, unknown>;
    return {
      exists: true,
      title: preview(row.title ?? row.name ?? row.question, 100),
      detail: preview(row.content ?? row.description ?? row.explanation),
      updatedAt: (row.updated_at as string) ?? null,
    };
  } catch {
    return null;
  }
}

/** This device's copy, as text for the review screen. */
export function describeThisDevice(op: OutboxOp): { title: string; detail: string } {
  if (op.kind === "delete") return { title: op.label, detail: "Deleted on this device." };
  const p = op.payload ?? {};
  return {
    title: preview(p.title ?? p.name ?? p.question ?? op.label, 100),
    detail: preview(p.content ?? p.description ?? p.explanation),
  };
}

/** Edits inside an item (its topics, reviewers, questions), at any depth. */
async function descendantsOf(op: OutboxOp): Promise<OutboxOp[]> {
  const all = await listOutbox(op.userId);
  const found: OutboxOp[] = [];
  const parents = new Set([op.entityId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const candidate of all) {
      if (candidate.key === op.key || found.includes(candidate)) continue;
      if (candidate.parentId && parents.has(candidate.parentId)) {
        found.push(candidate);
        parents.add(candidate.entityId);
        grew = true;
      }
    }
  }
  return found;
}

/** Once an item reaches the server, what failed inside it can be sent again. */
async function reviveChildren(op: OutboxOp): Promise<void> {
  for (const child of await descendantsOf(op)) {
    if (child.status === "error") {
      await putOutboxOp({ ...child, status: "pending", error: undefined, attempts: 0, updatedAt: Date.now() });
    }
  }
}

async function finish(op: OutboxOp, result: ActionResult<unknown>): Promise<ActionResult<unknown>> {
  if (result.ok) {
    await removeOutboxOp(op);
    if (op.kind !== "delete") {
      await recordServerVersion(op.userId, op.entity, op.entityId, null, result.updatedAt);
    }
    await reviveChildren(op);
    await refreshLocalCopies(op.userId, [op]);
    announceSync(op.userId, { synced: 1, conflicts: 0, errors: 0, remaining: 0 });
  } else if (!result.conflict) {
    await putOutboxOp({ ...op, status: "error", error: result.error, updatedAt: Date.now() });
  }
  return result;
}

/** Undoes an item made on this device that will not be sent. */
async function removeLocally(op: OutboxOp): Promise<void> {
  if (op.entity === "subject") await applyLocalSubject(op.userId, "delete", op.entityId);
  else if (op.entity === "topic") await applyLocalTopic(op.userId, "delete", op.entityId);
  else if (op.entity === "reviewer") await applyLocalReviewer(op.userId, "delete", op.entityId);
  else await applyLocalStudyItem(op.userId, "delete", op.entityId, null, op.parentId);
}

/**
 * Keep this device's copy: overwrite the other version, restore an item that
 * was deleted elsewhere, or delete despite the other edit.
 */
export async function keepThisDevice(op: OutboxOp): Promise<ActionResult<unknown>> {
  const restore = op.conflict === "deleted" && op.kind !== "delete";
  if (op.conflict === "deleted" && op.kind === "delete") {
    // Both sides deleted it: nothing left to do.
    return finish(op, { ok: true, data: undefined });
  }
  return finish(op, await sendOp(op, { force: true, asCreate: restore }));
}

/** Keep the other version: drop this device's edit and load the server copy. */
export async function keepOtherVersion(op: OutboxOp): Promise<void> {
  await removeOutboxOp(op);
  if (op.conflict === "deleted") {
    // Gone elsewhere: remove it here too, with edits made inside it.
    for (const child of await descendantsOf(op)) await removeOutboxOp(child);
    await removeLocally(op);
  }
  await refreshLocalCopies(op.userId, [op]);
  announceSync(op.userId, { synced: 0, conflicts: 0, errors: 0, remaining: 0 });
}

/** Whether "keep both" makes sense: two copies of a reviewer, question or card. */
export function canKeepBoth(op: OutboxOp): boolean {
  return (
    op.conflict === "changed" &&
    op.kind === "update" &&
    (op.entity === "reviewer" || op.entity === "question" || op.entity === "flashcard")
  );
}

/**
 * Keep both: the other version stays as it is, and this device's copy is saved
 * as a new item next to it (a reviewer gets "(copy from this device)").
 */
export async function keepBoth(op: OutboxOp): Promise<ActionResult<unknown>> {
  if (!canKeepBoth(op) || !op.payload) return { ok: false, error: "Can't keep both here." };
  const payload =
    op.entity === "reviewer"
      ? { ...op.payload, title: `${String(op.payload.title ?? op.label)} (copy from this device)` }
      : op.payload;
  const copy: OutboxOp = { ...op, kind: "create", entityId: crypto.randomUUID(), payload };
  const result = await sendOp(copy, { force: true });
  if (!result.ok) return result;
  await removeOutboxOp(op);
  await refreshLocalCopies(op.userId, [op, copy]);
  announceSync(op.userId, { synced: 1, conflicts: 0, errors: 0, remaining: 0 });
  return result;
}

/** Send a refused edit again (after fixing what the server objected to). */
export async function retryOp(op: OutboxOp): Promise<void> {
  await putOutboxOp({
    ...op,
    status: "pending",
    error: undefined,
    conflict: undefined,
    attempts: 0,
    updatedAt: Date.now(),
  });
}

/** A name that is already taken: the field that holds it, for "save with a new name". */
function nameField(op: OutboxOp): "name" | "title" | null {
  if (op.kind === "delete" || !op.payload) return null;
  if (op.entity === "subject" || op.entity === "topic") return "name";
  if (op.entity === "reviewer") return "title";
  return null;
}

export function canRename(op: OutboxOp): boolean {
  return op.status === "error" && nameField(op) !== null && /already exists/i.test(op.error ?? "");
}

/**
 * Saves a refused edit under a new name, for "already exists": "(from this
 * device)" is added, then a number if that is taken too.
 */
export async function renameAndRetry(op: OutboxOp): Promise<void> {
  const field = nameField(op);
  if (!field || !op.payload) return;
  const current = String(op.payload[field] ?? op.label);
  // Taken again: count up ("from this device 2", "3", ...).
  const previous = /\s\(from this device(?: (\d+))?\)$/.exec(current);
  const attempt = previous ? Number(previous[1] ?? 1) + 1 : 1;
  const original = previous ? current.slice(0, previous.index) : current;
  const suffix = attempt <= 1 ? " (from this device)" : ` (from this device ${attempt})`;
  const limit = field === "title" ? 240 : 160;
  const renamed = `${original.slice(0, limit - suffix.length).trimEnd()}${suffix}`;
  const payload = { ...op.payload, [field]: renamed };
  const next: OutboxOp = { ...op, payload, label: renamed };
  // Show the new name on this device right away.
  if (op.entity === "subject") await applyLocalSubject(op.userId, "update", op.entityId, payload as never);
  else if (op.entity === "topic") await applyLocalTopic(op.userId, "update", op.entityId, payload as never);
  else await applyLocalReviewer(op.userId, "update", op.entityId, payload as never);
  await retryOp(next);
}

/** Discard a refused edit and load the server copy again. */
export async function discardOp(op: OutboxOp): Promise<void> {
  await removeOutboxOp(op);
  if (op.kind === "create") {
    // It never reached the server: take it off this device too, with
    // everything made inside it.
    for (const child of await descendantsOf(op)) {
      await removeOutboxOp(child);
      if (child.kind === "create") await removeLocally(child);
    }
    await removeLocally(op);
  }
  await refreshLocalCopies(op.userId, [op]);
  announceSync(op.userId, { synced: 0, conflicts: 0, errors: 0, remaining: 0 });
}
