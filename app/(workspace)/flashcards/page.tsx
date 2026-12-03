import * as React from "react";
import type { Metadata } from "next";
import { FlashcardStudio } from "@/components/flashcards/flashcard-studio";
import { Skeleton } from "@/components/ui/skeleton";
import { FlashcardStageSkeleton } from "@/components/ui/skeletons";

export const metadata: Metadata = {
  title: "Flashcards",
};

export default function FlashcardsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="mx-auto max-w-[860px] space-y-6">
          <Skeleton className="h-10 w-44" />
          <Skeleton className="h-16 rounded-[22px]" />
          <FlashcardStageSkeleton />
        </div>
      }
    >
      <FlashcardStudio />
    </React.Suspense>
  );
}
