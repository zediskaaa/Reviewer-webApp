import type { ImportFormat, UniversalReviewerDraft } from "@/lib/import/schema";
import type { AiPromptConfig } from "@/lib/import/prompt-generator";
import type { ImportDestinationState } from "@/components/import/import-preview-editor";

const STORAGE_PREFIX = "folion:smart_import_draft:v1:";
const MAX_PERSISTED_CHARS = 1_400_000; // ~1.4 MB UTF-16 budget to stay safely under Safari 5MB quota
const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface PersistedSmartImportDraft {
  version: 1;
  savedAt: number;
  sourceTab: "upload" | "paste" | "prompt";
  stage: "source" | "preview";
  pasteText: string;
  detectedFormat: ImportFormat;
  parseWarnings: string[];
  draft: UniversalReviewerDraft | null;
  destination: ImportDestinationState;
  promptConfig?: AiPromptConfig;
}

function getStorageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId || "anon"}`;
}

function hasMeaningfulDraft(snapshot: PersistedSmartImportDraft): boolean {
  return (
    snapshot.pasteText.trim().length > 0 ||
    (snapshot.draft !== null && snapshot.draft.questions.length > 0)
  );
}

/**
 * Saves the active Smart Import state across mobile app switches (e.g. Folionz <-> ChatGPT/Gemini)
 * and iOS/Android background tab evictions. Silently respects storage quotas and private browsing.
 */
export function saveSmartImportDraft(
  userId: string,
  snapshot: PersistedSmartImportDraft
): boolean {
  if (typeof window === "undefined") return false;
  const key = getStorageKey(userId);

  if (!hasMeaningfulDraft(snapshot)) {
    clearSmartImportDraft(userId);
    return true;
  }

  let serialized: string;
  try {
    serialized = JSON.stringify(snapshot);
  } catch {
    return false;
  }

  // If raw pasteText + parsed draft together exceed safe quota, keep the structured preview draft
  if (serialized.length > MAX_PERSISTED_CHARS && snapshot.draft) {
    try {
      const compact: PersistedSmartImportDraft = {
        ...snapshot,
        pasteText: "",
      };
      serialized = JSON.stringify(compact);
    } catch {
      return false;
    }
  }

  if (serialized.length > MAX_PERSISTED_CHARS) {
    return false;
  }

  let persisted = false;
  try {
    window.sessionStorage.setItem(key, serialized);
    persisted = true;
  } catch {
    // Ignore private-mode or quota failures
  }

  try {
    window.localStorage.setItem(key, serialized);
    persisted = true;
  } catch {
    // Ignore quota failures on mobile Safari
  }

  return persisted;
}

export function loadSmartImportDraft(
  userId: string
): PersistedSmartImportDraft | null {
  if (typeof window === "undefined") return null;
  const key = getStorageKey(userId);

  const rawCandidates: Array<string | null> = [];
  try {
    rawCandidates.push(window.sessionStorage.getItem(key));
  } catch {
    // Ignore
  }
  try {
    rawCandidates.push(window.localStorage.getItem(key));
  } catch {
    // Ignore
  }

  let newest: PersistedSmartImportDraft | null = null;
  const now = Date.now();

  for (const raw of rawCandidates) {
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as Partial<PersistedSmartImportDraft>;
      if (parsed.version !== 1 || typeof parsed.savedAt !== "number") continue;
      if (now - parsed.savedAt > DRAFT_MAX_AGE_MS) continue;
      if (
        typeof parsed.pasteText !== "string" ||
        (parsed.stage !== "source" && parsed.stage !== "preview")
      ) {
        continue;
      }
      const candidate = parsed as PersistedSmartImportDraft;
      if (!hasMeaningfulDraft(candidate)) continue;
      if (!newest || candidate.savedAt > newest.savedAt) {
        newest = candidate;
      }
    } catch {
      // Ignore corrupt cache entries
    }
  }

  return newest;
}

export function clearSmartImportDraft(userId: string): void {
  if (typeof window === "undefined") return;
  const key = getStorageKey(userId);
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore
  }
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}
