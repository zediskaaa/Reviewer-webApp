import { describe, expect, it } from "vitest";
import { isAdminClaims } from "@/lib/supabase/auth";
import { questionInputSchema } from "@/lib/validation/schemas";
import {
  validateBulkCsvImport,
  validateBulkJsonImport,
} from "@/lib/validation/bulk-import";

const TOPIC_ID = "22222222-2222-4222-8222-222222222101";

describe("Administrator authorization claims verification", () => {
  it("grants admin access ONLY when server-managed app_metadata.role === 'admin'", () => {
    expect(isAdminClaims({ sub: "user-1", app_metadata: { role: "admin" } })).toBe(
      true
    );
  });

  it("rejects editable user_metadata.role spoofing and non-admin claims", () => {
    expect(
      isAdminClaims({
        sub: "user-2",
        user_metadata: { role: "admin" },
        app_metadata: {},
      })
    ).toBe(false);

    expect(
      isAdminClaims({
        sub: "user-3",
        app_metadata: { role: "student" },
      })
    ).toBe(false);

    expect(isAdminClaims(null)).toBe(false);
    expect(isAdminClaims(undefined)).toBe(false);
  });
});

describe("Question schema & bulk import validation", () => {
  it("rejects Multiple Choice when correctChoiceId does not match any choice", () => {
    const res = questionInputSchema.safeParse({
      topic_id: TOPIC_ID,
      type: "multiple_choice",
      question: "Pick A",
      choices: [
        { id: "a", text: "Alpha" },
        { id: "b", text: "Beta" },
      ],
      answer: { correctChoiceId: "z" },
      is_published: true,
    });
    expect(res.success).toBe(false);
  });

  it("rejects Modified True/False when isTrue is false with no acceptedCorrections", () => {
    const res = questionInputSchema.safeParse({
      topic_id: TOPIC_ID,
      type: "modified_true_or_false",
      question: "The [nucleus] makes ATP.",
      choices: { underlinedTerm: "nucleus" },
      answer: { isTrue: false, acceptedCorrections: [] },
      is_published: true,
    });
    expect(res.success).toBe(false);
  });

  it("validates structured JSON and CSV bulk imports row by row", () => {
    const jsonPayload = JSON.stringify([
      {
        type: "true_or_false",
        question: "DNA replication is semi-conservative.",
        choices: null,
        answer: { correct: true },
        is_published: true,
      },
      {
        type: "identification",
        question: "Missing accepted answers should fail",
        choices: null,
        answer: { acceptedAnswers: [] },
      },
    ]);

    const jsonRes = validateBulkJsonImport(jsonPayload, TOPIC_ID);
    expect(jsonRes.rows).toHaveLength(2);
    expect(jsonRes.rows[0]?.valid).toBe(true);
    expect(jsonRes.rows[1]?.valid).toBe(false);

    const csvPayload = [
      "type,question,choices_json,answer_json,explanation,is_published",
      'true_or_false,"Enzymes lower activation energy.",,"{""correct"":true}","Catalysts reduce Ea.",true',
    ].join("\n");

    const csvRes = validateBulkCsvImport(csvPayload, TOPIC_ID);
    expect(csvRes.parseError).toBeUndefined();
    expect(csvRes.rows).toHaveLength(1);
    expect(csvRes.rows[0]?.valid).toBe(true);
  });
});
