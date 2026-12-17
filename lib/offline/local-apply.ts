/**
 * Applies an offline edit to the copies saved on this device (IndexedDB), so
 * the app shows the change right away while it waits in the outbox.
 */
import {
  deleteCachedReviewer,
  getAllCachedQuestionBanks,
  deleteCachedTopicQuestions,
  getCachedCatalog,
  getCachedReviewer,
  getCachedTopicQuestions,
  setCachedCatalog,
  setCachedReviewer,
  setCachedTopicQuestions,
} from "@/lib/cache/indexed-db";
import { parseStudyItemRow } from "@/lib/validation/schemas";
import {
  QUESTION_TYPES,
  type CatalogSnapshot,
  type RawQuestionRow,
  type StudyItemRecord,
} from "@/types/database";
import type { OutboxKind } from "@/lib/offline/outbox";

type Catalog = CatalogSnapshot;

export interface SubjectData {
  name: string;
  description: string | null;
  color?: string | null;
  cover_image_id?: string | null;
  cover_position_x?: number;
  cover_position_y?: number;
}

export interface TopicData {
  subject_id: string;
  name: string;
  description: string | null;
}

export interface ReviewerData {
  topic_id: string;
  title: string;
  content: string;
  content_json: unknown;
  tags: string[];
}

export interface StudyItemData {
  topic_id: string;
  type: string;
  question: string;
  question_json?: unknown;
  choices: unknown;
  answer: unknown;
  explanation: string | null;
  explanation_json?: unknown;
  tags?: string[];
}

function nowIso(): string {
  return new Date().toISOString();
}

async function mutateCatalog(
  userId: string,
  mutate: (catalog: Catalog) => Catalog
): Promise<Catalog | null> {
  const catalog = await getCachedCatalog(userId);
  if (!catalog) return null;
  const next = mutate(structuredClone(catalog));
  next.totals = {
    ...next.totals,
    subjects: next.subjects.length,
    topics: next.topics.length,
    reviewers: next.reviewers.length,
    questions: next.questionStats.reduce((sum, s) => sum + Number(s.question_count || 0), 0),
    flashcards: next.questionStats.reduce(
      (sum, s) => sum + Number(s.flashcard_count ?? s.question_count ?? 0),
      0
    ),
  };
  // Keep the copy's freshness and version: the next online load replaces it.
  await setCachedCatalog(userId, next);
  return next;
}

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const index = list.findIndex((entry) => entry.id === item.id);
  if (index < 0) return [...list, item];
  const copy = [...list];
  copy[index] = item;
  return copy;
}

/** Removes a subject's or topic's saved content, so nothing orphaned is shown. */
async function dropTopicContent(userId: string, catalog: Catalog, topicIds: Set<string>) {
  for (const reviewer of catalog.reviewers) {
    if (topicIds.has(reviewer.topic_id)) await deleteCachedReviewer(userId, reviewer.id);
  }
  for (const topicId of topicIds) await deleteCachedTopicQuestions(userId, topicId);
}

export async function applyLocalSubject(
  userId: string,
  kind: OutboxKind,
  id: string,
  data?: SubjectData
): Promise<void> {
  const before = await getCachedCatalog(userId);
  if (kind === "delete" && before) {
    const topicIds = new Set(before.topics.filter((t) => t.subject_id === id).map((t) => t.id));
    await dropTopicContent(userId, before, topicIds);
  }
  await mutateCatalog(userId, (catalog) => {
    if (kind === "delete") {
      const topicIds = new Set(
        catalog.topics.filter((t) => t.subject_id === id).map((t) => t.id)
      );
      catalog.subjects = catalog.subjects.filter((s) => s.id !== id);
      catalog.topics = catalog.topics.filter((t) => t.subject_id !== id);
      catalog.reviewers = catalog.reviewers.filter((r) => !topicIds.has(r.topic_id));
      catalog.questionStats = catalog.questionStats.filter((s) => !topicIds.has(s.topic_id));
      return catalog;
    }
    if (!data) return catalog;
    const existing = catalog.subjects.find((s) => s.id === id);
    const time = nowIso();
    catalog.subjects = upsert(catalog.subjects, {
      ...(existing ?? {}),
      id,
      name: data.name,
      description: data.description,
      color: data.color ?? null,
      cover_image_id: data.cover_image_id ?? null,
      cover_position_x: data.cover_position_x ?? 50,
      cover_position_y: data.cover_position_y ?? 50,
      created_at: existing?.created_at ?? time,
      // An edit keeps the server's version until it syncs: it is the version
      // the edit is checked against.
      updated_at: existing?.updated_at ?? time,
    } as Catalog["subjects"][number]);
    return catalog;
  });
}

