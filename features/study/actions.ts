"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireWorkspaceUser } from "@/lib/supabase/auth";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";
import {
  bulkQuestionArraySchema,
  flashcardInputSchema,
  questionInputSchema,
  reviewerInputSchema,
  subjectInputSchema,
  topicInputSchema,
  uuidSchema,
} from "@/lib/validation/schemas";
import {
  buildFlashcardDuplicateSignature,
  buildQuestionDuplicateSignature,
  buildUniqueCopyQuestionText,
  findDuplicateChoiceText,
  hasDuplicateByKey,
} from "@/lib/validation/duplicates";
import {
  QUESTION_TYPE_LABELS,
  type FlashcardOnlyType,
} from "@/types/database";

const bulkDeleteIdsSchema = z
  .array(uuidSchema)
  .min(1, "Select at least one question to delete.")
  .max(250, "Delete at most 250 questions at once.");

/**
 * Why a guarded write (an offline edit being synced) was refused:
 * - "changed": the item was edited elsewhere since this device last saw it.
 * - "deleted": the item no longer exists.
 */
export type WriteConflict = "changed" | "deleted";

export type ActionResult<T = undefined> =
  /** `updatedAt`: the row's new server version after a create or update. */
  | { ok: true; data: T; updatedAt?: string }
  | { ok: false; error: string; conflict?: WriteConflict };

/** Options for creates replayed from a device: keep the id it chose offline. */
export interface CreateWriteOptions {
  id?: string;
}

/**
 * Options for updates and deletes replayed from a device: only write when the
 * row still has the `updated_at` the device last saw, so edits never overwrite
 * a change made elsewhere.
 */
export interface GuardedWriteOptions {
  expectedUpdatedAt?: string;
}

type StudyTable = "subjects" | "topics" | "reviewers" | "questions";
type ServerSupabase = Awaited<ReturnType<typeof createServerSupabaseClient>>;

const CONFLICT_MESSAGES: Record<WriteConflict, string> = {
  changed: "This item was changed on another device.",
  deleted: "This item was deleted on another device.",
};

function conflictResult(conflict: WriteConflict): {
  ok: false;
  error: string;
  conflict: WriteConflict;
} {
  return { ok: false, error: CONFLICT_MESSAGES[conflict], conflict };
}

function parseClientId(options?: CreateWriteOptions): string | null | false {
  if (!options?.id) return null;
  const valid = uuidSchema.safeParse(options.id);
  return valid.success ? valid.data : false;
}

/**
 * The millisecond a version falls in. A device may hold the timestamp rounded
 * to milliseconds, so the check matches that millisecond instead of the exact
 * microsecond value (two saves in the same millisecond are not realistic).
 */
function versionWindow(version: string): { from: string; to: string } | null {
  const ms = Date.parse(version);
  if (!Number.isFinite(ms)) return null;
  return { from: new Date(ms).toISOString(), to: new Date(ms + 1).toISOString() };
}

/** The row's current `updated_at`, or null when it does not exist. */
async function rowVersion(
  supabase: ServerSupabase,
  table: StudyTable,
  id: string,
  userId: string
): Promise<string | null> {
  const { data } = await supabase
    .from(table)
    .select("id, updated_at")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  return data ? (data.updated_at as string) : null;
}

async function rowExists(
  supabase: ServerSupabase,
  table: StudyTable,
  id: string,
  userId: string
): Promise<boolean> {
  return (await rowVersion(supabase, table, id, userId)) !== null;
}

/**
 * Updates one owned row. With `expectedUpdatedAt`, the update only applies
 * when the row is unchanged since then; otherwise it reports the conflict.
 */
async function updateOwnedRow(
  supabase: ServerSupabase,
  table: StudyTable,
  id: string,
  userId: string,
  row: Record<string, unknown>,
  guard?: GuardedWriteOptions
): Promise<{
  error: { code?: string; message: string } | null;
  conflict?: WriteConflict;
  updatedAt?: string;
}> {
  let query = supabase.from(table).update(row).eq("id", id).eq("user_id", userId);
  if (guard?.expectedUpdatedAt) {
    const range = versionWindow(guard.expectedUpdatedAt);
    query = range
      ? query.gte("updated_at", range.from).lt("updated_at", range.to)
      : query.eq("updated_at", guard.expectedUpdatedAt);
  }
  const { data, error } = await query.select("id, updated_at");
  if (error) return { error };
  if (guard?.expectedUpdatedAt && (!data || data.length === 0)) {
    const exists = await rowExists(supabase, table, id, userId);
    return { error: null, conflict: exists ? "changed" : "deleted" };
  }
  return { error: null, updatedAt: (data?.[0]?.updated_at as string | undefined) ?? undefined };
}

