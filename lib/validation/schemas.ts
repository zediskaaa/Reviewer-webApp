import { z } from "zod";
import { QUESTION_TYPES } from "@/types/database";
import type {
  QuestionRecord,
  RawQuestionRow,
  RichTextDoc,
  StudyItemRecord,
} from "@/types/database";
import { IMAGE_CONTEXT_LIMITS } from "@/lib/images/config";
import {
  countImagesInDoc,
  extractPlainTextFromDoc,
  richTextDocSchema,
  sanitizeRichTextDoc,
} from "@/lib/rich-text/schema";
import { normalizeSubjectHexColor } from "@/lib/subjects/colors";

const trimmedString = (min: number, max: number, label: string) =>
  z
    .string()
    .transform((v) => v.trim())
    .pipe(
      z
        .string()
        .min(min, `${label} is required`)
        .max(max, `${label} must be ${max} characters or fewer`)
    );

export const uuidSchema = z.string().uuid("Invalid identifier");

export const tagsSchema = z
  .array(
    z
      .string()
      .transform((v) => v.trim().replace(/^#+/, "").replace(/\s+/g, " "))
      .pipe(z.string().min(1).max(32))
  )
  .max(10, "Maximum 10 tags allowed")
  .optional()
  .default([])
  .transform((arr) => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const tag of arr) {
      const key = tag.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(tag);
      }
    }
    return out;
  });

function optionalRichTextDocSchema(maxImages: number, label: string) {
  return z
    .unknown()
    .optional()
    .nullable()
    .transform((val, ctx): RichTextDoc | null => {
      if (val === undefined || val === null) return null;
      const sanitized = sanitizeRichTextDoc(val);
      if (!sanitized) {
        ctx.addIssue({
          code: "custom",
          message: `${label} contains invalid rich-text structure`,
        });
        return z.NEVER;
      }
      if (countImagesInDoc(sanitized) > maxImages) {
        ctx.addIssue({
          code: "custom",
          message: `${label} can include at most ${maxImages} image${maxImages === 1 ? "" : "s"}`,
        });
        return z.NEVER;
      }
      return sanitized;
    });
}

// ============================================================================
// AUTHENTICATION SCHEMAS
// ============================================================================

