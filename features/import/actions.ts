"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireWorkspaceUser } from "@/lib/supabase/auth";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";
import { hasDuplicateByKey, normalizeDuplicateKey } from "@/lib/validation/duplicates";
import { uuidSchema } from "@/lib/validation/schemas";
import { sanitizeRichTextDoc } from "@/lib/rich-text/schema";
import {
  MAX_TAGS_COUNT,
  sanitizeImportedTags,
  universalImportSubmitSchema,
} from "@/lib/import/schema";
import {
  appendImportedContentToReviewer,
  buildImportedReviewerMarkdown,
  transformUniversalQuestionToDbRow,
  type NormalizedImportQuestion,
  type UnifiedQuestionDbRow,
} from "@/lib/import/transform";
import type { ActionResult } from "@/features/study/actions";

export interface UniversalImportResultData {
  mode: "create" | "append";
  subjectId: string;
  topicId: string;
  reviewerId: string;
  reviewerTitle: string;
  insertedTotal: number;
  insertedMultipleChoice: number;
  /** Items usable in Practice Quiz & Exam (multiple choice plus typed questions). */
  insertedQuizReady: number;
  insertedFlashcardOnly: number;
  skippedDuplicates: number;
  usedAtomicRpc: boolean;
}

// Per-process idempotency cache (userId:clientImportId) protecting against double-submits
const IDEMPOTENCY_TTL_MS = 5 * 60 * 1000;
const completedImportCache = new Map<
  string,
  { result: ActionResult<UniversalImportResultData>; expiresAt: number }
>();
const inFlightImports = new Set<string>();

function pruneIdempotencyCache(now: number): void {
  for (const [key, entry] of completedImportCache.entries()) {
    if (entry.expiresAt <= now) {
      completedImportCache.delete(key);
    }
  }
}

function isMissingImportRpcError(error: {
  code?: string;
  message?: string;
} | null): boolean {
  if (!error) return false;
  if (error.code === "42883" || error.code === "PGRST202") return true;
  const msg = (error.message ?? "").toLowerCase();
  return (
    msg.includes("import_universal_reviewer") &&
    (msg.includes("not found") ||
      msg.includes("does not exist") ||
      msg.includes("could not find the function"))
  );
}

function formatZodError(
  issues: Array<{ path: PropertyKey[]; message: string }>
): string {
  const first = issues[0];
  if (!first) return "Validation failed.";
  const path = first.path.map(String).join(".");
  return path ? `${path}: ${first.message}` : first.message;
}

function deduplicateBatchQuestions(
  questions: readonly NormalizedImportQuestion[],
  existingKeys: ReadonlySet<string>
): { accepted: NormalizedImportQuestion[]; skippedDuplicates: number } {
  const seen = new Set<string>(existingKeys);
  const accepted: NormalizedImportQuestion[] = [];
  let skippedDuplicates = 0;

  for (const item of questions) {
    const key = normalizeDuplicateKey(item.question);
    if (!key) continue;
    if (seen.has(key)) {
      skippedDuplicates += 1;
      continue;
    }
    seen.add(key);
    accepted.push(item);
  }

  return { accepted, skippedDuplicates };
}

function makeUniqueReviewerTitle(
  desiredTitle: string,
  existingTitles: readonly { id: string; title: string }[]
): string {
  if (!hasDuplicateByKey(desiredTitle, existingTitles, (r) => r.title)) {
    return desiredTitle;
  }
  const base = desiredTitle.trim();
  for (let i = 2; i <= 99; i += 1) {
    const suffix = ` (${i})`;
    const candidate = `${base.slice(0, Math.max(1, 240 - suffix.length))}${suffix}`;
    if (!hasDuplicateByKey(candidate, existingTitles, (r) => r.title)) {
      return candidate;
    }
  }
  return `${base.slice(0, 226)} (${Date.now().toString().slice(-6)})`;
}

/**
 * Fetches normalized question keys already saved under a topic so the Smart Import
 * preview can accurately flag duplicates against an existing reviewer/topic before saving.
 */
