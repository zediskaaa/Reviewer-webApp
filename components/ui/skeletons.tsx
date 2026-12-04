import * as React from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function OverviewBentoSkeleton() {
  return (
    <div
      className="flex flex-col gap-4 md:gap-5 lg:gap-6"
      role="status"
      aria-label="Loading workspace overview"
    >
      <div className="flex items-center justify-between gap-3 sm:items-end">
        <div className="space-y-2">
          <Skeleton className="h-7 sm:h-9 w-28 sm:w-36" />
          <Skeleton className="hidden sm:block h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-10 w-10 sm:w-28 rounded-full" />
      </div>

      {/* Row 1: Unified compact 3-column statistics strip */}
      <Card className="overflow-hidden">
        <div className="grid grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className={`relative flex min-h-[100px] flex-col items-center justify-center gap-2 px-2 py-4 md:min-h-[92px] md:flex-row md:justify-between md:px-6 md:py-5${
                i > 0
                  ? " before:pointer-events-none before:absolute before:left-0 before:top-1/2 before:h-10 md:before:h-11 before:w-px before:-translate-y-1/2 before:bg-border/90"
                  : ""
              }`}
            >
              <Skeleton className="h-4 w-4 rounded-md md:hidden" />
              <div className="flex flex-col items-center gap-1.5 md:items-start">
                <Skeleton className="hidden md:block h-3.5 w-16" />
                <Skeleton className="h-7 w-9 md:h-8 md:w-12" />
                <Skeleton className="h-3 w-14 md:hidden" />
              </div>
              <Skeleton className="hidden md:block h-10 w-10 rounded-2xl" />
            </div>
          ))}
        </div>
      </Card>

      {/* Row 2: Continue reviewing + Mistakes/Bookmarks */}
      <div className="grid grid-cols-1 gap-4 md:gap-5 lg:grid-cols-12 lg:gap-6">
        <Card className="lg:col-span-7">
          <CardHeader className="pb-3">
            <Skeleton className="h-6 w-40" />
          </CardHeader>
          <CardContent className="space-y-4">
            <Skeleton className="h-24 w-full rounded-[18px]" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Skeleton className="h-[74px] w-full rounded-[18px]" />
              <Skeleton className="h-[74px] w-full rounded-[18px]" />
            </div>
          </CardContent>
        </Card>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:gap-5 lg:col-span-5 lg:grid-cols-1 lg:gap-6">
          <Skeleton className="h-[104px] w-full rounded-[22px]" />
          <Skeleton className="h-[104px] w-full rounded-[22px]" />
        </div>
      </div>

      {/* Row 3: Subject overview + Recently opened */}
      <div className="grid grid-cols-1 gap-4 md:gap-5 lg:grid-cols-12 lg:gap-6">
        <Card className="lg:col-span-7">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-4">
            <Skeleton className="h-6 w-36" />
            <Skeleton className="h-8 w-28 rounded-full" />
          </CardHeader>
          <CardContent className="space-y-2.5">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[68px] w-full rounded-[16px]" />
            ))}
          </CardContent>
        </Card>
        <Card className="lg:col-span-5">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-4">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-8 w-20 rounded-full" />
          </CardHeader>
          <CardContent className="space-y-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[62px] w-full rounded-[16px]" />
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function SubjectGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div
      className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5 xl:grid-cols-3 lg:gap-6"
      role="status"
      aria-label="Loading subjects"
    >
      {Array.from({ length: count }).map((_, i) => (
        <Card key={i}>
          <CardHeader className="pb-3 space-y-3">
            <div className="flex items-center justify-between">
              <Skeleton className="h-10 w-10 rounded-2xl" />
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-full" />
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-1.5">
              <Skeleton className="h-6 w-20 rounded-full" />
              <Skeleton className="h-6 w-24 rounded-full" />
            </div>
            <div className="flex items-center justify-between border-t border-border pt-4">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-8 w-16 rounded-full" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function SubjectDetailSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading subject details">
      <Skeleton className="h-5 w-44" />
      <Card>
        <CardContent className="space-y-3 p-6">
          <Skeleton className="h-8 w-64 max-w-full" />
          <Skeleton className="h-4 w-96 max-w-full" />
          <div className="flex gap-2 pt-1">
            <Skeleton className="h-6 w-20 rounded-full" />
            <Skeleton className="h-6 w-24 rounded-full" />
            <Skeleton className="h-6 w-24 rounded-full" />
          </div>
        </CardContent>
      </Card>
      <div className="space-y-4">
        {[0, 1].map((i) => (
          <Card key={i}>
            <CardHeader className="space-y-2">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-72 max-w-full" />
            </CardHeader>
            <CardContent className="space-y-2">
              <Skeleton className="h-14 w-full rounded-[16px]" />
              <Skeleton className="h-14 w-full rounded-[16px]" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function ReviewerGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div
      className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5 lg:gap-6"
      role="status"
      aria-label="Loading reviewers"
    >
      {Array.from({ length: count }).map((_, i) => (
        <Card key={i}>
          <CardContent className="space-y-4 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1.5">
                <Skeleton className="h-5 w-20 rounded-full" />
                <Skeleton className="h-5 w-24 rounded-full" />
              </div>
              <Skeleton className="h-8 w-20 rounded-full" />
            </div>
            <Skeleton className="h-6 w-4/5" />
            <div className="flex items-center justify-between border-t border-border pt-3.5">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-8 w-24 rounded-full" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function ReviewerDetailSkeleton() {
  return (
    <div
      className="mx-auto max-w-[1160px] space-y-5"
      role="status"
      aria-label="Loading reviewer notes"
    >
      <Skeleton className="h-5 w-48" />
      <Card>
        <CardContent className="space-y-4 p-5 sm:p-6">
          <div className="flex gap-2">
            <Skeleton className="h-5 w-24 rounded-full" />
            <Skeleton className="h-5 w-28 rounded-full" />
          </div>
          <Skeleton className="h-9 w-2/3" />
          <Skeleton className="h-4 w-48" />
          <div className="border-t border-border pt-4">
            <Skeleton className="h-9 w-72 max-w-full rounded-full" />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="mx-auto max-w-[68ch] space-y-4 px-5 py-8 sm:px-10">
          <Skeleton className="h-7 w-1/2" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-28 w-full rounded-[16px]" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
        </CardContent>
      </Card>
    </div>
  );
}

export function QuestionBankSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading questions">
      {Array.from({ length: count }).map((_, i) => (
        <Card key={i}>
          <CardContent className="space-y-3 p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Skeleton className="h-6 w-6 rounded-full" />
                <Skeleton className="h-5 w-28 rounded-full" />
              </div>
              <div className="flex gap-1.5">
                <Skeleton className="h-8 w-20 rounded-full" />
                <Skeleton className="h-8 w-16 rounded-full" />
              </div>
            </div>
            <Skeleton className="h-5 w-11/12" />
            <Skeleton className="h-10 w-full rounded-[12px]" />
            <Skeleton className="h-3.5 w-2/3" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function QuizSetupSkeleton() {
  return (
    <div
      className="mx-auto flex w-full max-w-[1040px] flex-col gap-4 md:gap-5 lg:gap-6"
      role="status"
      aria-label="Loading practice quiz setup"
    >
      <div className="space-y-2">
        <Skeleton className="h-9 w-44" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid grid-cols-1 gap-4 md:gap-5 lg:grid-cols-12 lg:gap-6 items-start">
        <Card className="lg:col-span-8">
          <CardHeader className="pb-4">
            <Skeleton className="h-6 w-32" />
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Skeleton className="h-24 rounded-[18px]" />
              <Skeleton className="h-24 rounded-[18px]" />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Skeleton className="h-10 rounded-[12px]" />
              <Skeleton className="h-10 rounded-[12px]" />
            </div>
            <div className="flex flex-wrap gap-2">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-9 w-28 rounded-full" />
              ))}
            </div>
            <div className="flex items-center justify-between border-t border-border pt-5">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-11 w-40 rounded-full" />
            </div>
          </CardContent>
        </Card>
        <Card className="lg:col-span-4">
          <CardHeader className="pb-3">
            <Skeleton className="h-5 w-32" />
          </CardHeader>
          <CardContent className="space-y-2.5">
            <Skeleton className="h-16 rounded-[16px]" />
            <Skeleton className="h-16 rounded-[16px]" />
            <Skeleton className="h-16 rounded-[16px]" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function FlashcardStageSkeleton() {
  return (
    <Card role="status" aria-label="Loading flashcards">
      <CardContent className="p-0">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5 sm:px-6">
          <div className="flex gap-2">
            <Skeleton className="h-5 w-28 rounded-full" />
            <Skeleton className="h-5 w-24 rounded-full" />
          </div>
          <Skeleton className="h-9 w-9 rounded-full" />
        </div>
        <div className="flex min-h-[340px] sm:min-h-[380px] flex-col items-center justify-center gap-4 px-6 py-10">
          <Skeleton className="h-7 w-3/4 max-w-lg" />
          <Skeleton className="h-5 w-1/2 max-w-md" />
          <Skeleton className="mt-6 h-8 w-52 rounded-full" />
        </div>
      </CardContent>
    </Card>
  );
}

export function AdminOverviewSkeleton() {
  return (
    <div
      className="flex flex-col gap-4 md:gap-5 lg:gap-6"
      role="status"
      aria-label="Loading administration overview"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between md:gap-4">
        <div className="space-y-2">
          <Skeleton className="h-9 w-52" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-11 w-full sm:h-10 sm:w-32 rounded-full" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:gap-5 lg:grid-cols-4 lg:gap-6">
        {[0, 1, 2, 3].map((i) => (
          <Card key={i}>
            <CardContent className="flex items-start justify-between p-6">
              <div className="space-y-3">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-9 w-14" />
                <Skeleton className="h-3.5 w-32" />
              </div>
              <Skeleton className="h-11 w-11 rounded-2xl" />
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5 lg:gap-6">
        <Skeleton className="h-48 rounded-[22px]" />
        <Skeleton className="h-48 rounded-[22px]" />
      </div>
    </div>
  );
}

export function AdminUsersTableSkeleton() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Loading user accounts"
    >
      <Skeleton className="h-16 w-full rounded-[22px]" />
      <Card>
        <CardContent className="divide-y divide-border p-0">
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="flex items-center justify-between gap-4 px-5 py-4"
            >
              <div className="space-y-2 flex-1">
                <Skeleton className="h-4 w-56 max-w-full" />
                <Skeleton className="h-3 w-32" />
              </div>
              <Skeleton className="h-6 w-20 rounded-full" />
              <div className="hidden sm:flex gap-2">
                <Skeleton className="h-9 w-24 rounded-full" />
                <Skeleton className="h-9 w-20 rounded-full" />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
