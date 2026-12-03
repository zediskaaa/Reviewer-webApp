import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { QuestionsManager } from "@/components/admin/questions-manager";
import { isValidQuestionType, parseQuestionRow } from "@/lib/validation/schemas";
import type {
  QuestionRecord,
  RawQuestionRow,
  SubjectRow,
  TopicRow,
} from "@/types/database";

export const metadata: Metadata = {
  title: "Admin · Question Bank",
};

const PAGE_SIZE = 20;

interface AdminQuestionsPageProps {
  searchParams: Promise<{
    q?: string;
    subject?: string;
    topic?: string;
    type?: string;
    status?: string;
    page?: string;
  }>;
}

export default async function AdminQuestionsPage({
  searchParams,
}: AdminQuestionsPageProps) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const subject = sp.subject ?? "all";
  const topic = sp.topic ?? "all";
  const type = sp.type ?? "all";
  const status = sp.status ?? "all";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  const supabase = await createServerSupabaseClient();

  const [subjectsRes, topicsRes] = await Promise.all([
    supabase
      .from("subjects")
      .select("id, name, description, created_at, updated_at")
      .order("name", { ascending: true }),
    supabase
      .from("topics")
      .select("id, subject_id, name, description, created_at, updated_at")
      .order("name", { ascending: true }),
  ]);

  const subjects = (subjectsRes.data ?? []) as SubjectRow[];
  const topics = (topicsRes.data ?? []) as TopicRow[];

  let query = supabase
    .from("questions")
    .select(
      "id, topic_id, type, question, choices, answer, explanation, is_published, created_at, updated_at",
      { count: "exact" }
    )
    .order("updated_at", { ascending: false });

  if (topic !== "all") {
    query = query.eq("topic_id", topic);
  } else if (subject !== "all") {
    const subjectTopicIds = topics
      .filter((t) => t.subject_id === subject)
      .map((t) => t.id);
    if (subjectTopicIds.length > 0) {
      query = query.in("topic_id", subjectTopicIds);
    } else {
      return (
        <QuestionsManager
          subjects={subjects}
          topics={topics}
          questions={[]}
          totalCount={0}
          page={1}
          pageSize={PAGE_SIZE}
          initialFilters={{ q, subject, topic, type, status }}
        />
      );
    }
  }

  if (type !== "all" && isValidQuestionType(type)) {
    query = query.eq("type", type);
  }
  if (status === "published") {
    query = query.eq("is_published", true);
  } else if (status === "draft") {
    query = query.eq("is_published", false);
  }
  if (q) {
    query = query.ilike("question", `%${q}%`);
  }

  const from = (page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;
  const questionsRes = await query.range(from, to);

  const parsedQuestions: QuestionRecord[] = [];
  for (const row of (questionsRes.data ?? []) as RawQuestionRow[]) {
    const valid = parseQuestionRow(row);
    if (valid) parsedQuestions.push(valid);
  }

  return (
    <QuestionsManager
      subjects={subjects}
      topics={topics}
      questions={parsedQuestions}
      totalCount={questionsRes.count ?? parsedQuestions.length}
      page={page}
      pageSize={PAGE_SIZE}
      initialFilters={{ q, subject, topic, type, status }}
    />
  );
}