/**
 * Deletes one owned row. With `expectedUpdatedAt`, a row edited elsewhere is
 * kept and reported as a conflict; a row already gone counts as deleted.
 */
async function deleteOwnedRow(
  supabase: ServerSupabase,
  table: StudyTable,
  id: string,
  userId: string,
  guard?: GuardedWriteOptions
): Promise<{ error: { message: string } | null; conflict?: WriteConflict }> {
  let query = supabase.from(table).delete().eq("id", id).eq("user_id", userId);
  if (guard?.expectedUpdatedAt) {
    const range = versionWindow(guard.expectedUpdatedAt);
    query = range
      ? query.gte("updated_at", range.from).lt("updated_at", range.to)
      : query.eq("updated_at", guard.expectedUpdatedAt);
  }
  const { data, error } = await query.select("id");
  if (error) return { error };
  if (guard?.expectedUpdatedAt && (!data || data.length === 0)) {
    const exists = await rowExists(supabase, table, id, userId);
    if (exists) return { error: null, conflict: "changed" };
  }
  return { error: null };
}

function formatZodError(
  issues: Array<{ path: PropertyKey[]; message: string }>
): string {
  const first = issues[0];
  if (!first) return "Validation failed.";
  const path = first.path.map(String).join(".");
  return path ? `${path}: ${first.message}` : first.message;
}

// ============================================================================
// SUBJECTS (Owner-Scoped)
// ============================================================================

function isMissingSubjectColumnError(error: {
  code?: string;
  message?: string;
} | null): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  const msg = (error.message ?? "").toLowerCase();
  return (
    msg.includes("color") ||
    msg.includes("cover_image_id") ||
    msg.includes("cover_position_x") ||
    msg.includes("cover_position_y")
  );
}

function isMissingCoverColumnError(error: {
  code?: string;
  message?: string;
} | null): boolean {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  if (
    msg.includes("cover_image_id") ||
    msg.includes("cover_position_x") ||
    msg.includes("cover_position_y")
  ) {
    return true;
  }
  return (
    (error.code === "42703" || error.code === "PGRST204") &&
    !msg.includes("color")
  );
}

async function assertOwnedReadyCoverImage(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  userId: string,
  coverImageId: string
): Promise<string | null> {
  const { data: asset, error } = await supabase
    .from("media_assets")
    .select("id")
    .eq("id", coverImageId)
    .eq("user_id", userId)
    .eq("asset_kind", "image")
    .eq("status", "ready")
    .maybeSingle();

  if (error || !asset) {
    return "Selected cover image is unavailable. Please upload it again.";
  }
  return null;
}

export async function createSubjectAction(
  input: unknown,
  options?: CreateWriteOptions
): Promise<ActionResult<{ id: string }>> {
  try {
    const { userId } = await requireWorkspaceUser();
    const parsed = subjectInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const clientId = parseClientId(options);
    if (clientId === false) return { ok: false, error: "Invalid subject ID." };

    const supabase = await createServerSupabaseClient();

    // A replayed offline create that already reached the server succeeds again.
    const replayed = clientId ? await rowVersion(supabase, "subjects", clientId, userId) : null;
    if (clientId && replayed) {
      return { ok: true, data: { id: clientId }, updatedAt: replayed };
    }
    const { data: existingSubjects } = await supabase
      .from("subjects")
      .select("id, name")
      .eq("user_id", userId);

    if (
      hasDuplicateByKey(
        parsed.data.name,
        existingSubjects ?? [],
        (s) => s.name
      )
    ) {
      return {
        ok: false,
        error: `A subject named "${parsed.data.name}" already exists.`,
      };
    }

    if (parsed.data.cover_image_id) {
      const coverErr = await assertOwnedReadyCoverImage(
        supabase,
        userId,
        parsed.data.cover_image_id
      );
      if (coverErr) return { ok: false, error: coverErr };
    }

    const { data, error } = await supabase
      .from("subjects")
      .insert({ ...parsed.data, user_id: userId, ...(clientId ? { id: clientId } : {}) })
      .select("id, updated_at")
      .single();

    if (error) {
      if (isMissingSubjectColumnError(error)) {
        // Retry without optional `color` first if only the color migration hasn't been applied yet
        const withoutColor = await supabase
          .from("subjects")
          .insert({
            name: parsed.data.name,
            description: parsed.data.description,
            cover_image_id: parsed.data.cover_image_id,
            cover_position_x: parsed.data.cover_position_x,
            cover_position_y: parsed.data.cover_position_y,
            user_id: userId,
            ...(clientId ? { id: clientId } : {}),
          })
          .select("id, updated_at")
          .single();
        if (!withoutColor.error && withoutColor.data) {
          revalidatePath("/subjects");
          return {
            ok: true,
            data: { id: withoutColor.data.id },
            updatedAt: withoutColor.data.updated_at as string,
          };
        }
        if (isMissingCoverColumnError(withoutColor.error ?? error)) {
          if (parsed.data.cover_image_id) {
            return {
              ok: false,
              error:
                "Subject cover images require running migration 20261204000005_subject_cover_images.sql in Supabase first.",
            };
          }
          const fallback = await supabase
            .from("subjects")
            .insert({
              name: parsed.data.name,
              description: parsed.data.description,
              user_id: userId,
              ...(clientId ? { id: clientId } : {}),
            })
            .select("id, updated_at")
            .single();
          if (!fallback.error && fallback.data) {
            revalidatePath("/subjects");
            return {
              ok: true,
              data: { id: fallback.data.id },
              updatedAt: fallback.data.updated_at as string,
            };
          }
        }
      }
      return {
        ok: false,
        error: getFriendlyErrorMessage(error.message, "Failed to create subject."),
      };
    }
    revalidatePath("/subjects");
    return { ok: true, data: { id: data.id }, updatedAt: data.updated_at as string };
  } catch (err) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(err, "Failed to create subject."),
    };
  }
}