export async function applyLocalTopic(
  userId: string,
  kind: OutboxKind,
  id: string,
  data?: TopicData
): Promise<void> {
  const before = await getCachedCatalog(userId);
  if (kind === "delete" && before) {
    await dropTopicContent(userId, before, new Set([id]));
  }
  await mutateCatalog(userId, (catalog) => {
    if (kind === "delete") {
      catalog.topics = catalog.topics.filter((t) => t.id !== id);
      catalog.reviewers = catalog.reviewers.filter((r) => r.topic_id !== id);
      catalog.questionStats = catalog.questionStats.filter((s) => s.topic_id !== id);
      return catalog;
    }
    if (!data) return catalog;
    const existing = catalog.topics.find((t) => t.id === id);
    const time = nowIso();
    catalog.topics = upsert(catalog.topics, {
      ...(existing ?? {}),
      id,
      subject_id: data.subject_id,
      name: data.name,
      description: data.description,
      created_at: existing?.created_at ?? time,
      updated_at: existing?.updated_at ?? time,
    } as Catalog["topics"][number]);
    return catalog;
  });
}

export async function applyLocalReviewer(
  userId: string,
  kind: OutboxKind,
  id: string,
  data?: ReviewerData
): Promise<void> {
  if (kind === "delete") {
    await deleteCachedReviewer(userId, id);
    await mutateCatalog(userId, (catalog) => {
      catalog.reviewers = catalog.reviewers.filter((r) => r.id !== id);
      return catalog;
    });
    return;
  }
  if (!data) return;

  const cached = await getCachedReviewer(userId, id);
  const catalog = await getCachedCatalog(userId);
  const existing = catalog?.reviewers.find((r) => r.id === id);
  const time = nowIso();
  const createdAt = existing?.created_at ?? cached?.created_at ?? time;
  const version = existing?.updated_at ?? cached?.updated_at ?? time;

  await setCachedReviewer(userId, {
    id,
    topic_id: data.topic_id,
    title: data.title,
    content: data.content,
    content_json: (data.content_json ?? null) as never,
    tags: data.tags ?? [],
    created_at: createdAt,
    updated_at: version,
  });
  await mutateCatalog(userId, (next) => {
    next.reviewers = upsert(next.reviewers, {
      ...(existing ?? {}),
      id,
      topic_id: data.topic_id,
      title: data.title,
      tags: data.tags ?? [],
      created_at: createdAt,
      updated_at: version,
    } as Catalog["reviewers"][number]);
    return next;
  });
}

function recountTopic(
  catalog: Catalog,
  topicId: string,
  items: StudyItemRecord[] | null,
  delta: { quiz: number; all: number },
  time: string
): void {
  const stats = catalog.questionStats.filter((s) => s.topic_id !== topicId);
  const previous = catalog.questionStats.find((s) => s.topic_id === topicId);
  const quizTypes = QUESTION_TYPES as readonly string[];
  const questionCount = items
    ? items.filter((item) => quizTypes.includes(item.type)).length
    : Math.max(0, Number(previous?.question_count ?? 0) + delta.quiz);
  const allCount = items
    ? items.length
    : Math.max(0, Number(previous?.flashcard_count ?? previous?.question_count ?? 0) + delta.all);
  if (allCount > 0) {
    stats.push({
      topic_id: topicId,
      question_count: questionCount,
      flashcard_count: allCount,
      latest_updated_at: time,
    });
  }
  catalog.questionStats = stats;
}

