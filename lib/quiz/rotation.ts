import type { QuestionType } from "@/types/database";
import type { QuizMode, QuizSelectionMode } from "@/types/quiz";
import type { MistakeEntry, QuestionAnswerHistoryEntry } from "@/types/storage";
import { MAX_SESSION_QUESTIONS } from "@/lib/quiz/question-count";

export interface RotationCandidate {
  id: string;
  topic_id: string;
  type: QuestionType;
  created_at?: string;
}

export interface RotationHistoryContext {
  questionHistory?: Record<string, QuestionAnswerHistoryEntry>;
  mistakes?: readonly MistakeEntry[];
}

export interface SelectRotatedOptions extends RotationHistoryContext {
  mode: QuizSelectionMode;
  requestedCount: number;
  topicIds?: readonly string[];
  questionTypes?: readonly QuestionType[];
  randomizeOrder?: boolean;
  subjectIdByTopic?: ReadonlyMap<string, string>;
  rng?: () => number;
}

export interface RotationSelectionResult<T extends RotationCandidate> {
  selected: T[];
  counts: {
    eligible: number;
    unseenPicked: number;
    mistakesPicked: number;
    seenPicked: number;
  };
}

export interface PoolCoverageSummary {
  total: number;
  reviewed: number;
  unseen: number;
  percentage: number;
  mistakesInScope: number;
}

export function getDefaultSelectionMode(quizMode: QuizMode): QuizSelectionMode {
  return quizMode === "exam" ? "randomized" : "unseen_first";
}

function shuffleList<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

interface UnifiedQuestionSignal {
  seen: boolean;
  lastAnsweredAt: number;
  mistakeUrgency: number;
  wrongCount: number;
}

function buildSignalLookup(
  context: RotationHistoryContext
): (questionId: string) => UnifiedQuestionSignal {
  const history = context.questionHistory ?? {};
  const mistakeMap = new Map<string, MistakeEntry>();
  for (const entry of context.mistakes ?? []) {
    if (entry.questionId) {
      mistakeMap.set(entry.questionId, entry);
    }
  }

  return (questionId: string): UnifiedQuestionSignal => {
    const hist = history[questionId];
    const mistake = mistakeMap.get(questionId);

    const seen = Boolean((hist && hist.attempts > 0) || mistake);
    const lastAnsweredAt = Math.max(
      hist?.lastAnsweredAt ?? 0,
      mistake?.lastMissedAt ?? 0
    );

    let mistakeUrgency = 0;
    if (mistake) {
      mistakeUrgency = mistake.status === "needs_review" ? 3 : 2;
    } else if (
      hist &&
      (hist.lastOutcome === "incorrect" || hist.incorrectCount > hist.correctCount)
    ) {
      mistakeUrgency = 1;
    }

    const wrongCount = Math.max(
      mistake?.wrongCount ?? 0,
      hist?.incorrectCount ?? 0
    );

    return { seen, lastAnsweredAt, mistakeUrgency, wrongCount };
  };
}

/**
 * Orders previously answered questions least-recently-reviewed first.
 * Questions answered within the same 60-second session window are shuffled
 * internally so repeated rotations feel fresh rather than mechanically fixed.
 */
function orderSeenLeastRecentFirst<T extends RotationCandidate>(
  seen: readonly T[],
  getSignal: (id: string) => UnifiedQuestionSignal,
  randomizeWithinBucket: boolean,
  rng: () => number
): T[] {
  const buckets = new Map<number, T[]>();
  for (const item of seen) {
    const ts = getSignal(item.id).lastAnsweredAt;
    const bucketKey = Math.floor(ts / 60_000);
    const list = buckets.get(bucketKey);
    if (list) {
      list.push(item);
    } else {
      buckets.set(bucketKey, [item]);
    }
  }

  const sortedKeys = Array.from(buckets.keys()).sort((a, b) => a - b);
  const ordered: T[] = [];
  for (const key of sortedKeys) {
    const items = buckets.get(key)!;
    ordered.push(...(randomizeWithinBucket ? shuffleList(items, rng) : items));
  }
  return ordered;
}