export async function updateSubjectAction(
  id: string,
  input: unknown,
  options?: GuardedWriteOptions
): Promise<ActionResult> {
  try {
    const { userId } = await requireWorkspaceUser();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid subject ID." };

    const parsed = subjectInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const supabase = await createServerSupabaseClient();
    const { data: existingSubjects } = await supabase
      .from("subjects")
      .select("id, name")
      .eq("user_id", userId);

    if (
      hasDuplicateByKey(
        parsed.data.name,
        existingSubjects ?? [],
        (s) => s.name,
        validId.data
      )
    ) {
      return {
        ok: false,
        error: `A subject named "${parsed.data.name}" already exists.`,
      };
    }

    if (parsed.data.cover_image_id) {
      const coverErr = await assertOwnedReadyCoverImage(
        supabase,
        userId,
        parsed.data.cover_image_id
      );
      if (coverErr) return { ok: false, error: coverErr };
    }

    const { error, conflict, updatedAt } = await updateOwnedRow(
      supabase,
      "subjects",
      validId.data,
      userId,
      parsed.data,
      options
    );
    if (conflict) return conflictResult(conflict);

    if (error) {
      if (isMissingSubjectColumnError(error)) {
        const withoutColor = await updateOwnedRow(
          supabase,
          "subjects",
          validId.data,
          userId,
          {
            name: parsed.data.name,
            description: parsed.data.description,
            cover_image_id: parsed.data.cover_image_id,
            cover_position_x: parsed.data.cover_position_x,
            cover_position_y: parsed.data.cover_position_y,
          },
          options
        );
        if (withoutColor.conflict) return conflictResult(withoutColor.conflict);
        if (!withoutColor.error) {
          revalidatePath("/subjects");
          revalidatePath(`/subjects/${validId.data}`);
          return { ok: true, data: undefined, updatedAt: withoutColor.updatedAt };
        }
        if (isMissingCoverColumnError(withoutColor.error ?? error)) {
          if (parsed.data.cover_image_id) {
            return {
              ok: false,
              error:
                "Subject cover images require running migration 20261204000005_subject_cover_images.sql in Supabase first.",
            };
          }
          const fallback = await updateOwnedRow(
            supabase,
            "subjects",
            validId.data,
            userId,
            {
              name: parsed.data.name,
              description: parsed.data.description,
            },
            options
          );
          if (fallback.conflict) return conflictResult(fallback.conflict);
          if (!fallback.error) {
            revalidatePath("/subjects");
            revalidatePath(`/subjects/${validId.data}`);
            return { ok: true, data: undefined, updatedAt: fallback.updatedAt };
          }
        }
      }
      return {
        ok: false,
        error: getFriendlyErrorMessage(error.message, "Failed to update subject."),
      };
    }
    revalidatePath("/subjects");
    revalidatePath(`/subjects/${validId.data}`);
    return { ok: true, data: undefined, updatedAt };
  } catch (err) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(err, "Failed to update subject."),
    };
  }
}