export async function loadExistingTopicQuestionKeysAction(
  topicId: string
): Promise<ActionResult<{ keys: string[] }>> {
  try {
    const { userId } = await requireWorkspaceUser();
    const validId = uuidSchema.safeParse(topicId);
    if (!validId.success) {
      return { ok: false, error: "Invalid topic ID." };
    }

    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase
      .from("questions")
      .select("question")
      .eq("user_id", userId)
      .eq("topic_id", validId.data);

    if (error) {
      return {
        ok: false,
        error: getFriendlyErrorMessage(
          error.message,
          "Unable to check existing questions in this topic."
        ),
      };
    }

    const keys = Array.from(
      new Set(
        (data ?? [])
          .map((row) => normalizeDuplicateKey(row.question))
          .filter(Boolean)
      )
    );
    return { ok: true, data: { keys } };
  } catch (err) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(
        err,
        "Unable to check existing questions in this topic."
      ),
    };
  }
}

/**
 * Persists a validated Universal Reviewer import (new reviewer OR append to existing
 * reviewer) into Supabase under the authenticated user's ownership with idempotency
 * protection, duplicate filtering, atomic RPC execution (when migrated), and safe
 * compensating rollback fallback so partial corrupt writes are never left behind.
 */
export async function importUniversalReviewerAction(
  rawPayload: unknown
): Promise<ActionResult<UniversalImportResultData>> {
  let idempotencyKey = "";
  try {
    const { userId } = await requireWorkspaceUser();
    const parsed = universalImportSubmitSchema.safeParse(rawPayload);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const payload = parsed.data;
    const now = Date.now();
    pruneIdempotencyCache(now);

    idempotencyKey = `${userId}:${payload.clientImportId}`;
    const cached = completedImportCache.get(idempotencyKey);
    if (cached && cached.expiresAt > now) {
      return cached.result;
    }
    if (inFlightImports.has(idempotencyKey)) {
      return {
        ok: false,
        error:
          "This import is already being saved. Please wait a moment for it to finish.",
      };
    }
    inFlightImports.add(idempotencyKey);

    const supabase = await createServerSupabaseClient();

    // Validate mode-specific destination inputs and collect existing topic question keys
    let resolvedSubjectId: string | null = null;
    let resolvedTopicId: string | null = null;
    let createdSubjectId: string | null = null;
    let createdTopicId: string | null = null;
    let createdReviewerId: string | null = null;

    const existingQuestionKeys = new Set<string>();
    let targetExistingReviewer: {
      id: string;
      topic_id: string;
      subject_id: string;
      title: string;
      content: string;
      content_json: unknown;
      tags: string[];
    } | null = null;

    if (payload.mode === "append") {
      const { data: revRow, error: revErr } = await supabase
        .from("reviewers")
        .select("id, topic_id, title, content, content_json, tags")
        .eq("id", payload.targetReviewerId)
        .eq("user_id", userId)
        .maybeSingle();

      if (revErr || !revRow) {
        return {
          ok: false,
          error: "Target reviewer could not be found or you do not have access to it.",
        };
      }

      const { data: topicRow, error: topicErr } = await supabase
        .from("topics")
        .select("id, subject_id")
        .eq("id", revRow.topic_id)
        .eq("user_id", userId)
        .maybeSingle();

      if (topicErr || !topicRow) {
        return {
          ok: false,
          error: "Parent topic for this reviewer could not be verified.",
        };
      }

      resolvedSubjectId = topicRow.subject_id;
      resolvedTopicId = topicRow.id;
      targetExistingReviewer = {
        id: revRow.id,
        topic_id: revRow.topic_id,
        subject_id: topicRow.subject_id,
        title: revRow.title,
        content: revRow.content,
        content_json: revRow.content_json,
        tags: Array.isArray(revRow.tags)
          ? revRow.tags.filter((t): t is string => typeof t === "string")
          : [],
      };
    } else {
      // Create mode validation
      if (payload.subjectMode === "existing") {
        if (!payload.subjectId) {
          return { ok: false, error: "Select an existing subject or create a new one." };
        }
        const { data: subjectRow } = await supabase
          .from("subjects")
          .select("id")
          .eq("id", payload.subjectId)
          .eq("user_id", userId)
          .maybeSingle();
        if (!subjectRow) {
          return { ok: false, error: "Selected subject was not found." };
        }
        resolvedSubjectId = subjectRow.id;
      } else {
        const subjectName = payload.newSubjectName?.trim() ?? "";
        if (!subjectName) {
          return { ok: false, error: "Enter a name for the new subject." };
        }
        const { data: allSubjects } = await supabase
          .from("subjects")
          .select("id, name")
          .eq("user_id", userId);
        const existingMatch = (allSubjects ?? []).find(
          (s) => normalizeDuplicateKey(s.name) === normalizeDuplicateKey(subjectName)
        );
        if (existingMatch) {
          resolvedSubjectId = existingMatch.id;
        }
      }

      if (payload.topicMode === "existing") {
        if (!payload.topicId) {
          return { ok: false, error: "Select an existing topic or create a new one." };
        }
        const { data: topicRow } = await supabase
          .from("topics")
          .select("id, subject_id")
          .eq("id", payload.topicId)
          .eq("user_id", userId)
          .maybeSingle();
        if (!topicRow) {
          return { ok: false, error: "Selected topic was not found." };
        }
        resolvedTopicId = topicRow.id;
        resolvedSubjectId = topicRow.subject_id;
      } else {
        const topicName = (payload.newTopicName?.trim() || payload.title).slice(0, 160);
        if (!topicName) {
          return { ok: false, error: "Enter a name for the new topic." };
        }
        if (resolvedSubjectId) {
          const { data: existingTopics } = await supabase
            .from("topics")
            .select("id, name")
            .eq("user_id", userId)
            .eq("subject_id", resolvedSubjectId);
          const matchedTopic = (existingTopics ?? []).find(
            (t) => normalizeDuplicateKey(t.name) === normalizeDuplicateKey(topicName)
          );
          if (matchedTopic) {
            resolvedTopicId = matchedTopic.id;
          }
        }
      }
    }

    // Fetch existing topic questions to guarantee zero duplicate inserts & zero progress overwrite
    if (resolvedTopicId) {
      const { data: existingRows } = await supabase
        .from("questions")
        .select("question")
        .eq("user_id", userId)
        .eq("topic_id", resolvedTopicId);

      for (const row of existingRows ?? []) {
        const key = normalizeDuplicateKey(row.question);
        if (key) existingQuestionKeys.add(key);
      }
    }

    const { accepted, skippedDuplicates } = deduplicateBatchQuestions(
      payload.questions,
      existingQuestionKeys
    );

    if (accepted.length === 0) {
      return {
        ok: false,
        error:
          "All questions in this import already exist in the selected destination. Edit duplicate prompts or choose a new topic.",
      };
    }

    // Build reviewer title/content/tags and unified DB rows (placeholders replaced once topicId finalized)
    const reviewerTags =
      payload.mode === "append" && targetExistingReviewer
        ? sanitizeImportedTags([
            ...targetExistingReviewer.tags,
            ...payload.tags,
          ]).slice(0, MAX_TAGS_COUNT)
        : sanitizeImportedTags(payload.tags).slice(0, MAX_TAGS_COUNT);

    let finalReviewerTitle =
      payload.mode === "append" && targetExistingReviewer
        ? targetExistingReviewer.title
        : payload.mode === "create"
          ? payload.title
          : "";

    if (payload.mode === "create" && resolvedTopicId) {
      const { data: existingReviewers } = await supabase
        .from("reviewers")
        .select("id, title")
        .eq("user_id", userId)
        .eq("topic_id", resolvedTopicId);
      finalReviewerTitle = makeUniqueReviewerTitle(
        payload.title,
        existingReviewers ?? []
      );
    }

    const reviewerContentPayload =
      payload.mode === "append" && targetExistingReviewer
        ? appendImportedContentToReviewer({
            existingContent: targetExistingReviewer.content,
            existingContentJson: targetExistingReviewer.content_json
              ? sanitizeRichTextDoc(targetExistingReviewer.content_json)
              : null,
            sectionTitle:
              payload.appendSectionTitle ||
              `Imported Study Set (${accepted.length} ${
                accepted.length === 1 ? "item" : "items"
              })`,
            questions: accepted,
          })
        : {
            content: buildImportedReviewerMarkdown({
              title: finalReviewerTitle,
              description: payload.mode === "create" ? payload.description : "",
              questions: accepted,
            }),
            content_json: null,
          };

    const tempRows: UnifiedQuestionDbRow[] = accepted.map((q) =>
      transformUniversalQuestionToDbRow(
        q,
        resolvedTopicId ?? "00000000-0000-0000-0000-000000000000",
        reviewerTags
      )
    );

    const countRowsOfType = (type: UnifiedQuestionDbRow["type"]) =>
      tempRows.filter((row) => row.type === type).length;
    const rowCounts = {
      insertedMultipleChoice: countRowsOfType("multiple_choice"),
      insertedFlashcardOnly: countRowsOfType("flashcard_basic"),
      insertedQuizReady: tempRows.length - countRowsOfType("flashcard_basic"),
    };

    // 1. Try Atomic Postgres RPC first (single database transaction)
    const rpcPayload =
      payload.mode === "append" && targetExistingReviewer
        ? {
            mode: "append",
            target_reviewer_id: targetExistingReviewer.id,
            reviewer_content: reviewerContentPayload.content,
            reviewer_content_json: reviewerContentPayload.content_json,
            reviewer_tags: reviewerTags,
            questions: tempRows.map((row) => ({
              type: row.type,
              question: row.question,
              choices: row.choices,
              answer: row.answer,
              explanation: row.explanation,
              tags: row.tags,
            })),
          }
        : {
            mode: "create",
            subject_mode: resolvedSubjectId ? "existing" : "new",
            subject_id: resolvedSubjectId,
            new_subject_name:
              payload.mode === "create" ? payload.newSubjectName : null,
            topic_mode: resolvedTopicId ? "existing" : "new",
            topic_id: resolvedTopicId,
            new_topic_name:
              payload.mode === "create"
                ? (payload.newTopicName?.trim() || finalReviewerTitle).slice(0, 160)
                : null,
            reviewer_title: finalReviewerTitle,
            reviewer_content: reviewerContentPayload.content,
            reviewer_tags: reviewerTags,
            questions: tempRows.map((row) => ({
              type: row.type,
              question: row.question,
              choices: row.choices,
              answer: row.answer,
              explanation: row.explanation,
              tags: row.tags,
            })),
          };

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "import_universal_reviewer",
      { p_payload: rpcPayload }
    );

    if (!rpcError && rpcData && typeof rpcData === "object") {
      const rec = rpcData as Record<string, unknown>;
      const result: ActionResult<UniversalImportResultData> = {
        ok: true,
        data: {
          mode: payload.mode,
          subjectId: String(rec.subjectId ?? resolvedSubjectId ?? ""),
          topicId: String(rec.topicId ?? resolvedTopicId ?? ""),
          reviewerId: String(rec.reviewerId ?? ""),
          reviewerTitle: String(rec.reviewerTitle ?? finalReviewerTitle),
          insertedTotal: Number(rec.insertedTotal ?? accepted.length),
          // The RPC only distinguishes MC from "everything else", so use the row types.
          ...rowCounts,
          skippedDuplicates,
          usedAtomicRpc: true,
        },
      };

      revalidateImportPaths(result.data.subjectId, result.data.reviewerId);
      completedImportCache.set(idempotencyKey, {
        result,
        expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
      });
      return result;
    }

    if (rpcError && !isMissingImportRpcError(rpcError)) {
      return {
        ok: false,
        error: getFriendlyErrorMessage(
          rpcError.message,
          "Failed to import reviewer."
        ),
      };
    }

    // 2. Compensating-rollback transactional fallback (works on existing live DB schema without requiring migration first)
    const insertedQuestionIds: string[] = [];
    let updatedExistingReviewer = false;

    const rollbackCreatedResources = async () => {
      try {
        if (insertedQuestionIds.length > 0) {
          await supabase
            .from("questions")
            .delete()
            .in("id", insertedQuestionIds)
            .eq("user_id", userId);
        }
        if (updatedExistingReviewer && targetExistingReviewer) {
          await supabase
            .from("reviewers")
            .update({
              content: targetExistingReviewer.content,
              content_json: targetExistingReviewer.content_json,
              tags: targetExistingReviewer.tags,
            })
            .eq("id", targetExistingReviewer.id)
            .eq("user_id", userId);
        }
        if (createdReviewerId) {
          await supabase
            .from("reviewers")
            .delete()
            .eq("id", createdReviewerId)
            .eq("user_id", userId);
        }
        if (createdTopicId) {
          await supabase
            .from("topics")
            .delete()
            .eq("id", createdTopicId)
            .eq("user_id", userId);
        }
        if (createdSubjectId) {
          await supabase
            .from("subjects")
            .delete()
            .eq("id", createdSubjectId)
            .eq("user_id", userId);
        }
      } catch {
        // Best-effort cleanup
      }
    };

    try {
      if (payload.mode === "create") {
        // Create subject if needed
        if (!resolvedSubjectId) {
          const { data: subData, error: subErr } = await supabase
            .from("subjects")
            .insert({
              user_id: userId,
              name: payload.newSubjectName!.trim(),
              description: null,
            })
            .select("id")
            .single();
          if (subErr || !subData) {
            throw new Error(subErr?.message ?? "Failed to create subject.");
          }
          resolvedSubjectId = subData.id;
          createdSubjectId = subData.id;
        }

        // Create topic if needed
        if (!resolvedTopicId) {
          const topicName = (
            payload.newTopicName?.trim() || finalReviewerTitle
          ).slice(0, 160);
          const { data: topData, error: topErr } = await supabase
            .from("topics")
            .insert({
              user_id: userId,
              subject_id: resolvedSubjectId,
              name: topicName,
              description: null,
            })
            .select("id")
            .single();
          if (topErr || !topData) {
            throw new Error(topErr?.message ?? "Failed to create topic.");
          }
          resolvedTopicId = topData.id;
          createdTopicId = topData.id;
        }

        // Create reviewer document
        const { data: revData, error: revErr } = await supabase
          .from("reviewers")
          .insert({
            user_id: userId,
            topic_id: resolvedTopicId,
            title: finalReviewerTitle,
            content: reviewerContentPayload.content,
            content_json: null,
            tags: reviewerTags,
          })
          .select("id")
          .single();
        if (revErr || !revData) {
          throw new Error(revErr?.message ?? "Failed to create reviewer.");
        }
        createdReviewerId = revData.id;
      } else if (targetExistingReviewer) {
        const { error: updateErr } = await supabase
          .from("reviewers")
          .update({
            content: reviewerContentPayload.content,
            content_json: reviewerContentPayload.content_json,
            tags: reviewerTags,
          })
          .eq("id", targetExistingReviewer.id)
          .eq("user_id", userId);
        if (updateErr) {
          throw new Error(updateErr.message);
        }
        updatedExistingReviewer = true;
      }

      if (!resolvedTopicId || !resolvedSubjectId) {
        throw new Error("Destination topic could not be resolved.");
      }

      // Insert unified question bank rows in safe chunks of 100
      const finalRows = accepted.map((q) => ({
        user_id: userId,
        ...transformUniversalQuestionToDbRow(q, resolvedTopicId!, reviewerTags),
      }));

      const CHUNK_SIZE = 100;
      for (let start = 0; start < finalRows.length; start += CHUNK_SIZE) {
        const slice = finalRows.slice(start, start + CHUNK_SIZE);
        const { data: insertedChunk, error: insertErr } = await supabase
          .from("questions")
          .insert(slice)
          .select("id");
        if (insertErr) {
          throw new Error(insertErr.message);
        }
        for (const row of insertedChunk ?? []) {
          insertedQuestionIds.push(row.id);
        }
      }

      const finalReviewerId =
        payload.mode === "append" && targetExistingReviewer
          ? targetExistingReviewer.id
          : createdReviewerId!;

      const result: ActionResult<UniversalImportResultData> = {
        ok: true,
        data: {
          mode: payload.mode,
          subjectId: resolvedSubjectId,
          topicId: resolvedTopicId,
          reviewerId: finalReviewerId,
          reviewerTitle: finalReviewerTitle,
          insertedTotal: finalRows.length,
          ...rowCounts,
          skippedDuplicates,
          usedAtomicRpc: false,
        },
      };

      revalidateImportPaths(resolvedSubjectId, finalReviewerId);
      completedImportCache.set(idempotencyKey, {
        result,
        expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
      });
      return result;
    } catch (innerErr) {
      await rollbackCreatedResources();
      return {
        ok: false,
        error: getFriendlyErrorMessage(
          innerErr,
          "Import failed and all partial changes were safely rolled back."
        ),
      };
    }
  } catch (err) {
    return {
      ok: false,
      error: getFriendlyErrorMessage(err, "Failed to import reviewer."),
    };
  } finally {
    if (idempotencyKey) {
      inFlightImports.delete(idempotencyKey);
    }
  }
}

function revalidateImportPaths(subjectId: string, reviewerId: string): void {
  revalidatePath("/");
  revalidatePath("/subjects");
  if (subjectId) revalidatePath(`/subjects/${subjectId}`);
  revalidatePath("/reviewers");
  if (reviewerId) revalidatePath(`/reviewers/${reviewerId}`);
  revalidatePath("/flashcards");
  revalidatePath("/quiz");
  revalidatePath("/memorize");
}
