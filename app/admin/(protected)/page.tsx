import Link from "next/link";
import type { Metadata } from "next";
import {
  ArrowRight,
  BookOpen,
  FileText,
  HelpCircle,
  Layers,
  Plus,
} from "lucide-react";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = {
  title: "Admin Dashboard",
};

export default async function AdminDashboardPage() {
  const supabase = await createServerSupabaseClient();

  const [
    subjectsCountRes,
    topicsCountRes,
    reviewersPublishedRes,
    reviewersDraftRes,
    questionsPublishedRes,
    questionsDraftRes,
  ] = await Promise.all([
    supabase.from("subjects").select("id", { count: "exact", head: true }),
    supabase.from("topics").select("id", { count: "exact", head: true }),
    supabase
      .from("reviewers")
      .select("id", { count: "exact", head: true })
      .eq("is_published", true),
    supabase
      .from("reviewers")
      .select("id", { count: "exact", head: true })
      .eq("is_published", false),
    supabase
      .from("questions")
      .select("id", { count: "exact", head: true })
      .eq("is_published", true),
    supabase
      .from("questions")
      .select("id", { count: "exact", head: true })
      .eq("is_published", false),
  ]);

  const stats = [
    {
      label: "Subjects",
      value: subjectsCountRes.count ?? 0,
      meta: `${topicsCountRes.count ?? 0} topics`,
      href: "/admin/subjects",
      icon: BookOpen,
    },
    {
      label: "Reviewers",
      value: (reviewersPublishedRes.count ?? 0) + (reviewersDraftRes.count ?? 0),
      meta: `${reviewersPublishedRes.count ?? 0} published · ${reviewersDraftRes.count ?? 0} drafts`,
      href: "/admin/reviewers",
      icon: FileText,
    },
    {
      label: "Questions",
      value: (questionsPublishedRes.count ?? 0) + (questionsDraftRes.count ?? 0),
      meta: `${questionsPublishedRes.count ?? 0} published · ${questionsDraftRes.count ?? 0} drafts`,
      href: "/admin/questions",
      icon: HelpCircle,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[28px] sm:text-[34px] font-semibold tracking-tight text-foreground">
            Content Administration
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage subjects, topics, reviewer notes, and the centralized question bank.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm">
            <Link href="/admin/questions" prefetch={false}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add questions
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/reviewers" prefetch={false}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New reviewer
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Link key={stat.label} href={stat.href} prefetch={false} className="group block">
              <Card className="h-full transition-colors group-hover:border-border-strong">
                <CardContent className="flex items-start justify-between p-6">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">
                      {stat.label}
                    </p>
                    <p className="mt-2.5 text-[34px] font-semibold leading-none tabular-nums text-foreground">
                      {stat.value}
                    </p>
                    <p className="mt-2 text-xs text-subtle-foreground">{stat.meta}</p>
                  </div>
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-soft text-brand-text">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[
          {
            title: "Subjects & Topics",
            desc: "Organize curriculum hierarchy cleanly into subjects and focused topics.",
            href: "/admin/subjects",
            badge: "Structure",
          },
          {
            title: "Reviewer Notes",
            desc: "Author Markdown study guides with tables, lists, and publish controls.",
            href: "/admin/reviewers",
            badge: "Markdown",
          },
          {
            title: "Question Bank & Bulk Import",
            desc: "Manage all 6 question types and validate JSON/CSV imports before saving.",
            href: "/admin/questions",
            badge: "6 Types",
          },
        ].map((card) => (
          <Card key={card.title} className="flex flex-col justify-between">
            <CardHeader>
              <div className="mb-2 flex items-center justify-between">
                <Badge variant="brand">{card.badge}</Badge>
                <Layers className="h-4 w-4 text-subtle-foreground" aria-hidden="true" />
              </div>
              <CardTitle className="text-lg font-semibold">{card.title}</CardTitle>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {card.desc}
              </p>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline" className="w-full justify-between">
                <Link href={card.href} prefetch={false}>
                  Open manager
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