export async function deleteSubjectAction(
  id: string,
  options?: GuardedWriteOptions
): Promise<ActionResult> {
  try {
    const { userId } = await requireWorkspaceUser();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid subject ID." };

    const supabase = await createServerSupabaseClient();
    const { error, conflict } = await deleteOwnedRow(
      supabase,
      "subjects",
      validId.data,
      userId,
      options
    );
    if (conflict) return conflictResult(conflict);

    if (error) {
      return {
        ok: false,
        error: getFriendlyErrorMessage(error.message, "Failed to delete subject."),
      };
    }
    revalidatePath("/subjects");
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(err, "Failed to delete subject."),
    };
  }
}

// ============================================================================
// TOPICS (Owner-Scoped + Composite FK Guarded)
// ============================================================================

export async function createTopicAction(
  input: unknown,
  options?: CreateWriteOptions
): Promise<ActionResult<{ id: string }>> {
  try {
    const { userId } = await requireWorkspaceUser();
    const parsed = topicInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const clientId = parseClientId(options);
    if (clientId === false) return { ok: false, error: "Invalid topic ID." };

    const supabase = await createServerSupabaseClient();

    // A replayed offline create that already reached the server succeeds again.
    const replayed = clientId ? await rowVersion(supabase, "topics", clientId, userId) : null;
    if (clientId && replayed) {
      return { ok: true, data: { id: clientId }, updatedAt: replayed };
    }
    const { data: existingTopics } = await supabase
      .from("topics")
      .select("id, name")
      .eq("user_id", userId)
      .eq("subject_id", parsed.data.subject_id);

    if (
      hasDuplicateByKey(parsed.data.name, existingTopics ?? [], (t) => t.name)
    ) {
      return {
        ok: false,
        error: `A topic named "${parsed.data.name}" already exists in this subject.`,
      };
    }

    const { data, error } = await supabase
      .from("topics")
      .insert({ ...parsed.data, user_id: userId, ...(clientId ? { id: clientId } : {}) })
      .select("id, updated_at")
      .single();

    if (error) {
      return {
        ok: false,
        error: getFriendlyErrorMessage(error.message, "Failed to create topic."),
      };
    }
    revalidatePath(`/subjects/${parsed.data.subject_id}`);
    return { ok: true, data: { id: data.id }, updatedAt: data.updated_at as string };
  } catch (err) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(err, "Failed to create topic."),
    };
  }
}

export async function updateTopicAction(
  id: string,
  input: unknown,
  options?: GuardedWriteOptions
): Promise<ActionResult> {
  try {
    const { userId } = await requireWorkspaceUser();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid topic ID." };

    const parsed = topicInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const supabase = await createServerSupabaseClient();
    const { data: existingTopics } = await supabase
      .from("topics")
      .select("id, name")
      .eq("user_id", userId)
      .eq("subject_id", parsed.data.subject_id);

    if (
      hasDuplicateByKey(
        parsed.data.name,
        existingTopics ?? [],
        (t) => t.name,
        validId.data
      )
    ) {
      return {
        ok: false,
        error: `A topic named "${parsed.data.name}" already exists in this subject.`,
      };
    }

    const { error, conflict, updatedAt } = await updateOwnedRow(
      supabase,
      "topics",
      validId.data,
      userId,
      {
        subject_id: parsed.data.subject_id,
        name: parsed.data.name,
        description: parsed.data.description,
      },
      options
    );
    if (conflict) return conflictResult(conflict);

    if (error) {
      return {
        ok: false,
        error: getFriendlyErrorMessage(error.message, "Failed to update topic."),
      };
    }
    revalidatePath(`/subjects/${parsed.data.subject_id}`);
    return { ok: true, data: undefined, updatedAt };
  } catch (err) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(err, "Failed to update topic."),
    };
  }
}

export async function deleteTopicAction(
  id: string,
  options?: GuardedWriteOptions
): Promise<ActionResult> {
  try {
    const { userId } = await requireWorkspaceUser();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid topic ID." };

    const supabase = await createServerSupabaseClient();
    const { error, conflict } = await deleteOwnedRow(
      supabase,
      "topics",
      validId.data,
      userId,
      options
    );
    if (conflict) return conflictResult(conflict);

    if (error) {
      return {
        ok: false,
        error: getFriendlyErrorMessage(error.message, "Failed to delete topic."),
      };
    }
    revalidatePath("/subjects");
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(err, "Failed to delete topic."),
    };
  }
}

// ============================================================================
// REVIEWERS (Owner-Scoped)
// ============================================================================

