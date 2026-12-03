"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/supabase/auth";
import {
  bulkQuestionArraySchema,
  questionInputSchema,
  reviewerInputSchema,
  subjectInputSchema,
  topicInputSchema,
  uuidSchema,
} from "@/lib/validation/schemas";

export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string };

function formatZodError(issues: Array<{ path: PropertyKey[]; message: string }>): string {
  const first = issues[0];
  if (!first) return "Validation failed.";
  const path = first.path.map(String).join(".");
  return path ? `${path}: ${first.message}` : first.message;
}

export async function signOutAdminAction() {
  const supabase = await createServerSupabaseClient();
  await supabase.auth.signOut();
  redirect("/admin/login");
}

// ============================================================================
// SUBJECTS
// ============================================================================

export async function createSubjectAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireAdmin();
    const parsed = subjectInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase
      .from("subjects")
      .insert(parsed.data)
      .select("id")
      .single();

    if (error) return { ok: false, error: error.message };
    revalidatePath("/admin");
    revalidatePath("/admin/subjects");
    return { ok: true, data: { id: data.id } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to create subject.",
    };
  }
}

export async function updateSubjectAction(
  id: string,
  input: unknown
): Promise<ActionResult> {
  try {
    await requireAdmin();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid subject ID." };

    const parsed = subjectInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const supabase = await createServerSupabaseClient();
    const { error } = await supabase
      .from("subjects")
      .update(parsed.data)
      .eq("id", validId.data);

    if (error) return { ok: false, error: error.message };
    revalidatePath("/admin");
    revalidatePath("/admin/subjects");
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to update subject.",
    };
  }
}

export async function deleteSubjectAction(id: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid subject ID." };

    const supabase = await createServerSupabaseClient();
    const { error } = await supabase
      .from("subjects")
      .delete()
      .eq("id", validId.data);

    if (error) return { ok: false, error: error.message };
    revalidatePath("/admin");
    revalidatePath("/admin/subjects");
    revalidatePath("/admin/reviewers");
    revalidatePath("/admin/questions");
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to delete subject.",
    };
  }
}

// ============================================================================
// TOPICS
// ============================================================================

export async function createTopicAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireAdmin();
    const parsed = topicInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase
      .from("topics")
      .insert(parsed.data)
      .select("id")
      .single();

    if (error) return { ok: false, error: error.message };
    revalidatePath("/admin");
    revalidatePath("/admin/subjects");
    return { ok: true, data: { id: data.id } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to create topic.",
    };
  }
}

export async function updateTopicAction(
  id: string,
  input: unknown
): Promise<ActionResult> {
  try {
    await requireAdmin();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid topic ID." };

    const parsed = topicInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const supabase = await createServerSupabaseClient();
    const { error } = await supabase
      .from("topics")
      .update(parsed.data)
      .eq("id", validId.data);

    if (error) return { ok: false, error: error.message };
    revalidatePath("/admin");
    revalidatePath("/admin/subjects");
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to update topic.",
    };
  }
}

export async function deleteTopicAction(id: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid topic ID." };

    const supabase = await createServerSupabaseClient();
    const { error } = await supabase
      .from("topics")
      .delete()
      .eq("id", validId.data);

    if (error) return { ok: false, error: error.message };
    revalidatePath("/admin");
    revalidatePath("/admin/subjects");
    revalidatePath("/admin/reviewers");
    revalidatePath("/admin/questions");
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to delete topic.",
    };
  }
}

// ============================================================================
// REVIEWERS
// ============================================================================

export async function createReviewerAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireAdmin();
    const parsed = reviewerInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase
      .from("reviewers")
      .insert(parsed.data)
      .select("id")
      .single();

    if (error) return { ok: false, error: error.message };
    revalidatePath("/admin");
    revalidatePath("/admin/reviewers");
    return { ok: true, data: { id: data.id } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to create reviewer.",
    };
  }
}

export async function updateReviewerAction(
  id: string,
  input: unknown
): Promise<ActionResult> {
  try {
    await requireAdmin();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid reviewer ID." };

    const parsed = reviewerInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const supabase = await createServerSupabaseClient();
    const { error } = await supabase
      .from("reviewers")
      .update(parsed.data)
      .eq("id", validId.data);

    if (error) return { ok: false, error: error.message };
    revalidatePath("/admin");
    revalidatePath("/admin/reviewers");
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to update reviewer.",
    };
  }
}