export const strongPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be 128 characters or fewer")
  .regex(/[a-z]/, "Include at least one lowercase letter")
  .regex(/[A-Z]/, "Include at least one uppercase letter")
  .regex(/[0-9]/, "Include at least one number");

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export const registerSchema = z
  .object({
    email: z.string().trim().email("Enter a valid email address"),
    password: strongPasswordSchema,
    confirmPassword: z.string().min(1, "Please confirm your password"),
    acceptedLegal: z.boolean().refine((val) => val === true, {
      message:
        "You must agree to the Terms and Conditions and acknowledge the Privacy Policy.",
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
});

export const resetPasswordSchema = z
  .object({
    password: strongPasswordSchema,
    confirmPassword: z.string().min(1, "Please confirm your new password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

export const deleteAccountSchema = z.object({
  password: z.string().min(1, "Enter your current password to confirm."),
  confirmation: z
    .string()
    .trim()
    .refine((val) => val === "DELETE", {
      message: 'Type "DELETE" in all caps to confirm permanent deletion.',
    }),
});

// ============================================================================
// USER STUDY CONTENT SCHEMAS
// ============================================================================

const coverPositionSchema = z
  .number()
  .finite("Cover position must be a valid number")
  .transform((v) => Math.round(Math.min(100, Math.max(0, v))))
  .pipe(z.number().int().min(0).max(100));

export const subjectInputSchema = z.object({
  name: trimmedString(1, 160, "Subject name"),
  description: z
    .string()
    .max(1000, "Description must be 1000 characters or fewer")
    .optional()
    .nullable()
    .transform((v) => {
      const cleaned = v?.trim() ?? "";
      return cleaned.length > 0 ? cleaned : null;
    }),
  cover_image_id: z
    .union([uuidSchema, z.literal(""), z.null()])
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  cover_position_x: coverPositionSchema.optional().default(50),
  cover_position_y: coverPositionSchema.optional().default(50),
  color: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v, ctx): string | null => {
      if (v === undefined || v === null || v === "") return null;
      const normalized = normalizeSubjectHexColor(v);
      if (!normalized) {
        ctx.addIssue({
          code: "custom",
          message: "Color must be a valid hex code (e.g., #5B3FD6)",
        });
        return z.NEVER;
      }
      return normalized;
    }),
});

export const topicInputSchema = z.object({
  subject_id: uuidSchema,
  name: trimmedString(1, 160, "Topic name"),
  description: z
    .string()
    .max(1000, "Description must be 1000 characters or fewer")
    .optional()
    .nullable()
    .transform((v) => {
      const cleaned = v?.trim() ?? "";
      return cleaned.length > 0 ? cleaned : null;
    }),
});

export const reviewerInputSchema = z
  .object({
    topic_id: uuidSchema,
    title: trimmedString(1, 240, "Reviewer title"),
    content: z.string().optional().default(""),
    content_json: optionalRichTextDocSchema(
      IMAGE_CONTEXT_LIMITS.reviewer,
      "Reviewer notes"
    ),
    tags: tagsSchema,
  })
  .transform((data, ctx) => {
    const derived = data.content_json
      ? extractPlainTextFromDoc(data.content_json)
      : "";
    const trimmedContent = data.content.trim() || derived;
    const hasImages = data.content_json
      ? countImagesInDoc(data.content_json) > 0
      : false;
    const finalContent = trimmedContent || (hasImages ? "[Visual study notes]" : "");

    if (!finalContent) {
      ctx.addIssue({
        code: "custom",
        path: ["content"],
        message: "Reviewer content is required",
      });
      return z.NEVER;
    }

    return {
      topic_id: data.topic_id,
      title: data.title,
      content: finalContent,
      content_json: data.content_json,
      tags: data.tags,
    };
  });

const choiceOptionSchema = z.object({
  id: trimmedString(1, 40, "Choice ID"),
  text: trimmedString(1, 500, "Choice text"),
});

export const multipleChoicePayloadSchema = z
  .object({
    type: z.literal("multiple_choice"),
    choices: z
      .array(choiceOptionSchema)
      .min(2, "Provide at least 2 choices")
      .max(8, "Maximum 8 choices allowed"),
    answer: z.object({
      correctChoiceId: trimmedString(1, 40, "Correct choice ID"),
    }),
  })
  .superRefine((data, ctx) => {
    const ids = new Set(data.choices.map((c) => c.id));
    if (ids.size !== data.choices.length) {
      ctx.addIssue({
        code: "custom",
        path: ["choices"],
        message: "Choice IDs must be unique",
      });
    }
    if (!ids.has(data.answer.correctChoiceId)) {
      ctx.addIssue({
        code: "custom",
        path: ["answer", "correctChoiceId"],
        message: "Correct choice ID must match one of the choices",
      });
    }
  });

export const identificationPayloadSchema = z.object({
  type: z.literal("identification"),
  choices: z.null().optional().transform(() => null),
  answer: z.object({
    acceptedAnswers: z
      .array(trimmedString(1, 300, "Accepted answer"))
      .min(1, "Provide at least one accepted answer")
      .max(20, "Maximum 20 accepted answers"),
    caseSensitive: z.boolean().optional().default(false),
  }),
});

export const trueOrFalsePayloadSchema = z.object({
  type: z.literal("true_or_false"),
  choices: z.null().optional().transform(() => null),
  answer: z.object({
    correct: z.boolean(),
  }),
});

export const modifiedTrueOrFalsePayloadSchema = z
  .object({
    type: z.literal("modified_true_or_false"),
    choices: z
      .object({
        underlinedTerm: z
          .string()
          .max(240)
          .optional()
          .transform((v) => {
            const t = v?.trim();
            return t ? t : undefined;
          }),
      })
      .nullable()
      .optional()
      .transform((v) => (v && v.underlinedTerm ? v : null)),
    answer: z.object({
      isTrue: z.boolean(),
      acceptedCorrections: z
        .array(trimmedString(1, 300, "Correction"))
        .max(20)
        .optional(),
      caseSensitive: z.boolean().optional().default(false),
    }),
  })
  .superRefine((data, ctx) => {
    if (
      !data.answer.isTrue &&
      (!data.answer.acceptedCorrections ||
        data.answer.acceptedCorrections.length === 0)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["answer", "acceptedCorrections"],
        message:
          "Provide at least one accepted correction when the statement is False",
      });
    }
  });

export const enumerationPayloadSchema = z.object({
  type: z.literal("enumeration"),
  choices: z.null().optional().transform(() => null),
  answer: z.object({
    ordered: z.boolean().default(false),
    caseSensitive: z.boolean().optional().default(false),
    items: z
      .array(
        z.object({
          accepted: z
            .array(trimmedString(1, 300, "Accepted item"))
            .min(1, "Each enumeration item needs at least one accepted phrasing")
            .max(15),
        })
      )
      .min(2, "Provide at least 2 enumeration items")
      .max(15, "Maximum 15 enumeration items"),
  }),
});

export const matchingPayloadSchema = z
  .object({
    type: z.literal("matching"),
    choices: z.object({
      prompts: z
        .array(choiceOptionSchema)
        .min(2, "Provide at least 2 prompts")
        .max(12, "Maximum 12 prompts"),
      options: z
        .array(choiceOptionSchema)
        .min(2, "Provide at least 2 matching options")
        .max(15, "Maximum 15 options"),
    }),
    answer: z.object({
      pairs: z.record(z.string(), z.string()),
    }),
  })
  .superRefine((data, ctx) => {
    const promptIds = new Set(data.choices.prompts.map((p) => p.id));
    const optionIds = new Set(data.choices.options.map((o) => o.id));
    if (promptIds.size !== data.choices.prompts.length) {
      ctx.addIssue({
        code: "custom",
        path: ["choices", "prompts"],
        message: "Prompt IDs must be unique",
      });
    }
    if (optionIds.size !== data.choices.options.length) {
      ctx.addIssue({
        code: "custom",
        path: ["choices", "options"],
        message: "Option IDs must be unique",
      });
    }
    for (const prompt of data.choices.prompts) {
      const mapped = data.answer.pairs[prompt.id];
      if (!mapped || !optionIds.has(mapped)) {
        ctx.addIssue({
          code: "custom",
          path: ["answer", "pairs"],
          message: `Prompt "${prompt.text}" must map to a valid option`,
        });
      }
    }
  });

// ============================================================================
// FLASHCARD-ONLY PAYLOAD SCHEMAS (EXCLUDED FROM PRACTICE QUIZZES)
// ============================================================================

export const imageOcclusionMaskSchema = z
  .object({
    id: trimmedString(1, 64, "Mask ID"),
    x: z.number().min(0).max(0.98),
    y: z.number().min(0).max(0.98),
    width: z.number().min(0.02).max(1),
    height: z.number().min(0.02).max(1),
    label: z
      .string()
      .max(120)
      .optional()
      .transform((v) => {
        const t = v?.trim();
        return t ? t : undefined;
      }),
    answer: z
      .string()
      .max(300)
      .optional()
      .transform((v) => {
        const t = v?.trim();
        return t ? t : undefined;
      }),
  })
  .superRefine((m, ctx) => {
    if (m.x + m.width > 1.001 || m.y + m.height > 1.001) {
      ctx.addIssue({
        code: "custom",
        message: "Occlusion mask bounds must stay inside the image",
      });
    }
  });

export const flashcardBasicPayloadSchema = z.object({
  type: z.literal("flashcard_basic"),
  choices: z
    .object({
      reversible: z.boolean().default(false),
    })
    .optional()
    .default({ reversible: false }),
  answer: z
    .object({
      backText: z.string().max(4000).optional().default(""),
      backJson: optionalRichTextDocSchema(
        IMAGE_CONTEXT_LIMITS.flashcard_back,
        "Flashcard back"
      ),
    })
    .transform((ans, ctx) => {
      const derived = ans.backJson ? extractPlainTextFromDoc(ans.backJson) : "";
      const hasImage = ans.backJson ? countImagesInDoc(ans.backJson) > 0 : false;
      const backText = ans.backText.trim() || derived || (hasImage ? "[Image answer]" : "");
      if (!backText) {
        ctx.addIssue({
          code: "custom",
          path: ["backText"],
          message: "Flashcard back content is required",
        });
        return z.NEVER;
      }
      return {
        backText,
        backJson: ans.backJson,
      };
    }),
});

export const flashcardClozePayloadSchema = z.object({
  type: z.literal("flashcard_cloze"),
  choices: z.null().optional().transform(() => null),
  answer: z.object({
    groups: z
      .array(
        z.object({
          group: z.number().int().min(1).max(20),
          hint: z
            .string()
            .max(120)
            .nullable()
            .optional()
            .transform((v) => {
              const t = v?.trim();
              return t ? t : null;
            }),
          answers: z
            .array(trimmedString(1, 300, "Cloze term"))
            .min(1, "Each cloze group must hide at least one term")
            .max(20),
        })
      )
      .min(1, "Mark at least one hidden term using Cloze"),
  }),
});

export const flashcardOcclusionPayloadSchema = z.object({
  type: z.literal("flashcard_occlusion"),
  choices: z.null().optional().transform(() => null),
  answer: z.object({
    imageId: uuidSchema,
    masks: z
      .array(imageOcclusionMaskSchema)
      .min(1, "Draw at least one occlusion box on the image")
      .max(30, "Maximum 30 occlusion masks per image"),
    mode: z
      .enum(["hide_all_guess_one", "hide_all_reveal_all"])
      .default("hide_all_guess_one"),
  }),
});

const questionCommonSchema = z.object({
  topic_id: uuidSchema,
  question: trimmedString(1, 2000, "Question text"),
  question_json: optionalRichTextDocSchema(
    IMAGE_CONTEXT_LIMITS.quiz_question,
    "Question content"
  ),
  explanation: z
    .string()
    .max(4000, "Explanation must be 4000 characters or fewer")
    .optional()
    .nullable()
    .transform((v) => {
      const cleaned = v?.trim() ?? "";
      return cleaned.length > 0 ? cleaned : null;
    }),
  explanation_json: optionalRichTextDocSchema(
    IMAGE_CONTEXT_LIMITS.explanation,
    "Answer explanation"
  ),
  tags: tagsSchema,
});

export const questionTypedPayloadSchema = z.discriminatedUnion("type", [
  multipleChoicePayloadSchema,
  identificationPayloadSchema,
  trueOrFalsePayloadSchema,
  modifiedTrueOrFalsePayloadSchema,
  enumerationPayloadSchema,
  matchingPayloadSchema,
]);

export const flashcardTypedPayloadSchema = z.discriminatedUnion("type", [
  flashcardBasicPayloadSchema,
  flashcardClozePayloadSchema,
  flashcardOcclusionPayloadSchema,
]);

export const studyItemTypedPayloadSchema = z.discriminatedUnion("type", [
  multipleChoicePayloadSchema,
  identificationPayloadSchema,
  trueOrFalsePayloadSchema,
  modifiedTrueOrFalsePayloadSchema,
  enumerationPayloadSchema,
  matchingPayloadSchema,
  flashcardBasicPayloadSchema,
  flashcardClozePayloadSchema,
  flashcardOcclusionPayloadSchema,
]);

export const questionInputSchema = questionCommonSchema.and(
  questionTypedPayloadSchema
);

export const flashcardInputSchema = questionCommonSchema.and(
  flashcardTypedPayloadSchema
);

export const studyItemInputSchema = questionCommonSchema.and(
  studyItemTypedPayloadSchema
);

export type QuestionInput = z.infer<typeof questionInputSchema>;
export type FlashcardInput = z.infer<typeof flashcardInputSchema>;
export type StudyItemInput = z.infer<typeof studyItemInputSchema>;

function normalizeRowTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

/**
 * Parses ONLY quiz-compatible question types (6 core types).
 * Flashcard-only rows return null so Practice Quiz / Exam modes never include them.
 */
export function parseQuestionRow(row: RawQuestionRow): QuestionRecord | null {
  const payload = questionTypedPayloadSchema.safeParse({
    type: row.type,
    choices: row.choices,
    answer: row.answer,
  });
  if (!payload.success) return null;

  return {
    id: row.id,
    user_id: row.user_id,
    topic_id: row.topic_id,
    question: row.question,
    question_json: row.question_json ? sanitizeRichTextDoc(row.question_json) : null,
    explanation: row.explanation,
    explanation_json: row.explanation_json
      ? sanitizeRichTextDoc(row.explanation_json)
      : null,
    tags: normalizeRowTags(row.tags),
    created_at: row.created_at,
    updated_at: row.updated_at,
    ...payload.data,
  } as QuestionRecord;
}

/**
 * Parses ALL study items (6 quiz question types + 3 manual flashcard types)
 * for Flashcard Studio and Topic management views.
 */
export function parseStudyItemRow(row: RawQuestionRow): StudyItemRecord | null {
  const payload = studyItemTypedPayloadSchema.safeParse({
    type: row.type,
    choices: row.choices,
    answer: row.answer,
  });
  if (!payload.success) return null;

  return {
    id: row.id,
    user_id: row.user_id,
    topic_id: row.topic_id,
    question: row.question,
    question_json: row.question_json ? sanitizeRichTextDoc(row.question_json) : null,
    explanation: row.explanation,
    explanation_json: row.explanation_json
      ? sanitizeRichTextDoc(row.explanation_json)
      : null,
    tags: normalizeRowTags(row.tags),
    created_at: row.created_at,
    updated_at: row.updated_at,
    ...payload.data,
  } as StudyItemRecord;
}

export const bulkQuestionArraySchema = z
  .array(questionInputSchema)
  .min(1, "Import must contain at least one question")
  .max(250, "Import at most 250 questions per batch");

export const srsCardStateSchema = z.object({
  easeFactor: z.number().min(1.3).max(5),
  intervalDays: z.number().min(0).max(3650),
  repetitions: z.number().int().min(0),
  lapses: z.number().int().min(0),
  dueAt: z.number(),
  lastReviewedAt: z.number(),
  mastery: z.enum(["new", "learning", "review", "mastered"]),
});

export const soundPreferencesSchema = z.object({
  enabled: z.boolean(),
  volume: z.number().int().min(0).max(100),
  startupSound: z.boolean().default(true),
  studyFeedback: z.boolean(),
  interfaceSounds: z.boolean(),
  cardTransitions: z.boolean(),
  timerWarnings: z.boolean(),
});

export const memorizePreferencesSchema = z.object({
  smartShuffle: z.boolean(),
  maskStrategy: z.enum(["random", "keywords", "adaptive"]),
  adaptiveFirstLetter: z.boolean(),
  guidedAutoAdjust: z.boolean(),
});

export const importPromptPreferencesSchema = z.object({
  questionCount: z.number().int().min(1).max(200),
  difficulty: z.enum(["mixed", "easy", "medium", "hard"]),
  language: z.string().min(1).max(80),
  coverage: z.enum(["balanced", "key_concepts", "exam_high_yield", "comprehensive"]),
  questionStyle: z.enum(["mixed", "conceptual", "recall", "scenario"]),
  includeExplanations: z.boolean(),
  includeDistractors: z.boolean(),
  questionTypes: z
    .array(
      z.enum([
        "multiple_choice",
        "identification",
        "modified_true_or_false",
        "enumeration",
        "matching",
      ])
    )
    .optional(),
  outputFormats: z.object({
    json: z.object({
      enabled: z.boolean(),
      delivery: z.enum(["file", "text"]),
    }),
    csv: z
      .object({
        enabled: z.boolean(),
        delivery: z.enum(["file", "text"]),
      })
      .optional(),
    plainText: z.object({
      enabled: z.boolean(),
    }),
  }),
});

export const questionAnswerHistoryEntrySchema = z.object({
  topicId: uuidSchema,
  subjectId: z.string(),
  attempts: z.number().int().min(1),
  correctCount: z.number().int().min(0),
  incorrectCount: z.number().int().min(0),
  lastAnsweredAt: z.number(),
  lastOutcome: z.enum(["correct", "incorrect"]),
});

export const localStudyExportSchema = z.object({
  schemaVersion: z.literal(1),
  exportedAt: z.string(),
  theme: z.enum(["light", "dark", "system"]),
  quizPreferences: z.object({
    defaultMode: z.enum(["practice", "exam"]),
    defaultQuestionCount: z.number().int().min(1).max(100),
    randomizeOrder: z.boolean(),
    shuffleChoices: z.boolean(),
    defaultTimeLimitMinutes: z.number().int().min(1).max(180).nullable(),
    smartAutoScroll: z.boolean().optional().default(true),
    flashcardChoices: z.boolean().optional().default(false),
    flashcardExplanations: z.boolean().optional().default(false),
  }),
  soundPreferences: soundPreferencesSchema.optional(),
  memorizePreferences: memorizePreferencesSchema.optional(),
  importPromptPreferences: importPromptPreferencesSchema.optional(),
  bookmarkedReviewers: z.array(
    z.object({
      reviewerId: uuidSchema,
      topicId: uuidSchema,
      subjectId: uuidSchema,
      savedAt: z.number(),
    })
  ),
  bookmarkedQuestions: z.array(
    z.object({
      questionId: uuidSchema,
      topicId: uuidSchema,
      subjectId: uuidSchema,
      savedAt: z.number(),
    })
  ),
  mistakes: z.array(
    z.object({
      questionId: uuidSchema,
      topicId: uuidSchema,
      subjectId: uuidSchema,
      wrongCount: z.number().int().min(1),
      lastMissedAt: z.number(),
      status: z.enum(["needs_review", "reviewing"]),
    })
  ),
  questionHistory: z.record(z.string(), questionAnswerHistoryEntrySchema).optional(),
  flashcardProgress: z.record(
    z.string(),
    z.object({
      status: z.enum(["learning", "known"]),
      updatedAt: z.number(),
    })
  ),
  srsProgress: z.record(z.string(), srsCardStateSchema).optional(),
  memorizeProgress: z.record(z.string(), z.any()).optional(),
  memorizeCustomItems: z.array(z.any()).max(200).optional(),
  activeMemorizeSession: z.any().nullable().optional().transform(() => null),
  recentReviewers: z.array(
    z.object({
      reviewerId: uuidSchema,
      topicId: uuidSchema,
      subjectId: uuidSchema,
      title: z.string().min(1).max(240),
      openedAt: z.number(),
    })
  ),
  recentSubjects: z
    .array(
      z.object({
        subjectId: uuidSchema,
        openedAt: z.number(),
      })
    )
    .optional(),
  quizHistory: z.array(
    z.object({
      id: z.string().min(1),
      completedAt: z.number(),
      mode: z.enum(["practice", "exam"]),
      subjectLabel: z.string(),
      totalQuestions: z.number().int().min(1),
      correctCount: z.number().int().min(0),
      incorrectCount: z.number().int().min(0),
      unansweredCount: z.number().int().min(0),
      percentage: z.number().min(0).max(100),
      durationSeconds: z.number().min(0),
      incorrectQuestionIds: z.array(z.string()),
    })
  ),
  activeQuiz: z.any().nullable().optional().transform(() => null),
});

export function isValidQuestionType(
  value: string
): value is (typeof QUESTION_TYPES)[number] {
  return (QUESTION_TYPES as readonly string[]).includes(value);
}

export { richTextDocSchema };