export async function createReviewerAction(
  input: unknown,
  options?: CreateWriteOptions
): Promise<ActionResult<{ id: string }>> {
  try {
    const { userId } = await requireWorkspaceUser();
    const parsed = reviewerInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const clientId = parseClientId(options);
    if (clientId === false) return { ok: false, error: "Invalid reviewer ID." };

    const supabase = await createServerSupabaseClient();

    // A replayed offline create that already reached the server succeeds again.
    const replayed = clientId ? await rowVersion(supabase, "reviewers", clientId, userId) : null;
    if (clientId && replayed) {
      return { ok: true, data: { id: clientId }, updatedAt: replayed };
    }
    const { data: existingReviewers } = await supabase
      .from("reviewers")
      .select("id, title")
      .eq("user_id", userId)
      .eq("topic_id", parsed.data.topic_id);

    if (
      hasDuplicateByKey(
        parsed.data.title,
        existingReviewers ?? [],
        (r) => r.title
      )
    ) {
      return {
        ok: false,
        error: `A reviewer titled "${parsed.data.title}" already exists in this topic.`,
      };
    }

    const { data, error } = await supabase
      .from("reviewers")
      .insert({ ...parsed.data, user_id: userId, ...(clientId ? { id: clientId } : {}) })
      .select("id, updated_at")
      .single();

    if (error) {
      return {
        ok: false,
        error: getFriendlyErrorMessage(error.message, "Failed to create reviewer."),
      };
    }
    revalidatePath("/reviewers");
    return { ok: true, data: { id: data.id }, updatedAt: data.updated_at as string };
  } catch (err) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(err, "Failed to create reviewer."),
    };
  }
}

export async function updateReviewerAction(
  id: string,
  input: unknown,
  options?: GuardedWriteOptions
): Promise<ActionResult> {
  try {
    const { userId } = await requireWorkspaceUser();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid reviewer ID." };

    const parsed = reviewerInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const supabase = await createServerSupabaseClient();
    const { data: existingReviewers } = await supabase
      .from("reviewers")
      .select("id, title")
      .eq("user_id", userId)
      .eq("topic_id", parsed.data.topic_id);

    if (
      hasDuplicateByKey(
        parsed.data.title,
        existingReviewers ?? [],
        (r) => r.title,
        validId.data
      )
    ) {
      return {
        ok: false,
        error: `A reviewer titled "${parsed.data.title}" already exists in this topic.`,
      };
    }

    const { error, conflict, updatedAt } = await updateOwnedRow(
      supabase,
      "reviewers",
      validId.data,
      userId,
      parsed.data,
      options
    );
    if (conflict) return conflictResult(conflict);

    if (error) {
      return {
        ok: false,
        error: getFriendlyErrorMessage(error.message, "Failed to update reviewer."),
      };
    }
    revalidatePath("/reviewers");
    revalidatePath(`/reviewers/${validId.data}`);
    return { ok: true, data: undefined, updatedAt };
  } catch (err) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(err, "Failed to update reviewer."),
    };
  }
}

export async function deleteReviewerAction(
  id: string,
  options?: GuardedWriteOptions
): Promise<ActionResult> {
  try {
    const { userId } = await requireWorkspaceUser();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid reviewer ID." };

    const supabase = await createServerSupabaseClient();
    const { error, conflict } = await deleteOwnedRow(
      supabase,
      "reviewers",
      validId.data,
      userId,
      options
    );
    if (conflict) return conflictResult(conflict);

    if (error) {
      return {
        ok: false,
        error: getFriendlyErrorMessage(error.message, "Failed to delete reviewer."),
      };
    }
    revalidatePath("/reviewers");
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(err, "Failed to delete reviewer."),
    };
  }
}

// ============================================================================
// QUESTIONS (Owner-Scoped + Duplicate + Validated Batch Import)
// ============================================================================