export async function toggleReviewerPublishAction(
  id: string,
  isPublished: boolean
): Promise<ActionResult> {
  try {
    await requireAdmin();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid reviewer ID." };

    const supabase = await createServerSupabaseClient();
    const { error } = await supabase
      .from("reviewers")
      .update({ is_published: Boolean(isPublished) })
      .eq("id", validId.data);

    if (error) return { ok: false, error: error.message };
    revalidatePath("/admin");
    revalidatePath("/admin/reviewers");
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to update publish status.",
    };
  }
}

export async function deleteReviewerAction(id: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid reviewer ID." };

    const supabase = await createServerSupabaseClient();
    const { error } = await supabase
      .from("reviewers")
      .delete()
      .eq("id", validId.data);

    if (error) return { ok: false, error: error.message };
    revalidatePath("/admin");
    revalidatePath("/admin/reviewers");
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to delete reviewer.",
    };
  }
}

// ============================================================================
// QUESTIONS (CRUD + BATCH IMPORT)
// ============================================================================

export async function createQuestionAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireAdmin();
    const parsed = questionInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const row = {
      topic_id: parsed.data.topic_id,
      type: parsed.data.type,
      question: parsed.data.question,
      choices: parsed.data.choices,
      answer: parsed.data.answer,
      explanation: parsed.data.explanation,
      is_published: parsed.data.is_published,
    };

    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase
      .from("questions")
      .insert(row)
      .select("id")
      .single();

    if (error) return { ok: false, error: error.message };
    revalidatePath("/admin");
    revalidatePath("/admin/questions");
    return { ok: true, data: { id: data.id } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to create question.",
    };
  }
}

export async function updateQuestionAction(
  id: string,
  input: unknown
): Promise<ActionResult> {
  try {
    await requireAdmin();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid question ID." };

    const parsed = questionInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const row = {
      topic_id: parsed.data.topic_id,
      type: parsed.data.type,
      question: parsed.data.question,
      choices: parsed.data.choices,
      answer: parsed.data.answer,
      explanation: parsed.data.explanation,
      is_published: parsed.data.is_published,
    };

    const supabase = await createServerSupabaseClient();
    const { error } = await supabase
      .from("questions")
      .update(row)
      .eq("id", validId.data);

    if (error) return { ok: false, error: error.message };
    revalidatePath("/admin");
    revalidatePath("/admin/questions");
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to update question.",
    };
  }
}

export async function toggleQuestionPublishAction(
  id: string,
  isPublished: boolean
): Promise<ActionResult> {
  try {
    await requireAdmin();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid question ID." };

    const supabase = await createServerSupabaseClient();
    const { error } = await supabase
      .from("questions")
      .update({ is_published: Boolean(isPublished) })
      .eq("id", validId.data);

    if (error) return { ok: false, error: error.message };
    revalidatePath("/admin");
    revalidatePath("/admin/questions");
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to update publish status.",
    };
  }
}

export async function deleteQuestionAction(id: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) return { ok: false, error: "Invalid question ID." };

    const supabase = await createServerSupabaseClient();
    const { error } = await supabase
      .from("questions")
      .delete()
      .eq("id", validId.data);

    if (error) return { ok: false, error: error.message };
    revalidatePath("/admin");
    revalidatePath("/admin/questions");
    return { ok: true, data: undefined };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to delete question.",
    };
  }
}

export async function bulkImportQuestionsAction(
  items: unknown
): Promise<ActionResult<{ insertedCount: number }>> {
  try {
    await requireAdmin();
    const parsed = bulkQuestionArraySchema.safeParse(items);
    if (!parsed.success) {
      return { ok: false, error: formatZodError(parsed.error.issues) };
    }

    const rows = parsed.data.map((item) => ({
      topic_id: item.topic_id,
      type: item.type,
      question: item.question,
      choices: item.choices,
      answer: item.answer,
      explanation: item.explanation,
      is_published: item.is_published,
    }));

    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase
      .from("questions")
      .insert(rows)
      .select("id");

    if (error) return { ok: false, error: error.message };
    revalidatePath("/admin");
    revalidatePath("/admin/questions");
    return { ok: true, data: { insertedCount: data?.length ?? parsed.data.length } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Bulk import failed.",
    };
  }
}
