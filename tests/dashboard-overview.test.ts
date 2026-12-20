import { describe, expect, it } from "vitest";
import {
  OVERVIEW_MAX_SUBJECTS,
  selectSubjectOverviewPreview,
} from "@/lib/study/dashboard-overview";
import type { RecentReviewerEntry, RecentSubjectEntry } from "@/types/storage";

const SAMPLE_SUBJECTS = [
  { id: "sub-1", name: "ITSP4B" },
  { id: "sub-2", name: "ITDB3A" },
  { id: "sub-3", name: "ITSE4A" },
  { id: "sub-4", name: "ITCS3B" },
  { id: "sub-5", name: "ITWD2A" },
] as const;

describe("dashboard Subject overview bounded preview & recency prioritization", () => {
  it("caps the Subject overview strictly at 3 subjects and computes remaining count", () => {
    expect(OVERVIEW_MAX_SUBJECTS).toBe(3);

    const preview = selectSubjectOverviewPreview(SAMPLE_SUBJECTS);
    expect(preview.items.map((s) => s.id)).toEqual(["sub-1", "sub-2", "sub-3"]);
    expect(preview.totalCount).toBe(5);
    expect(preview.remainingCount).toBe(2);
  });

  it("displays only available subjects when fewer than 3 exist", () => {
    expect(selectSubjectOverviewPreview([])).toEqual({
      items: [],
      totalCount: 0,
      remainingCount: 0,
    });

    const two = selectSubjectOverviewPreview(SAMPLE_SUBJECTS.slice(0, 2));
    expect(two.items.map((s) => s.id)).toEqual(["sub-1", "sub-2"]);
    expect(two.totalCount).toBe(2);
    expect(two.remainingCount).toBe(0);

    const three = selectSubjectOverviewPreview(SAMPLE_SUBJECTS.slice(0, 3));
    expect(three.items.map((s) => s.id)).toEqual(["sub-1", "sub-2", "sub-3"]);
    expect(three.totalCount).toBe(3);
    expect(three.remainingCount).toBe(0);
  });

  it("prioritizes recently accessed subjects across direct visits and opened reviewers, then preserves catalog order", () => {
    const recentSubjects: RecentSubjectEntry[] = [
      { subjectId: "sub-5", openedAt: 1_000 },
      { subjectId: "deleted-sub", openedAt: 9_999 }, // stale ID ignored safely
    ];
    const recentReviewers: RecentReviewerEntry[] = [
      {
        reviewerId: "rev-1",
        topicId: "top-1",
        subjectId: "sub-4",
        title: "Network Security",
        openedAt: 3_000,
      },
      {
        reviewerId: "rev-2",
        topicId: "top-2",
        subjectId: "sub-5",
        title: "React Architecture",
        openedAt: 2_000, // newer than direct sub-5 visit
      },
    ];

    const preview = selectSubjectOverviewPreview(SAMPLE_SUBJECTS, {
      recentSubjects,
      recentReviewers,
    });

    // sub-4 (3000) -> sub-5 (2000) -> first remaining catalog subject sub-1
    expect(preview.items.map((s) => s.id)).toEqual(["sub-4", "sub-5", "sub-1"]);
    expect(preview.totalCount).toBe(5);
    expect(preview.remainingCount).toBe(2);
  });
});