export async function createQuestionAction(
  input: unknown,
  options?: CreateWriteOptions
): Promise<ActionResult<{ id: string }>> {
  try {
    const { userId } = await requireWorkspaceUser();
    const parsed = questionInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const clientId = parseClientId(options);
    if (clientId === false) return { ok: false, error: "Invalid question ID." };

    if (parsed.data.type === "multiple_choice") {
      const dupChoice = findDuplicateChoiceText(parsed.data.choices);
      if (dupChoice) {
        return {
          ok: false,
          error: `Duplicate multiple-choice option: "${dupChoice}". Each option must be unique.`,
        };
      }
    }

    const row = {
      ...(clientId ? { id: clientId } : {}),
      user_id: userId,
      topic_id: parsed.data.topic_id,
      type: parsed.data.type,
      question: parsed.data.question,
      question_json: parsed.data.question_json,
      choices: parsed.data.choices,
      answer: parsed.data.answer,
      explanation: parsed.data.explanation,
      explanation_json: parsed.data.explanation_json,
      tags: parsed.data.tags,
    };

    const supabase = await createServerSupabaseClient();

    // A replayed offline create that already reached the server succeeds again.
    const replayed = clientId ? await rowVersion(supabase, "questions", clientId, userId) : null;
    if (clientId && replayed) {
      return { ok: true, data: { id: clientId }, updatedAt: replayed };
    }
    const { data: existingQuestions } = await supabase
      .from("questions")
      .select("id, type, question")
      .eq("user_id", userId)
      .eq("topic_id", parsed.data.topic_id)
      .eq("type", parsed.data.type);

    const targetSig = buildQuestionDuplicateSignature(parsed.data);
    if (
      (existingQuestions ?? []).some(
        (q) => buildQuestionDuplicateSignature(q) === targetSig
      )
    ) {
      return {
        ok: false,
        error: `A ${QUESTION_TYPE_LABELS[parsed.data.type]} question with this exact prompt already exists in this topic.`,
      };
    }

    const { data, error } = await supabase
      .from("questions")
      .insert(row)
      .select("id, updated_at")
      .single();

    if (error) {
      return {
        ok: false,
        error: getFriendlyErrorMessage(error.message, "Failed to add question."),
      };
    }
    return { ok: true, data: { id: data.id }, updatedAt: data.updated_at as string };
  } catch (err) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(err, "Failed to add question."),
    };
  }
}

export async function updateQuestionAction(
  id: string,
  input: unknown,
  options?: GuardedWriteOptions
): Promise<ActionResult> {
  try {
    const { userId } = await requireWorkspaceUser();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid question ID." };

    const parsed = questionInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    if (parsed.data.type === "multiple_choice") {
      const dupChoice = findDuplicateChoiceText(parsed.data.choices);
      if (dupChoice) {
        return {
          ok: false,
          error: `Duplicate multiple-choice option: "${dupChoice}". Each option must be unique.`,
        };
      }
    }

    const row = {
      topic_id: parsed.data.topic_id,
      type: parsed.data.type,
      question: parsed.data.question,
      question_json: parsed.data.question_json,
      choices: parsed.data.choices,
      answer: parsed.data.answer,
      explanation: parsed.data.explanation,
      explanation_json: parsed.data.explanation_json,
      tags: parsed.data.tags,
    };

    const supabase = await createServerSupabaseClient();
    const { data: existingQuestions } = await supabase
      .from("questions")
      .select("id, type, question")
      .eq("user_id", userId)
      .eq("topic_id", parsed.data.topic_id)
      .eq("type", parsed.data.type);

    const targetSig = buildQuestionDuplicateSignature(parsed.data);
    if (
      (existingQuestions ?? []).some(
        (q) =>
          q.id !== validId.data &&
          buildQuestionDuplicateSignature(q) === targetSig
      )
    ) {
      return {
        ok: false,
        error: `A ${QUESTION_TYPE_LABELS[parsed.data.type]} question with this exact prompt already exists in this topic.`,
      };
    }

    const { error, conflict, updatedAt } = await updateOwnedRow(
      supabase,
      "questions",
      validId.data,
      userId,
      row,
      options
    );
    if (conflict) return conflictResult(conflict);

    if (error) {
      return {
        ok: false,
        error: getFriendlyErrorMessage(error.message, "Failed to update question."),
      };
    }
    return { ok: true, data: undefined, updatedAt };
  } catch (err) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(err, "Failed to update question."),
    };
  }
}

export async function duplicateQuestionAction(
  id: string
): Promise<ActionResult<{ id: string }>> {
  try {
    const { userId } = await requireWorkspaceUser();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid question ID." };

    const supabase = await createServerSupabaseClient();
    const { data: source, error: fetchError } = await supabase
      .from("questions")
      .select(
        "topic_id, type, question, question_json, choices, answer, explanation, explanation_json, tags"
      )
      .eq("id", validId.data)
      .eq("user_id", userId)
      .single();

    if (fetchError || !source) {
      return { ok: false, error: "Question not found." };
    }

    const { data: siblingQuestions } = await supabase
      .from("questions")
      .select("question")
      .eq("user_id", userId)
      .eq("topic_id", source.topic_id)
      .eq("type", source.type);

    const copyText = buildUniqueCopyQuestionText(
      source.question,
      (siblingQuestions ?? []).map((q) => q.question),
      2000
    );
    const { data: inserted, error: insertError } = await supabase
      .from("questions")
      .insert({
        user_id: userId,
        topic_id: source.topic_id,
        type: source.type,
        question: copyText,
        question_json: source.question_json,
        choices: source.choices,
        answer: source.answer,
        explanation: source.explanation,
        explanation_json: source.explanation_json,
        tags: source.tags ?? [],
      })
      .select("id, updated_at")
      .single();

    if (insertError) {
      return {
        ok: false,
        error: getFriendlyErrorMessage(
          insertError.message,
          "Failed to duplicate question."
        ),
      };
    }
    return { ok: true, data: { id: inserted.id }, updatedAt: inserted.updated_at as string };
  } catch (err) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(err, "Failed to duplicate question."),
    };
  }
}

