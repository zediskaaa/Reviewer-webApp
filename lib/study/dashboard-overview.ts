import type { RecentReviewerEntry, RecentSubjectEntry } from "@/types/storage";

export const OVERVIEW_MAX_SUBJECTS = 3;

export interface BoundedPreviewResult<T> {
  items: T[];
  totalCount: number;
  remainingCount: number;
}

export interface SubjectOverviewCandidate {
  id: string;
}

/**
 * Selects a bounded preview (default: max 3) of subjects for the dashboard
 * Subject overview section without mutating the source array.
 *
 * Prioritizes recently accessed subjects (combining direct subject/topic visits
 * and recent reviewer views by latest timestamp), then fills remaining slots
 * using the existing catalog ordering.
 */
export function selectSubjectOverviewPreview<T extends SubjectOverviewCandidate>(
  subjects: readonly T[],
  options?: {
    recentSubjects?: readonly RecentSubjectEntry[];
    recentReviewers?: readonly RecentReviewerEntry[];
    limit?: number;
  }
): BoundedPreviewResult<T> {
  const limit = Math.max(0, options?.limit ?? OVERVIEW_MAX_SUBJECTS);
  const totalCount = subjects.length;

  if (totalCount === 0 || limit === 0) {
    return {
      items: [],
      totalCount,
      remainingCount: totalCount,
    };
  }

  const latestAccessBySubject = new Map<string, number>();

  for (const entry of options?.recentSubjects ?? []) {
    if (!entry.subjectId || !Number.isFinite(entry.openedAt)) continue;
    const prev = latestAccessBySubject.get(entry.subjectId) ?? -Infinity;
    if (entry.openedAt > prev) {
      latestAccessBySubject.set(entry.subjectId, entry.openedAt);
    }
  }

  for (const entry of options?.recentReviewers ?? []) {
    if (!entry.subjectId || !Number.isFinite(entry.openedAt)) continue;
    const prev = latestAccessBySubject.get(entry.subjectId) ?? -Infinity;
    if (entry.openedAt > prev) {
      latestAccessBySubject.set(entry.subjectId, entry.openedAt);
    }
  }

  // Fast path when no recency data matches any subject: preserve exact catalog order
  if (latestAccessBySubject.size === 0) {
    const items = subjects.slice(0, limit);
    return {
      items,
      totalCount,
      remainingCount: Math.max(0, totalCount - items.length),
    };
  }

  const ordered = subjects
    .map((subject, index) => ({
      subject,
      index,
      lastOpenedAt: latestAccessBySubject.get(subject.id) ?? null,
    }))
    .sort((a, b) => {
      if (a.lastOpenedAt !== null && b.lastOpenedAt !== null) {
        if (b.lastOpenedAt !== a.lastOpenedAt) {
          return b.lastOpenedAt - a.lastOpenedAt;
        }
        return a.index - b.index;
      }
      if (a.lastOpenedAt !== null) return -1;
      if (b.lastOpenedAt !== null) return 1;
      return a.index - b.index;
    });

  const items = ordered.slice(0, limit).map((entry) => entry.subject);
  return {
    items,
    totalCount,
    remainingCount: Math.max(0, totalCount - items.length),
  };
}
