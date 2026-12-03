import { z } from "zod";
import { QUESTION_TYPES } from "@/types/database";
import type { QuestionRecord, RawQuestionRow } from "@/types/database";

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

// ============================================================================
// USER STUDY CONTENT SCHEMAS
// ============================================================================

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

export const reviewerInputSchema = z.object({
  topic_id: uuidSchema,
  title: trimmedString(1, 240, "Reviewer title"),
  content: z
    .string()
    .transform((v) => v.trim())
    .pipe(z.string().min(1, "Reviewer content is required")),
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

const questionCommonSchema = z.object({
  topic_id: uuidSchema,
  question: trimmedString(1, 2000, "Question text"),
  explanation: z
    .string()
    .max(4000, "Explanation must be 4000 characters or fewer")
    .optional()
    .nullable()
    .transform((v) => {
      const cleaned = v?.trim() ?? "";
      return cleaned.length > 0 ? cleaned : null;
    }),
});

export const questionTypedPayloadSchema = z.discriminatedUnion("type", [
  multipleChoicePayloadSchema,
  identificationPayloadSchema,
  trueOrFalsePayloadSchema,
  modifiedTrueOrFalsePayloadSchema,
  enumerationPayloadSchema,
  matchingPayloadSchema,
]);

export const questionInputSchema = questionCommonSchema.and(
  questionTypedPayloadSchema
);

export type QuestionInput = z.infer<typeof questionInputSchema>;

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
    explanation: row.explanation,
    created_at: row.created_at,
    updated_at: row.updated_at,
    ...payload.data,
  } as QuestionRecord;
}

export const bulkQuestionArraySchema = z
  .array(questionInputSchema)
  .min(1, "Import must contain at least one question")
  .max(250, "Import at most 250 questions per batch");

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
  }),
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
  flashcardProgress: z.record(
    z.string(),
    z.object({
      status: z.enum(["learning", "known"]),
      updatedAt: z.number(),
    })
  ),
  recentReviewers: z.array(
    z.object({
      reviewerId: uuidSchema,
      topicId: uuidSchema,
      subjectId: uuidSchema,
      title: z.string().min(1).max(240),
      openedAt: z.number(),
    })
  ),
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