export async function deleteQuestionAction(
  id: string,
  options?: GuardedWriteOptions
): Promise<ActionResult> {
  try {
    const { userId } = await requireWorkspaceUser();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid question ID." };

    const supabase = await createServerSupabaseClient();
    const { error, conflict } = await deleteOwnedRow(
      supabase,
      "questions",
      validId.data,
      userId,
      options
    );
    if (conflict) return conflictResult(conflict);

    if (error) {
      return {
        ok: false,
        error: getFriendlyErrorMessage(error.message, "Failed to delete question."),
      };
    }
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(err, "Failed to delete question."),
    };
  }
}

export async function bulkDeleteQuestionsAction(
  ids: unknown
): Promise<ActionResult<{ deletedCount: number }>> {
  try {
    const { userId } = await requireWorkspaceUser();
    const parsed = bulkDeleteIdsSchema.safeParse(ids);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const uniqueIds = Array.from(new Set(parsed.data));
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase
      .from("questions")
      .delete()
      .in("id", uniqueIds)
      .eq("user_id", userId)
      .select("id");

    if (error) {
      return {
        ok: false,
        error: getFriendlyErrorMessage(
          error.message,
          "Failed to delete selected questions."
        ),
      };
    }
    return {
      ok: true,
      data: { deletedCount: data?.length ?? uniqueIds.length },
    };
  } catch (err) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(
        err,
        "Failed to delete selected questions."
      ),
    };
  }
}

export async function bulkImportQuestionsAction(
  items: unknown
): Promise<ActionResult<{ insertedCount: number }>> {
  try {
    const { userId } = await requireWorkspaceUser();
    const parsed = bulkQuestionArraySchema.safeParse(items);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const batchSeen = new Set<string>();
    for (const item of parsed.data) {
      const key = `${item.topic_id}::${buildQuestionDuplicateSignature(item)}`;
      if (batchSeen.has(key)) {
        return {
          ok: false,
          error: `Duplicate question found in import batch: "${item.question.slice(0, 80)}". Remove duplicate entries before importing.`,
        };
      }
      batchSeen.add(key);
    }

    const topicIds = Array.from(new Set(parsed.data.map((i) => i.topic_id)));
    const supabase = await createServerSupabaseClient();
    const { data: existingRows } = await supabase
      .from("questions")
      .select("topic_id, type, question")
      .eq("user_id", userId)
      .in("topic_id", topicIds);

    const existingSignatures = new Set(
      (existingRows ?? []).map(
        (r) => `${r.topic_id}::${buildQuestionDuplicateSignature(r)}`
      )
    );
    const existingDuplicates = parsed.data.filter((item) =>
      existingSignatures.has(
        `${item.topic_id}::${buildQuestionDuplicateSignature(item)}`
      )
    );
    if (existingDuplicates.length > 0) {
      const first = existingDuplicates[0]!;
      return {
        ok: false,
        error:
          existingDuplicates.length === 1
            ? `This question already exists in the topic: "${first.question.slice(0, 80)}".`
            : `${existingDuplicates.length} questions in this import already exist in the topic (e.g., "${first.question.slice(0, 64)}"). Remove duplicates before importing.`,
      };
    }

    const rows = parsed.data.map((item) => ({
      user_id: userId,
      topic_id: item.topic_id,
      type: item.type,
      question: item.question,
      question_json: item.question_json,
      choices: item.choices,
      answer: item.answer,
      explanation: item.explanation,
      explanation_json: item.explanation_json,
      tags: item.tags,
    }));

    const { data, error } = await supabase
      .from("questions")
      .insert(rows)
      .select("id");

    if (error) {
      return {
        ok: false,
        error: getFriendlyErrorMessage(error.message, "Bulk import failed."),
      };
    }
    return {
      ok: true,
      data: { insertedCount: data?.length ?? rows.length },
    };
  } catch (err) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(err, "Bulk import failed."),
    };
  }
}

