import { normalizeDuplicateKey } from "@/lib/validation/duplicates";
import {
  MAX_ANSWER_TEXT_LEN,
  MAX_DISTRACTOR_TEXT_LEN,
  MAX_ENUMERATION_ITEMS,
  MAX_EXPLANATION_TEXT_LEN,
  MAX_IMPORT_QUESTIONS,
  MAX_QUESTION_TEXT_LEN,
  MAX_REVIEWER_DESC_LEN,
  MAX_REVIEWER_TITLE_LEN,
  MAX_SOURCE_REF_LEN,
  MAX_SUBJECT_NAME_LEN,
  REQUIRED_MC_DISTRACTORS,
  type ImportValidationReport,
  type ImportValidationSummary,
  type QuestionIssue,
  type UniversalQuestionDraft,
  type UniversalReviewerDraft,
  type ValidatedQuestionItem,
  type ValidatedQuestionStatus,
} from "@/lib/import/schema";

export interface ValidateDraftOptions {
  /** Normalized duplicate keys (`normalizeDuplicateKey(question)`) already present in the target reviewer/topic. */
  existingQuestionKeys?: ReadonlySet<string>;
  /** When appending to an existing reviewer, reviewer title is optional (already owned by target). */
  requireTitle?: boolean;
}

export function validateUniversalDraft(
  draft: UniversalReviewerDraft,
  options?: ValidateDraftOptions
): ImportValidationReport {
  const existingKeys = options?.existingQuestionKeys ?? new Set<string>();
  const requireTitle = options?.requireTitle ?? true;

  const trimmedTitle = draft.title.trim();
  const titleError =
    requireTitle && trimmedTitle.length === 0
      ? "Enter a reviewer title before importing."
      : trimmedTitle.length > MAX_REVIEWER_TITLE_LEN
        ? `Reviewer title must be ${MAX_REVIEWER_TITLE_LEN} characters or fewer.`
        : null;

  const descriptionError =
    draft.description.trim().length > MAX_REVIEWER_DESC_LEN
      ? `Description must be ${MAX_REVIEWER_DESC_LEN} characters or fewer.`
      : null;

  const subjectError =
    draft.subject.trim().length > MAX_SUBJECT_NAME_LEN
      ? `Subject name must be ${MAX_SUBJECT_NAME_LEN} characters or fewer.`
      : null;

  const batchError =
    draft.questions.length === 0
      ? "No questions detected. Add or parse at least one question."
      : draft.questions.length > MAX_IMPORT_QUESTIONS
        ? `This import has ${draft.questions.length} questions, exceeding the ${MAX_IMPORT_QUESTIONS}-question batch limit. Remove extra items or split into smaller batches.`
        : null;

  const seenBatchKeys = new Map<string, number>();
  const items: ValidatedQuestionItem[] = [];

  for (let i = 0; i < draft.questions.length; i += 1) {
    const q = draft.questions[i]!;
    const displayNum = q.sourceIndex || i + 1;
    const errors: QuestionIssue[] = [];
    const warnings: QuestionIssue[] = [];

    const trimmedQuestion = q.question.trim();
    const trimmedAnswer = q.answer.trim();
    const answerKey = normalizeDuplicateKey(trimmedAnswer);
    const questionType = q.questionType ?? "";
    // Typed formats other than multiple choice never use distractors.
    const usesDistractors = questionType === "" || questionType === "multiple_choice";
    // Structured formats validate their own data instead of a free-text answer.
    const hasStructuredAnswer =
      questionType === "modified_true_or_false" ||
      questionType === "enumeration" ||
      questionType === "matching";

    if (!trimmedQuestion) {
      errors.push({
        severity: "error",
        code: "missing_question",
        field: "question",
        message: `Question #${displayNum} is empty.`,
        suggestion: "Enter the question prompt or remove this item.",
      });
    } else if (trimmedQuestion.length > MAX_QUESTION_TEXT_LEN) {
      errors.push({
        severity: "error",
        code: "question_too_long",
        field: "question",
        message: `Question #${displayNum} exceeds ${MAX_QUESTION_TEXT_LEN} characters (${trimmedQuestion.length}).`,
        suggestion: "Shorten the question text to fit within the limit.",
      });
    }

    if (hasStructuredAnswer) {
      // Checked below with the type-specific rules.
    } else if (!trimmedAnswer) {
      errors.push({
        severity: "error",
        code: "missing_answer",
        field: "answer",
        message: `Question #${displayNum} is missing a correct answer.`,
        suggestion:
          "Enter the verified correct answer before importing. Folionz never invents missing answers.",
      });
    } else if (trimmedAnswer.length > MAX_ANSWER_TEXT_LEN) {
      errors.push({
        severity: "error",
        code: "answer_too_long",
        field: "answer",
        message: `Question #${displayNum}'s answer exceeds ${MAX_ANSWER_TEXT_LEN} characters.`,
        suggestion: "Keep the primary answer concise and move extended context into Explanation.",
      });
    }

    // Evaluate distractors strictly without silently inventing choices
    const nonEmptyDistractors = (usesDistractors ? q.distractors : [])
      .map((d, idx) => ({ raw: d.trim(), idx }))
      .filter((entry) => entry.raw.length > 0);

    const seenDistractorKeys = new Set<string>();
    const validDistractors: string[] = [];

    for (const entry of nonEmptyDistractors) {
      if (entry.raw.length > MAX_DISTRACTOR_TEXT_LEN) {
        errors.push({
          severity: "error",
          code: "distractor_too_long",
          field: "distractors",
          distractorIndex: entry.idx,
          message: `Question #${displayNum} distractor ${entry.idx + 1} exceeds ${MAX_DISTRACTOR_TEXT_LEN} characters.`,
          suggestion: "Shorten this wrong choice to 500 characters or fewer.",
        });
        continue;
      }

      const dKey = normalizeDuplicateKey(entry.raw);
      if (answerKey && dKey === answerKey) {
        errors.push({
          severity: "error",
          code: "distractor_matches_answer",
          field: "distractors",
          distractorIndex: entry.idx,
          message: `Question #${displayNum} distractor "${entry.raw}" matches the correct answer.`,
          suggestion:
            "Replace this distractor with a plausible incorrect choice or remove it.",
        });
        continue;
      }

      if (seenDistractorKeys.has(dKey)) {
        errors.push({
          severity: "error",
          code: "duplicate_distractor",
          field: "distractors",
          distractorIndex: entry.idx,
          message: `Question #${displayNum} contains a duplicate distractor: "${entry.raw}".`,
          suggestion:
            "Edit or remove the duplicate choice so all distractors are distinct.",
        });
        continue;
      }

      seenDistractorKeys.add(dKey);
      validDistractors.push(entry.raw);
    }

    if (nonEmptyDistractors.length > REQUIRED_MC_DISTRACTORS) {
      errors.push({
        severity: "error",
        code: "too_many_distractors",
        field: "distractors",
        message: `Question #${displayNum} has ${nonEmptyDistractors.length} distractors (maximum ${REQUIRED_MC_DISTRACTORS}).`,
        suggestion:
          "Trim distractors down to exactly 3 distinct incorrect choices.",
      });
    }

    if (q.explanation.trim().length > MAX_EXPLANATION_TEXT_LEN) {
      errors.push({
        severity: "error",
        code: "explanation_too_long",
        field: "explanation",
        message: `Question #${displayNum}'s explanation exceeds ${MAX_EXPLANATION_TEXT_LEN} characters.`,
        suggestion: "Shorten the explanation before importing.",
      });
    }

    if (q.sourceReference.trim().length > MAX_SOURCE_REF_LEN) {
      errors.push({
        severity: "error",
        code: "source_too_long",
        field: "sourceReference",
        message: `Question #${displayNum}'s source reference exceeds ${MAX_SOURCE_REF_LEN} characters.`,
        suggestion: "Shorten the source reference (e.g., chapter or page number).",
      });
    }

    if (questionType === "modified_true_or_false") {
      const mtf = q.modifiedTrueOrFalse;
      if (!mtf) {
        errors.push({
          severity: "error",
          code: "invalid_true_or_false",
          field: "structure",
          message: `Question #${displayNum} is Modified True or False but has no True/False answer.`,
          suggestion: 'Set "isTrue" to true or false (and add the correction when false).',
        });
      } else if (!mtf.isTrue && mtf.corrections.length === 0) {
        errors.push({
          severity: "error",
          code: "invalid_true_or_false",
          field: "structure",
          message: `Question #${displayNum} is False but has no correction.`,
          suggestion:
            "Add the word or phrase that replaces the underlined term to make the statement true.",
        });
      } else if (!mtf.underlinedTerm) {
        warnings.push({
          severity: "warning",
          code: "invalid_true_or_false",
          field: "structure",
          message: "No underlined term — students judge the whole statement.",
          suggestion: 'Add "underlinedTerm" so students know which word to check.',
        });
      } else if (
        !trimmedQuestion.toLowerCase().includes(mtf.underlinedTerm.toLowerCase())
      ) {
        warnings.push({
          severity: "warning",
          code: "invalid_true_or_false",
          field: "structure",
          message: `The underlined term "${mtf.underlinedTerm}" does not appear in the statement.`,
          suggestion: "Use the exact word or phrase from the statement as the underlined term.",
        });
      }
    } else if (questionType === "enumeration") {
      const seq = q.sequence;
      if (!seq || seq.items.length < 2) {
        errors.push({
          severity: "error",
          code: "invalid_enumeration",
          field: "structure",
          message: `Question #${displayNum} is Enumeration but has fewer than 2 items.`,
          suggestion: 'Provide the expected answers in "items" (at least 2).',
        });
      } else if (seq.items.length > MAX_ENUMERATION_ITEMS) {
        errors.push({
          severity: "error",
          code: "invalid_enumeration",
          field: "structure",
          message: `Question #${displayNum} has more than ${MAX_ENUMERATION_ITEMS} enumeration items.`,
          suggestion: "Split it into smaller enumeration questions.",
        });
      }
    } else if (questionType === "matching") {
      if (!q.matchingPairs || q.matchingPairs.length < 2) {
        errors.push({
          severity: "error",
          code: "invalid_matching",
          field: "structure",
          message: `Question #${displayNum} is Matching Type but has fewer than 2 pairs.`,
          suggestion: 'Provide "pairs" with at least 2 { "prompt", "match" } items.',
        });
      }
    }

    // Study mode compatibility warnings for items without 3 valid distinct distractors
    const hasBlockingDistractorError = errors.some(
      (e) => e.field === "distractors"
    );
    if (!hasBlockingDistractorError && usesDistractors) {
      if (validDistractors.length === 0) {
        warnings.push({
          severity: "warning",
          code: "missing_distractors",
          field: "distractors",
          message:
            "Flashcards & Memorize only — no multiple-choice distractors provided.",
          suggestion:
            "Add 3 distinct distractors in the editor to also unlock Practice Quiz and Exam.",
        });
      } else if (validDistractors.length < REQUIRED_MC_DISTRACTORS) {
        const needed = REQUIRED_MC_DISTRACTORS - validDistractors.length;
        warnings.push({
          severity: "warning",
          code: "incomplete_distractors",
          field: "distractors",
          message: `Incomplete multiple choice (${validDistractors.length}/${REQUIRED_MC_DISTRACTORS} distractors). Available for Flashcards & Memorize only.`,
          suggestion: `Add ${needed} more distinct distractor${needed === 1 ? "" : "s"} to unlock Practice Quiz and Exam.`,
        });
      }
    }

    // Duplicate detection (in-batch & against target reviewer/topic)
    let isDuplicateInBatch = false;
    let duplicateOfIndex: number | null = null;
    let isDuplicateInTarget = false;

    const qKey = normalizeDuplicateKey(trimmedQuestion);
    if (qKey) {
      const priorIdx = seenBatchKeys.get(qKey);
      if (priorIdx !== undefined) {
        isDuplicateInBatch = true;
        duplicateOfIndex = priorIdx;
        warnings.push({
          severity: "warning",
          code: "duplicate_in_batch",
          field: "duplicate",
          message: `Duplicate of Question #${priorIdx} in this import.`,
          suggestion:
            "Skip this duplicate, remove it, or edit the question text to make it unique.",
        });
      } else {
        seenBatchKeys.set(qKey, displayNum);
      }

      if (existingKeys.has(qKey)) {
        isDuplicateInTarget = true;
        warnings.push({
          severity: "warning",
          code: "duplicate_in_target",
          field: "duplicate",
          message: "Already exists in the selected destination topic/reviewer.",
          suggestion:
            "Skip this duplicate to preserve existing study progress, or edit the prompt.",
        });
      }
    }

    const isDuplicate = isDuplicateInBatch || isDuplicateInTarget;
    const isInvalid = errors.length > 0;
    const isMultipleChoiceCompatible =
      !isInvalid &&
      validDistractors.length === REQUIRED_MC_DISTRACTORS &&
      !hasBlockingDistractorError;
    const isFlashcardCompatible = !isInvalid;
    const isMemorizeCompatible = !isInvalid;
    const isTypedQuiz = !isInvalid && !usesDistractors;
    const isQuizCompatible = isMultipleChoiceCompatible || isTypedQuiz;
    const resolvedType: ValidatedQuestionItem["resolvedType"] = isMultipleChoiceCompatible
      ? "multiple_choice"
      : isTypedQuiz && questionType
        ? questionType
        : "flashcard_basic";

    let status: ValidatedQuestionStatus;
    if (isInvalid) {
      status = "invalid";
    } else if (isDuplicate) {
      status = "duplicate";
    } else if (isMultipleChoiceCompatible) {
      status = "valid_mc";
    } else if (isTypedQuiz) {
      status = "valid_quiz";
    } else {
      status = "valid_flashcard_only";
    }

    items.push({
      draft: q,
      status,
      isFlashcardCompatible,
      isMemorizeCompatible,
      isMultipleChoiceCompatible,
      isQuizCompatible,
      resolvedType,
      isDuplicateInBatch,
      duplicateOfIndex,
      isDuplicateInTarget,
      validDistractors,
      errors,
      warnings,
    });
  }

  let validCount = 0;
  let readyToImportCount = 0;
  let duplicateCount = 0;
  let skippedDuplicateCount = 0;
  let unresolvedDuplicateCount = 0;
  let invalidCount = 0;
  let flashcardCompatibleCount = 0;
  let multipleChoiceCompatibleCount = 0;
  let quizCompatibleCount = 0;
  let flashcardOnlyCount = 0;

  for (const item of items) {
    const isDup = item.isDuplicateInBatch || item.isDuplicateInTarget;
    if (isDup) duplicateCount += 1;

    if (item.status === "invalid") {
      if (isDup && item.draft.skipDuplicate) {
        skippedDuplicateCount += 1;
      } else {
        invalidCount += 1;
      }
      continue;
    }

    validCount += 1;

    if (isDup) {
      if (item.draft.skipDuplicate) {
        skippedDuplicateCount += 1;
        continue;
      }
      unresolvedDuplicateCount += 1;
      continue;
    }

    readyToImportCount += 1;
    if (item.isFlashcardCompatible) flashcardCompatibleCount += 1;
    if (item.isMultipleChoiceCompatible) multipleChoiceCompatibleCount += 1;
    if (item.isQuizCompatible) {
      quizCompatibleCount += 1;
    } else {
      flashcardOnlyCount += 1;
    }
  }

  const summary: ImportValidationSummary = {
    totalDetected: items.length,
    validCount,
    readyToImportCount,
    duplicateCount,
    skippedDuplicateCount,
    unresolvedDuplicateCount,
    invalidCount,
    flashcardCompatibleCount,
    multipleChoiceCompatibleCount,
    quizCompatibleCount,
    flashcardOnlyCount,
  };

  const canImport =
    !titleError &&
    !descriptionError &&
    !subjectError &&
    !batchError &&
    invalidCount === 0 &&
    unresolvedDuplicateCount === 0 &&
    readyToImportCount > 0 &&
    readyToImportCount <= MAX_IMPORT_QUESTIONS;

  return {
    items,
    summary,
    titleError,
    descriptionError,
    subjectError,
    batchError,
    canImport,
  };
}

/**
 * Cleans duplicate distractors and distractors that accidentally match the correct
 * answer without ever inventing new choices.
 */
export function cleanQuestionDistractors(
  question: UniversalQuestionDraft
): UniversalQuestionDraft {
  const answerKey = normalizeDuplicateKey(question.answer);
  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const raw of question.distractors) {
    const text = raw.trim();
    if (!text) continue;
    const key = normalizeDuplicateKey(text);
    if (answerKey && key === answerKey) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(text);
    if (cleaned.length >= REQUIRED_MC_DISTRACTORS) break;
  }

  return {
    ...question,
    distractors: cleaned,
  };
}
