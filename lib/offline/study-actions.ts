import * as server from "@/features/study/actions";
import type { ActionResult } from "@/features/study/actions";
import { OFFLINE_EDIT_MESSAGE } from "@/lib/ui/errors";

/**
 * Offline mode is read-only: reviewers, quizzes, flashcards and Memorize work
 * from the device, but anything that adds, edits or deletes needs the server.
 * These wrappers refuse such actions while offline with a clear message,
 * instead of letting the request fail midway.
 */

export function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function onlineOnly<A extends unknown[], R>(
  action: (...args: A) => Promise<ActionResult<R>>
): (...args: A) => Promise<ActionResult<R>> {
  return async (...args: A) => {
    if (isOffline()) return { ok: false, error: OFFLINE_EDIT_MESSAGE };
    try {
      return await action(...args);
    } catch (error) {
      // The connection dropped while saving.
      if (isOffline()) return { ok: false, error: OFFLINE_EDIT_MESSAGE };
      throw error;
    }
  };
}

export const createSubjectAction = onlineOnly(server.createSubjectAction);
export const updateSubjectAction = onlineOnly(server.updateSubjectAction);
export const deleteSubjectAction = onlineOnly(server.deleteSubjectAction);

export const createTopicAction = onlineOnly(server.createTopicAction);
export const updateTopicAction = onlineOnly(server.updateTopicAction);
export const deleteTopicAction = onlineOnly(server.deleteTopicAction);

export const createReviewerAction = onlineOnly(server.createReviewerAction);
export const updateReviewerAction = onlineOnly(server.updateReviewerAction);
export const deleteReviewerAction = onlineOnly(server.deleteReviewerAction);

export const createQuestionAction = onlineOnly(server.createQuestionAction);
export const updateQuestionAction = onlineOnly(server.updateQuestionAction);
export const deleteQuestionAction = onlineOnly(server.deleteQuestionAction);
export const duplicateQuestionAction = onlineOnly(server.duplicateQuestionAction);
export const bulkDeleteQuestionsAction = onlineOnly(server.bulkDeleteQuestionsAction);
export const bulkImportQuestionsAction = onlineOnly(server.bulkImportQuestionsAction);

export const createFlashcardAction = onlineOnly(server.createFlashcardAction);
export const updateFlashcardAction = onlineOnly(server.updateFlashcardAction);