/** Questions and flashcards (one table). `previousTopicId` covers moves. */
export async function applyLocalStudyItem(
  userId: string,
  kind: OutboxKind,
  id: string,
  data: StudyItemData | null,
  previousTopicId: string | null
): Promise<StudyItemRecord | null> {
  const time = nowIso();
  const quizTypes = QUESTION_TYPES as readonly string[];
  const touched = new Map<string, StudyItemRecord[] | null>();
  let record: StudyItemRecord | null = null;
  let removedType: string | null = null;

  // Remove from the topic it was in (delete, or moved to another topic).
  const fromTopic = previousTopicId ?? data?.topic_id ?? null;
  if (fromTopic && (kind === "delete" || (data && previousTopicId && previousTopicId !== data.topic_id))) {
    const bank = await getCachedTopicQuestions(userId, fromTopic);
    if (bank) {
      removedType = bank.questions.find((q) => q.id === id)?.type ?? null;
      const remaining = bank.questions.filter((q) => q.id !== id);
      await setCachedTopicQuestions(userId, fromTopic, remaining, time);
      touched.set(fromTopic, remaining);
    } else {
      touched.set(fromTopic, null);
    }
  }

  if (kind !== "delete" && data) {
    const bank = await getCachedTopicQuestions(userId, data.topic_id);
    const existing = bank?.questions.find((q) => q.id === id);
    const raw: RawQuestionRow = {
      id,
      user_id: userId,
      topic_id: data.topic_id,
      type: data.type,
      question: data.question,
      question_json: data.question_json ?? null,
      choices: data.choices,
      answer: data.answer,
      explanation: data.explanation,
      explanation_json: data.explanation_json ?? null,
      tags: data.tags ?? [],
      created_at: existing?.created_at ?? time,
      updated_at: existing?.updated_at ?? time,
    };
    record = parseStudyItemRow(raw);
    if (record) {
      // Every non-empty topic is downloaded for offline use, so a topic
      // without a saved bank was empty: this item starts it.
      const current = bank?.questions ?? [];
      const list = existing
        ? current.map((q) => (q.id === id ? record! : q))
        : [...current, record];
      await setCachedTopicQuestions(userId, data.topic_id, list, time);
      touched.set(data.topic_id, list);
    }
  }

  await mutateCatalog(userId, (catalog) => {
    for (const [topicId, items] of touched) {
      const isTarget = data?.topic_id === topicId && kind !== "delete";
      const wasNew = kind === "create" || (previousTopicId !== null && previousTopicId !== data?.topic_id);
      const type = isTarget ? data?.type : removedType ?? data?.type;
      const isQuiz = type ? quizTypes.includes(type) : false;
      const sign = isTarget ? (wasNew ? 1 : 0) : -1;
      recountTopic(catalog, topicId, items, { quiz: isQuiz ? sign : 0, all: sign }, time);
    }
    return catalog;
  });

  return record;
}

/**
 * Records the server's new version of an item on this device after a save, so
 * the next edit is checked against it (and is not mistaken for a clash).
 */
export async function setLocalVersion(
  userId: string,
  entity: "subject" | "topic" | "reviewer" | "question" | "flashcard",
  id: string,
  updatedAt: string,
  topicId?: string | null
): Promise<void> {
  try {
    if (entity === "subject" || entity === "topic" || entity === "reviewer") {
      const catalog = await getCachedCatalog(userId);
      const list =
        entity === "subject"
          ? catalog?.subjects
          : entity === "topic"
            ? catalog?.topics
            : catalog?.reviewers;
      if (list?.some((item) => item.id === id)) {
        await mutateCatalog(userId, (next) => {
          if (entity === "subject") {
            next.subjects = next.subjects.map((s) => (s.id === id ? { ...s, updated_at: updatedAt } : s));
          } else if (entity === "topic") {
            next.topics = next.topics.map((t) => (t.id === id ? { ...t, updated_at: updatedAt } : t));
          } else {
            next.reviewers = next.reviewers.map((r) =>
              r.id === id ? { ...r, updated_at: updatedAt } : r
            );
          }
          return next;
        });
      }
      if (entity === "reviewer") {
        const cached = await getCachedReviewer(userId, id);
        if (cached) await setCachedReviewer(userId, { ...cached, updated_at: updatedAt });
      }
      return;
    }

    const banks = topicId
      ? [await getCachedTopicQuestions(userId, topicId)]
      : await getAllCachedQuestionBanks(userId);
    for (const bank of banks) {
      if (!bank || !bank.questions.some((q) => q.id === id)) continue;
      const list = bank.questions.map((q) => (q.id === id ? { ...q, updated_at: updatedAt } : q));
      await setCachedTopicQuestions(userId, bank.topic_id, list, bank.latest_updated_at);
      return;
    }
  } catch {
    // Without it the next edit may ask for review once; nothing is lost.
  }
}
