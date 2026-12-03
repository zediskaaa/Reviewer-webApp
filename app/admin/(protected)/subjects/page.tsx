import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { SubjectsManager } from "@/components/admin/subjects-manager";
import type { SubjectRow, TopicRow } from "@/types/database";

export const metadata: Metadata = {
  title: "Admin · Subjects & Topics",
};

export default async function AdminSubjectsPage() {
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

  return (
    <SubjectsManager
      initialSubjects={(subjectsRes.data ?? []) as SubjectRow[]}
      initialTopics={(topicsRes.data ?? []) as TopicRow[]}
    />
  );
}
