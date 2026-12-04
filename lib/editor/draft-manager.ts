import {
  EMPTY_RICH_TEXT_DOC,
  isRichTextDocEmpty,
  sanitizeRichTextDoc,
} from "@/lib/rich-text/schema";
import type { RichTextDoc } from "@/types/database";

export type LocalDraftKind = "reviewer" | "flashcard" | "question";

export type LocalDraftStatus = "idle" | "saving" | "saved" | "error";

/**
 * Resolves the truthful UI status for debounced localStorage draft persistence.
 * Never reports `"saved"` unless the latest content hash was actually written.
 */
export function resolveLocalDraftStatus(params: {
  isDirty: boolean;
  currentHash: string;
  savedHash: string | null;
  failedHash: string | null;
}): LocalDraftStatus {
  if (!params.isDirty) return "idle";
  if (params.failedHash === params.currentHash) return "error";
  if (params.savedHash === params.currentHash) return "saved";
  return "saving";
}

export interface FieldEditSession<TField extends string = string> {
  field: TField;
  label: string;
  /** Immutable snapshot captured when entering this individual field editor */
  snapshot: RichTextDoc;
  /** Context-aware reassurance text shown if the user cancels with unconfirmed edits */
  preserveHint: string;
}

export interface FieldDiscardPromptSpec {
  title: string;
  description: string;
  cancelLabel: string;
  confirmLabel: string;
}

/**
 * Produces an isolated deep clone of a Tiptap rich-text document so editing
 * inside a nested field session never mutates the captured pre-session snapshot.
 */
export function cloneRichTextDoc(doc: RichTextDoc | null | undefined): RichTextDoc {
  const safe = sanitizeRichTextDoc(doc) ?? EMPTY_RICH_TEXT_DOC;
  if (typeof structuredClone === "function") {
    return structuredClone(safe);
  }
  return JSON.parse(JSON.stringify(safe)) as RichTextDoc;
}

/**
 * Compares two rich-text documents semantically after sanitization.
 * Treats two empty documents (e.g., typing then deleting everything back to empty)
 * as equal so no unnecessary discard confirmation is shown.
 */
export function areRichTextDocsEqual(
  a: RichTextDoc | null | undefined,
  b: RichTextDoc | null | undefined
): boolean {
  const normA = sanitizeRichTextDoc(a) ?? EMPTY_RICH_TEXT_DOC;
  const normB = sanitizeRichTextDoc(b) ?? EMPTY_RICH_TEXT_DOC;
  if (isRichTextDocEmpty(normA) && isRichTextDocEmpty(normB)) {
    return true;
  }
  return JSON.stringify(normA) === JSON.stringify(normB);
}

/**
 * Creates a fresh isolated editing session snapshot for an individual nested field.
 */
export function createFieldEditSession<TField extends string>(params: {
  field: TField;
  label: string;
  currentDoc: RichTextDoc | null | undefined;
  preserveHint: string;
}): FieldEditSession<TField> {
  return {
    field: params.field,
    label: params.label,
    snapshot: cloneRichTextDoc(params.currentDoc),
    preserveHint: params.preserveHint,
  };
}

/**
 * Returns true only when meaningful unconfirmed changes were made inside the
 * active nested field session compared to its entry snapshot.
 */
export function hasFieldSessionChanges<TField extends string>(
  session: FieldEditSession<TField> | null,
  currentDoc: RichTextDoc | null | undefined
): boolean {
  if (!session) return false;
  return !areRichTextDocsEqual(session.snapshot, currentDoc);
}

/**
 * Builds context-specific discard confirmation copy strictly scoped to the
 * nested field being exited (never showing a misleading parent-level discard prompt).
 */
export function buildFieldDiscardPrompt(
  session: FieldEditSession
): FieldDiscardPromptSpec {
  return {
    title: `Discard changes to ${session.label}?`,
    description: session.preserveHint,
    cancelLabel: "Keep editing",
    confirmLabel: "Discard changes",
  };
}

/**
 * Builds an isolated client-side localStorage draft key scoped by entity kind,
 * user ID, and item ID (or "new" for creation drafts).
 * Reuses the existing `folio:draft:reviewer:v2:` prefix for seamless compatibility.
 */
export function buildLocalDraftKey(
  kind: LocalDraftKind,
  userId: string,
  itemId?: string | null
): string {
  return `folio:draft:${kind}:v2:${userId}:${itemId || "new"}`;
}

export function readLocalDraft<TPayload>(
  key: string,
  parse: (raw: unknown) => TPayload | null
): TPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeLocalDraft<TPayload>(key: string, payload: TPayload): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearLocalDraft(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore restricted storage environments
  }
}
