import * as React from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function OverviewBentoSkeleton() {
  return (
    <div
      className="flex flex-col gap-8"
      role="status"
      aria-label="Loading workspace overview"
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.35fr_1fr]">
        <Skeleton className="h-[340px] rounded-[24px] lg:h-[440px]" />
        <div className="flex flex-col gap-4">
          <Skeleton className="min-h-[148px] flex-1 rounded-[24px]" />
          <Skeleton className="min-h-[148px] flex-1 rounded-[24px]" />
        </div>
      </div>
      <div className="pt-6">
        <Skeleton className="mb-4 h-9 w-40" />
        <HairlineRows count={3} />
      </div>
    </div>
  );
}

function HairlineRows({ count }: { count: number }) {
  return (
    <div className="divide-y divide-border border-y border-border">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="space-y-2.5 py-6">
          <Skeleton className="h-3.5 w-40 max-w-full" />
          <Skeleton className="h-7 w-3/5" />
          <Skeleton className="h-3.5 w-28" />
        </div>
      ))}
    </div>
  );
}

export function SubjectGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div
      className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:[&>*]:col-span-5 lg:[&>*:nth-child(4n+1)]:col-span-7 lg:[&>*:nth-child(4n)]:col-span-7"
      role="status"
      aria-label="Loading subjects"
    >
      {Array.from({ length: count }).map((_, i) => (
        <Card key={i}>
          <CardHeader className="pb-3 space-y-3">
            <div className="flex items-center justify-between">
              <Skeleton className="h-7 w-7 rounded-lg" />
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-full" />
          </CardHeader>
          <CardContent className="space-y-4">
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
    <div className="space-y-8" role="status" aria-label="Loading subject details">
      <div className="space-y-4">
        <Skeleton className="h-12 w-72 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <HairlineRows count={3} />
    </div>
  );
}

export function ReviewerGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div role="status" aria-label="Loading reviewers">
      <HairlineRows count={count} />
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
          <Skeleton className="h-28 w-full rounded-[12px]" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
        </CardContent>
      </Card>
    </div>
  );
}

export function QuestionBankSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div role="status" aria-label="Loading questions">
      <HairlineRows count={count} />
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
      <Skeleton className="h-9 w-44" />
      <div className="grid grid-cols-1 gap-4 md:gap-5 lg:grid-cols-12 lg:gap-6 items-start">
        <Card className="lg:col-span-8">
          <CardHeader className="pb-4">
            <Skeleton className="h-6 w-32" />
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Skeleton className="h-24 rounded-[24px]" />
              <Skeleton className="h-24 rounded-[24px]" />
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
            <Skeleton className="h-16 rounded-[12px]" />
            <Skeleton className="h-16 rounded-[12px]" />
            <Skeleton className="h-16 rounded-[12px]" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function FlashcardStageSkeleton() {
  return (
    <Card role="status" aria-label="Loading flashcards">
      <CardContent className="p-0 sm:p-0">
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
        <Skeleton className="h-9 w-52" />
        <Skeleton className="h-11 w-full sm:h-10 sm:w-32 rounded-full" />
      </div>
      <div className="space-y-3">
        <Skeleton className="h-11 w-full max-w-xl" />
        <Skeleton className="h-11 w-2/3 max-w-md" />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[1.35fr_1fr]">
        <Skeleton className="h-48 rounded-[24px]" />
        <Skeleton className="h-48 rounded-[24px]" />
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
      <Skeleton className="h-11 w-full max-w-md rounded-full" />
      <div className="divide-y divide-border border-y border-border">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center justify-between gap-4 py-5">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-56 max-w-full" />
              <Skeleton className="h-3 w-32" />
            </div>
            <Skeleton className="h-6 w-20 rounded-full" />
            <div className="hidden gap-2 md:flex">
              <Skeleton className="h-9 w-24 rounded-full" />
              <Skeleton className="h-9 w-20 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
