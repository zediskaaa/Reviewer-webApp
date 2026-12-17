/**
 * The outbox: edits made without a connection, kept on the device (IndexedDB)
 * until they reach the server. One entry per item, so several offline edits to
 * the same reviewer or question are sent as one, and an item created and then
 * deleted offline is never sent at all.
 */

export type OutboxEntity = "subject" | "topic" | "reviewer" | "question" | "flashcard";
export type OutboxKind = "create" | "update" | "delete";
/**
 * - pending: waiting for a connection.
 * - conflict: the item changed or was deleted elsewhere; the user decides.
 * - error: the server refused it (for example a duplicate name).
 */
export type OutboxStatus = "pending" | "conflict" | "error";
export type OutboxConflict = "changed" | "deleted";

export interface OutboxOp {
  /** `${userId}:${entity}:${entityId}` */
  key: string;
  userId: string;
  entity: OutboxEntity;
  entityId: string;
  kind: OutboxKind;
  /** The validated form input for creates and updates; null for deletes. */
  payload: Record<string, unknown> | null;
  /** The item's `updated_at` when this device last had the server copy. */
  baseUpdatedAt: string | null;
  /** subject_id for topics, topic_id for reviewers, questions and flashcards. */
  parentId: string | null;
  /** A readable name for the sync screen (title, name or question). */
  label: string;
  /** Send order: the first edit of each item keeps its place. */
  seq: number;
  status: OutboxStatus;
  conflict?: OutboxConflict;
  error?: string;
  /** Temporary failures so far (signed out, server busy). */
  attempts?: number;
  updatedAt: number;
}

export type NewOutboxOp = Omit<OutboxOp, "key" | "seq" | "status" | "updatedAt">;

export const OUTBOX_EVENT = "folionz-outbox-change";

const DB_NAME = "folionz-outbox";
const DB_VERSION = 1;
const STORE = "ops";

let seqCounter = 0;
function nextSeq(): number {
  seqCounter = (seqCounter + 1) % 1000;
  return Date.now() * 1000 + seqCounter;
}

export function outboxKey(userId: string, entity: OutboxEntity, entityId: string): string {
  // Questions and flashcards share one table and one id space.
  const family = entity === "flashcard" ? "question" : entity;
  return `${userId}:${family}:${entityId}`;
}

function openOutboxDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "key" });
        store.createIndex("by_user", "userId", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open outbox"));
  });
}

async function withOutbox<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T> | void
): Promise<T | undefined> {
  const db = await openOutboxDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = action(tx.objectStore(STORE));
      let result: T | undefined;
      if (req) req.onsuccess = () => (result = req.result);
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error ?? new Error("Outbox request failed"));
      tx.onabort = () => reject(tx.error ?? new Error("Outbox request aborted"));
    });
  } finally {
    db.close();
  }
}

const CHANNEL_NAME = "folionz-outbox";
let channel: BroadcastChannel | null = null;

/** Tells other open tabs of the app that the outbox changed. */
function outboxChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  channel ??= new BroadcastChannel(CHANNEL_NAME);
  return channel;
}

function notifyChange(userId: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OUTBOX_EVENT, { detail: { userId } }));
  try {
    outboxChannel()?.postMessage({ userId });
  } catch {
    // Another tab missing one update only delays its banner.
  }
}

/** Calls `listener` when another tab changes the outbox. */
export function onOutboxChangeElsewhere(listener: () => void): () => void {
  const bc = outboxChannel();
  if (!bc) return () => {};
  bc.addEventListener("message", listener);
  return () => bc.removeEventListener("message", listener);
}

export async function listOutbox(userId: string): Promise<OutboxOp[]> {
  try {
    const all = await withOutbox<OutboxOp[]>("readonly", (store) =>
      store.index("by_user").getAll(userId)
    );
    return (all ?? []).sort((a, b) => a.seq - b.seq);
  } catch {
    return [];
  }
}

export async function getOutboxOp(key: string): Promise<OutboxOp | null> {
  try {
    return (await withOutbox<OutboxOp>("readonly", (store) => store.get(key))) ?? null;
  } catch {
    return null;
  }
}

export async function countOutbox(userId: string): Promise<number> {
  return (await listOutbox(userId)).length;
}

export async function putOutboxOp(op: OutboxOp): Promise<void> {
  await withOutbox("readwrite", (store) => {
    store.put(op);
  });
  notifyChange(op.userId);
}

export async function removeOutboxOp(op: Pick<OutboxOp, "key" | "userId">): Promise<void> {
  await withOutbox("readwrite", (store) => {
    store.delete(op.key);
  });
  notifyChange(op.userId);
}

export async function clearOutbox(userId: string): Promise<void> {
  const ops = await listOutbox(userId);
  await withOutbox("readwrite", (store) => {
    for (const op of ops) store.delete(op.key);
  });
  notifyChange(userId);
}

/**
 * Combines a new offline edit with what is already waiting for the same item:
 * - create, then update → one create with the latest content;
 * - create, then delete → nothing is sent;
 * - update, then update → one update, still checked against the original version;
 * - update, then delete → one delete, checked against the original version.
 * Returns the entry now waiting, or null when nothing needs sending.
 */
export function coalesceOutboxOp(existing: OutboxOp | null, next: NewOutboxOp): OutboxOp | null {
  const now = Date.now();
  const key = outboxKey(next.userId, next.entity, next.entityId);

  if (!existing) {
    return { ...next, key, seq: nextSeq(), status: "pending", updatedAt: now };
  }

  const base: Omit<OutboxOp, "kind" | "payload"> = {
    ...existing,
    // A flashcard edited from the question editor keeps the newest API.
    entity: next.entity,
    label: next.label || existing.label,
    parentId: next.parentId ?? existing.parentId,
    status: "pending",
    conflict: undefined,
    error: undefined,
    attempts: 0,
    updatedAt: now,
  };

  if (existing.kind === "create") {
    if (next.kind === "delete") return null;
    return { ...base, kind: "create", payload: next.payload };
  }
  if (existing.kind === "update") {
    if (next.kind === "delete") return { ...base, kind: "delete", payload: null };
    return { ...base, kind: "update", payload: next.payload };
  }
  // Already deleted on this device: a later edit cannot apply.
  return existing;
}

/**
 * Adds an offline edit to the outbox. `dropChildrenOf` lists parent ids whose
 * waiting edits become pointless, for example everything inside a topic that
 * is being deleted.
 */
export async function enqueueOutboxOp(
  next: NewOutboxOp,
  dropChildrenOf: string[] = [],
  /** Saves it straight into review, for an online edit that hit a conflict. */
  overrides?: Pick<Partial<OutboxOp>, "status" | "conflict" | "error">
): Promise<OutboxOp | null> {
  const key = outboxKey(next.userId, next.entity, next.entityId);
  const existing = await getOutboxOp(key);
  let merged = coalesceOutboxOp(existing, next);
  if (merged && overrides) merged = { ...merged, ...overrides };
  const parents = new Set(dropChildrenOf);

  const children =
    parents.size > 0
      ? (await listOutbox(next.userId)).filter(
          (op) => op.key !== key && op.parentId !== null && parents.has(op.parentId)
        )
      : [];

  await withOutbox("readwrite", (store) => {
    if (merged) store.put(merged);
    else store.delete(key);
    for (const child of children) store.delete(child.key);
  });
  notifyChange(next.userId);
  return merged;
}
