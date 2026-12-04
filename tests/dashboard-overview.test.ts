import { describe, expect, it, vi } from "vitest";
import {
  OVERVIEW_MAX_RECENT_REVIEWERS,
  OVERVIEW_MAX_SUBJECTS,
  selectRecentReviewersPreview,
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

describe("dashboard Recently opened reviewers bounded preview", () => {
  it("caps valid recent reviewers at 3, drops deleted entries, deduplicates, and performs zero network calls", () => {
    expect(OVERVIEW_MAX_RECENT_REVIEWERS).toBe(3);

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const entries: RecentReviewerEntry[] = [
        { reviewerId: "r-deleted", topicId: "t1", subjectId: "sub-1", title: "Gone", openedAt: 600 },
        { reviewerId: "r-1", topicId: "t1", subjectId: "sub-1", title: "OSI Model", openedAt: 500 },
        { reviewerId: "r-1", topicId: "t1", subjectId: "sub-1", title: "OSI Model dup", openedAt: 450 },
        { reviewerId: "r-2", topicId: "t2", subjectId: "sub-2", title: "SQL Joins", openedAt: 400 },
        { reviewerId: "r-3", topicId: "t3", subjectId: "sub-3", title: "Agile Scrum", openedAt: 300 },
        { reviewerId: "r-4", topicId: "t4", subjectId: "sub-4", title: "TLS Handshake", openedAt: 200 },
      ];
      const existing = new Set(["r-1", "r-2", "r-3", "r-4"]);

      const preview = selectRecentReviewersPreview(entries, existing);
      expect(preview.items.map((r) => r.reviewerId)).toEqual(["r-1", "r-2", "r-3"]);
      expect(preview.totalCount).toBe(4);
      expect(preview.remainingCount).toBe(1);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