function orderMistakesByPriority<T extends RotationCandidate>(
  mistakes: readonly T[],
  getSignal: (id: string) => UnifiedQuestionSignal,
  rng: () => number
): T[] {
  // Group by (urgency, wrongCount) tier so equal-priority mistakes shuffle cleanly
  const tiers = new Map<string, { urgency: number; wrongCount: number; items: T[] }>();
  for (const item of mistakes) {
    const signal = getSignal(item.id);
    const key = `${signal.mistakeUrgency}:${signal.wrongCount}`;
    const existing = tiers.get(key);
    if (existing) {
      existing.items.push(item);
    } else {
      tiers.set(key, {
        urgency: signal.mistakeUrgency,
        wrongCount: signal.wrongCount,
        items: [item],
      });
    }
  }

  const sortedTiers = Array.from(tiers.values()).sort((a, b) => {
    if (b.urgency !== a.urgency) return b.urgency - a.urgency;
    return b.wrongCount - a.wrongCount;
  });

  const ordered: T[] = [];
  for (const tier of sortedTiers) {
    ordered.push(...shuffleList(tier.items, rng));
  }
  return ordered;
}

/**
 * Smart Question Rotation selector supporting 4 strategies:
 * - `randomized`: unbiased Fisher-Yates sampling across eligible questions.
 * - `unseen_first`: unseen questions prioritized first, backfilled with least-recently-reviewed seen items.
 * - `mistakes_first`: unresolved & repeatedly missed questions first, backfilled with unseen then seen items.
 * - `balanced_coverage`: water-filling fair distribution across topics (and subjects), prioritizing unseen within each topic.
 *
 * Strictly guarantees:
 * - Zero duplicate question IDs in the returned set
 * - Respects active topic and question-type filters (never pulls unrelated questions)
 * - Caps session size at `Math.min(100, requestedCount, eligible.length)`
 */