// ============================================================================
// MANUAL FLASHCARDS (BASIC / REVERSED / CLOZE / IMAGE OCCLUSION — OWNER-SCOPED)
// ============================================================================

export async function createFlashcardAction(
  input: unknown,
  options?: CreateWriteOptions
): Promise<ActionResult<{ id: string }>> {
  try {
    const { userId } = await requireWorkspaceUser();
    const parsed = flashcardInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const clientId = parseClientId(options);
    if (clientId === false) return { ok: false, error: "Invalid flashcard ID." };

    const row = {
      ...(clientId ? { id: clientId } : {}),
      user_id: userId,
      topic_id: parsed.data.topic_id,
      type: parsed.data.type,
      question: parsed.data.question,
      question_json: parsed.data.question_json,
      choices: parsed.data.choices,
      answer: parsed.data.answer,
      explanation: parsed.data.explanation,
      explanation_json: parsed.data.explanation_json,
      tags: parsed.data.tags,
    };

    const supabase = await createServerSupabaseClient();

    // A replayed offline create that already reached the server succeeds again.
    const replayed = clientId ? await rowVersion(supabase, "questions", clientId, userId) : null;
    if (clientId && replayed) {
      return { ok: true, data: { id: clientId }, updatedAt: replayed };
    }
    const { data: existingCards } = await supabase
      .from("questions")
      .select("id, type, question, question_json, answer")
      .eq("user_id", userId)
      .eq("topic_id", parsed.data.topic_id)
      .eq("type", parsed.data.type);

    const cardSig = buildFlashcardDuplicateSignature({
      type: parsed.data.type,
      question: parsed.data.question,
      question_json: parsed.data.question_json,
      answer: parsed.data.answer,
    });
    if (
      (existingCards ?? []).some(
        (c) =>
          buildFlashcardDuplicateSignature({
            type: c.type as FlashcardOnlyType,
            question: c.question,
            question_json: c.question_json,
            answer: c.answer,
          }) === cardSig
      )
    ) {
      return {
        ok: false,
        error: "A duplicate flashcard already exists in this topic.",
      };
    }

    const { data, error } = await supabase
      .from("questions")
      .insert(row)
      .select("id, updated_at")
      .single();

    if (error) {
      return {
        ok: false,
        error: getFriendlyErrorMessage(error.message, "Failed to create flashcard."),
      };
    }
    revalidatePath("/flashcards");
    return { ok: true, data: { id: data.id }, updatedAt: data.updated_at as string };
  } catch (err) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(err, "Failed to create flashcard."),
    };
  }
}

export async function updateFlashcardAction(
  id: string,
  input: unknown,
  options?: GuardedWriteOptions
): Promise<ActionResult> {
  try {
    const { userId } = await requireWorkspaceUser();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid flashcard ID." };

    const parsed = flashcardInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const row = {
      topic_id: parsed.data.topic_id,
      type: parsed.data.type,
      question: parsed.data.question,
      question_json: parsed.data.question_json,
      choices: parsed.data.choices,
      answer: parsed.data.answer,
      explanation: parsed.data.explanation,
      explanation_json: parsed.data.explanation_json,
      tags: parsed.data.tags,
    };

    const supabase = await createServerSupabaseClient();
    const { data: existingCards } = await supabase
      .from("questions")
      .select("id, type, question, question_json, answer")
      .eq("user_id", userId)
      .eq("topic_id", parsed.data.topic_id)
      .eq("type", parsed.data.type);

    const cardSig = buildFlashcardDuplicateSignature({
      type: parsed.data.type,
      question: parsed.data.question,
      question_json: parsed.data.question_json,
      answer: parsed.data.answer,
    });
    if (
      (existingCards ?? []).some(
        (c) =>
          c.id !== validId.data &&
          buildFlashcardDuplicateSignature({
            type: c.type as FlashcardOnlyType,
            question: c.question,
            question_json: c.question_json,
            answer: c.answer,
          }) === cardSig
      )
    ) {
      return {
        ok: false,
        error: "A duplicate flashcard already exists in this topic.",
      };
    }

    const { error, conflict, updatedAt } = await updateOwnedRow(
      supabase,
      "questions",
      validId.data,
      userId,
      row,
      options
    );
    if (conflict) return conflictResult(conflict);

    if (error) {
      return {
        ok: false,
        error: getFriendlyErrorMessage(error.message, "Failed to update flashcard."),
      };
    }
    revalidatePath("/flashcards");
    return { ok: true, data: undefined, updatedAt };
  } catch (err) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(err, "Failed to update flashcard."),
    };
  }
}
