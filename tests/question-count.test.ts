import { describe, expect, it } from "vitest";
import {
  MAX_SESSION_QUESTIONS,
  QUESTION_COUNT_PRESETS,
  clampQuestionCount,
  computeQuestionCountBounds,
  computeSliderFillPercent,
  computeSliderTicks,
} from "@/lib/quiz/question-count";

describe("Quiz question count bounds and synchronization helpers", () => {
  it("exposes exact 10/20/30/50/75/100 presets and 100 session cap", () => {
    expect(MAX_SESSION_QUESTIONS).toBe(100);
    expect(QUESTION_COUNT_PRESETS).toEqual([10, 20, 30, 50, 75, 100]);
  });

  it("caps maximumQuestions at Math.min(100, availableEligibleQuestions) while preserving totalAvailable", () => {
    expect(computeQuestionCountBounds(0)).toEqual({
      totalAvailable: 0,
      maximumQuestions: 0,
      hasQuestions: false,
      isCappedAtSessionLimit: false,
    });

    expect(computeQuestionCountBounds(37)).toEqual({
      totalAvailable: 37,
      maximumQuestions: 37,
      hasQuestions: true,
      isCappedAtSessionLimit: false,
    });

    expect(computeQuestionCountBounds(145)).toEqual({
      totalAvailable: 145,
      maximumQuestions: 100,
      hasQuestions: true,
      isCappedAtSessionLimit: true,
    });

    expect(computeQuestionCountBounds(-5)).toEqual({
      totalAvailable: 0,
      maximumQuestions: 0,
      hasQuestions: false,
      isCappedAtSessionLimit: false,
    });
  });

  it("clamps requested question counts safely across zero, one, and arbitrary maxima", () => {
    expect(clampQuestionCount(10, 0)).toBe(0);
    expect(clampQuestionCount(1, 0)).toBe(0);
    expect(clampQuestionCount(10, 1)).toBe(1);
    expect(clampQuestionCount(0, 1)).toBe(1);
    expect(clampQuestionCount(0, 37)).toBe(1);
    expect(clampQuestionCount(25, 37)).toBe(25);
    expect(clampQuestionCount(80, 37)).toBe(37);
    expect(clampQuestionCount(150, 100)).toBe(100);
  });

  it("avoids NaN/division-by-zero slider fills for 0 and 1 available questions", () => {
    expect(computeSliderFillPercent(0, 0)).toBe(0);
    expect(computeSliderFillPercent(1, 1)).toBe(100);
    expect(computeSliderFillPercent(1, 37)).toBe(0);
    expect(computeSliderFillPercent(19, 37)).toBe(50);
    expect(computeSliderFillPercent(37, 37)).toBe(100);
    expect(computeSliderFillPercent(999, 37)).toBe(100);
  });

  it("generates accurate non-duplicate slider ticks for edge cases and normal ranges", () => {
    expect(computeSliderTicks(0)).toEqual({
      minLabel: "0",
      midLabel: null,
      maxLabel: "0",
    });
    expect(computeSliderTicks(1)).toEqual({
      minLabel: "1",
      midLabel: null,
      maxLabel: "1",
    });
    expect(computeSliderTicks(2)).toEqual({
      minLabel: "1",
      midLabel: null,
      maxLabel: "2",
    });
    expect(computeSliderTicks(37)).toEqual({
      minLabel: "1",
      midLabel: "19",
      maxLabel: "37",
    });
    expect(computeSliderTicks(100)).toEqual({
      minLabel: "1",
      midLabel: "50",
      maxLabel: "100",
    });
  });
});