export function selectRotatedQuestions<T extends RotationCandidate>(
  pool: readonly T[],
  options: SelectRotatedOptions
): RotationSelectionResult<T> {
  const rng = options.rng ?? Math.random;
  const randomizeOrder = options.randomizeOrder ?? true;
  const topicSet =
    options.topicIds && options.topicIds.length > 0
      ? new Set(options.topicIds)
      : null;
  const typeSet =
    options.questionTypes && options.questionTypes.length > 0
      ? new Set(options.questionTypes)
      : null;

  // Deduplicate by ID and apply active scope filters
  const seenCandidateIds = new Set<string>();
  const eligible: T[] = [];
  const originalOrderIndex = new Map<string, number>();

  for (const item of pool) {
    if (!item?.id || seenCandidateIds.has(item.id)) continue;
    if (topicSet && !topicSet.has(item.topic_id)) continue;
    if (typeSet && !typeSet.has(item.type)) continue;
    seenCandidateIds.add(item.id);
    originalOrderIndex.set(item.id, eligible.length);
    eligible.push(item);
  }

  const targetCount = Math.min(
    MAX_SESSION_QUESTIONS,
    Math.max(0, Math.floor(options.requestedCount)),
    eligible.length
  );

  if (targetCount === 0) {
    return {
      selected: [],
      counts: {
        eligible: eligible.length,
        unseenPicked: 0,
        mistakesPicked: 0,
        seenPicked: 0,
      },
    };
  }

  const getSignal = buildSignalLookup(options);
  let selected: T[] = [];

  if (options.mode === "randomized") {
    const shuffled = shuffleList(eligible, rng);
    selected = shuffled.slice(0, targetCount);
    if (!randomizeOrder) {
      selected.sort(
        (a, b) =>
          (originalOrderIndex.get(a.id) ?? 0) -
          (originalOrderIndex.get(b.id) ?? 0)
      );
    }
  } else if (options.mode === "unseen_first") {
    const unseen: T[] = [];
    const seen: T[] = [];
    for (const item of eligible) {
      if (getSignal(item.id).seen) {
        seen.push(item);
      } else {
        unseen.push(item);
      }
    }

    const orderedUnseen = randomizeOrder ? shuffleList(unseen, rng) : unseen;
    const orderedSeen = orderSeenLeastRecentFirst(
      seen,
      getSignal,
      randomizeOrder,
      rng
    );

    selected = [...orderedUnseen, ...orderedSeen].slice(0, targetCount);
  } else if (options.mode === "mistakes_first") {
    const mistakes: T[] = [];
    const unseen: T[] = [];
    const otherSeen: T[] = [];

    for (const item of eligible) {
      const signal = getSignal(item.id);
      if (signal.mistakeUrgency > 0) {
        mistakes.push(item);
      } else if (!signal.seen) {
        unseen.push(item);
      } else {
        otherSeen.push(item);
      }
    }

    const orderedMistakes = orderMistakesByPriority(mistakes, getSignal, rng);
    const orderedUnseen = randomizeOrder ? shuffleList(unseen, rng) : unseen;
    const orderedOtherSeen = orderSeenLeastRecentFirst(
      otherSeen,
      getSignal,
      randomizeOrder,
      rng
    );

    selected = [...orderedMistakes, ...orderedUnseen, ...orderedOtherSeen].slice(
      0,
      targetCount
    );
  } else {
    // Balanced coverage — water-filling quota allocation across topics (and subjects)
    const byTopic = new Map<string, T[]>();
    for (const item of eligible) {
      const bucket = byTopic.get(item.topic_id);
      if (bucket) {
        bucket.push(item);
      } else {
        byTopic.set(item.topic_id, [item]);
      }
    }

    interface TopicQueue {
      topicId: string;
      subjectId: string;
      ordered: T[];
      unseenCount: number;
      allocated: number;
    }

    const rawQueues: TopicQueue[] = Array.from(byTopic.entries()).map(
      ([topicId, items]) => {
        const unseen: T[] = [];
        const seen: T[] = [];
        for (const item of items) {
          if (getSignal(item.id).seen) {
            seen.push(item);
          } else {
            unseen.push(item);
          }
        }
        const ordered = [
          ...(randomizeOrder ? shuffleList(unseen, rng) : unseen),
          ...orderSeenLeastRecentFirst(seen, getSignal, randomizeOrder, rng),
        ];
        return {
          topicId,
          subjectId: options.subjectIdByTopic?.get(topicId) ?? topicId,
          ordered,
          unseenCount: unseen.length,
          allocated: 0,
        };
      }
    );

    if (rawQueues.length === 1) {
      selected = rawQueues[0]!.ordered.slice(0, targetCount);
    } else {
      // Interleave queues across subjects so remainder slots distribute fairly across subjects & topics
      const bySubject = new Map<string, TopicQueue[]>();
      for (const q of shuffleList(rawQueues, rng)) {
        const list = bySubject.get(q.subjectId);
        if (list) list.push(q);
        else bySubject.set(q.subjectId, [q]);
      }
      const subjectLists = shuffleList(Array.from(bySubject.values()), rng);
      const queues: TopicQueue[] = [];
      let cursor = 0;
      let added = true;
      while (added) {
        added = false;
        for (const list of subjectLists) {
          if (cursor < list.length) {
            queues.push(list[cursor]!);
            added = true;
          }
        }
        cursor += 1;
      }

      // Water-filling passes distribute even quotas & automatically redistribute unused capacity
      let remaining = targetCount;
      while (remaining > 0) {
        const active = queues.filter((q) => q.allocated < q.ordered.length);
        if (active.length === 0) break;

        const baseShare = Math.floor(remaining / active.length);
        if (baseShare === 0) {
          // Prioritize topics with more remaining unseen questions for final remainder slots
          const prioritized = [...active].sort((a, b) => {
            const aUnseenRem = Math.max(0, a.unseenCount - a.allocated);
            const bUnseenRem = Math.max(0, b.unseenCount - b.allocated);
            return bUnseenRem - aUnseenRem;
          });
          for (const q of prioritized) {
            if (remaining <= 0) break;
            if (q.allocated < q.ordered.length) {
              q.allocated += 1;
              remaining -= 1;
            }
          }
          break;
        }

        for (const q of active) {
          const capacityLeft = q.ordered.length - q.allocated;
          const grant = Math.min(capacityLeft, baseShare);
          q.allocated += grant;
          remaining -= grant;
        }
      }

      const collected: T[] = [];
      for (const q of queues) {
        collected.push(...q.ordered.slice(0, q.allocated));
      }
      selected = randomizeOrder ? shuffleList(collected, rng) : collected;
    }
  }

  let unseenPicked = 0;
  let mistakesPicked = 0;
  let seenPicked = 0;
  for (const item of selected) {
    const signal = getSignal(item.id);
    if (!signal.seen) {
      unseenPicked += 1;
    } else {
      seenPicked += 1;
    }
    if (signal.mistakeUrgency > 0) {
      mistakesPicked += 1;
    }
  }

  return {
    selected,
    counts: {
      eligible: eligible.length,
      unseenPicked,
      mistakesPicked,
      seenPicked,
    },
  };
}

/**
 * Computes question coverage (`reviewed`, `unseen`, `percentage`, `mistakesInScope`)
 * strictly from exact eligible candidate IDs when available (e.g., cached or filtered),
 * automatically ignoring deleted questions.
 */
