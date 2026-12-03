import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ReviewersManager } from "@/components/admin/reviewers-manager";
import type { ReviewerSummaryRow, SubjectRow, TopicRow } from "@/types/database";

export const metadata: Metadata = {
  title: "Admin · Reviewers",
};

export default async function AdminReviewersPage() {
  const supabase = await createServerSupabaseClient();

  // Select compact summary columns only — reviewer `content` is loaded on demand when editing
  const [subjectsRes, topicsRes, reviewersRes] = await Promise.all([
    supabase
      .from("subjects")
      .select("id, name, description, created_at, updated_at")
      .order("name", { ascending: true }),
    supabase
      .from("topics")
      .select("id, subject_id, name, description, created_at, updated_at")
      .order("name", { ascending: true }),
    supabase
      .from("reviewers")
      .select("id, topic_id, title, is_published, created_at, updated_at")
      .order("updated_at", { ascending: false }),
  ]);

  return (
    <ReviewersManager
      subjects={(subjectsRes.data ?? []) as SubjectRow[]}
      topics={(topicsRes.data ?? []) as TopicRow[]}
      reviewers={(reviewersRes.data ?? []) as ReviewerSummaryRow[]}
    />
  );
}