export function computeExactPoolCoverage(
  eligibleCandidates: readonly RotationCandidate[],
  context: RotationHistoryContext
): PoolCoverageSummary {
  const getSignal = buildSignalLookup(context);
  const uniqueIds = new Set<string>();
  let reviewed = 0;
  let mistakesInScope = 0;

  for (const item of eligibleCandidates) {
    if (!item?.id || uniqueIds.has(item.id)) continue;
    uniqueIds.add(item.id);
    const signal = getSignal(item.id);
    if (signal.seen) reviewed += 1;
    if (signal.mistakeUrgency > 0) mistakesInScope += 1;
  }

  const total = uniqueIds.size;
  const unseen = Math.max(0, total - reviewed);
  const percentage = total > 0 ? Math.round((reviewed / total) * 100) : 0;

  return { total, reviewed, unseen, percentage, mistakesInScope };
}

/**
 * Computes zero-egress coverage estimate from catalog topic counts + cached topic
 * IDs (where available) + user-scoped local `questionHistory` and `mistakes`.
 * Clamps per-topic counts safely so deleted questions never inflate coverage above 100%.
 */
export function computeCatalogPoolCoverage(params: {
  topicIds: readonly string[];
  questionCountByTopic: ReadonlyMap<string, number>;
  cachedIdsByTopic?: ReadonlyMap<string, ReadonlySet<string>>;
  questionHistory: Record<string, QuestionAnswerHistoryEntry>;
  mistakes: readonly MistakeEntry[];
}): PoolCoverageSummary {
  const {
    topicIds,
    questionCountByTopic,
    cachedIdsByTopic,
    questionHistory,
    mistakes,
  } = params;
  const getSignal = buildSignalLookup({ questionHistory, mistakes });

  // Index local answered & mistake IDs by topic once (O(history + mistakes))
  const answeredIdsByTopic = new Map<string, Set<string>>();
  const mistakeIdsByTopic = new Map<string, Set<string>>();

  for (const [qId, entry] of Object.entries(questionHistory)) {
    if (!entry.topicId || entry.attempts <= 0) continue;
    let set = answeredIdsByTopic.get(entry.topicId);
    if (!set) {
      set = new Set<string>();
      answeredIdsByTopic.set(entry.topicId, set);
    }
    set.add(qId);

    if (
      entry.lastOutcome === "incorrect" ||
      entry.incorrectCount > entry.correctCount
    ) {
      let mSet = mistakeIdsByTopic.get(entry.topicId);
      if (!mSet) {
        mSet = new Set<string>();
        mistakeIdsByTopic.set(entry.topicId, mSet);
      }
      mSet.add(qId);
    }
  }

  for (const m of mistakes) {
    if (!m.topicId || !m.questionId) continue;
    let aSet = answeredIdsByTopic.get(m.topicId);
    if (!aSet) {
      aSet = new Set<string>();
      answeredIdsByTopic.set(m.topicId, aSet);
    }
    aSet.add(m.questionId);

    let mSet = mistakeIdsByTopic.get(m.topicId);
    if (!mSet) {
      mSet = new Set<string>();
      mistakeIdsByTopic.set(m.topicId, mSet);
    }
    mSet.add(m.questionId);
  }

  let total = 0;
  let reviewed = 0;
  let mistakesInScope = 0;

  for (const tid of new Set(topicIds)) {
    const topicTotal = Math.max(0, questionCountByTopic.get(tid) ?? 0);
    total += topicTotal;
    if (topicTotal === 0) continue;

    const cachedIds = cachedIdsByTopic?.get(tid);
    if (cachedIds && cachedIds.size === topicTotal) {
      let exactReviewed = 0;
      let exactMistakes = 0;
      for (const id of cachedIds) {
        const sig = getSignal(id);
        if (sig.seen) exactReviewed += 1;
        if (sig.mistakeUrgency > 0) exactMistakes += 1;
      }
      reviewed += exactReviewed;
      mistakesInScope += exactMistakes;
    } else {
      const localReviewed = answeredIdsByTopic.get(tid)?.size ?? 0;
      const localMistakes = mistakeIdsByTopic.get(tid)?.size ?? 0;
      reviewed += Math.min(topicTotal, localReviewed);
      mistakesInScope += Math.min(topicTotal, localMistakes);
    }
  }

  const unseen = Math.max(0, total - reviewed);
  const percentage = total > 0 ? Math.round((reviewed / total) * 100) : 0;

  return { total, reviewed, unseen, percentage, mistakesInScope };
}
