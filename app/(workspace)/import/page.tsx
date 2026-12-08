import * as React from "react";
import type { Metadata } from "next";
import { UniversalImportStudio } from "@/components/import/universal-import-studio";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Smart Import",
};

export default function SmartImportPage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-10 w-48" />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Skeleton className="h-11 rounded-[14px]" />
            <Skeleton className="h-11 rounded-[14px]" />
            <Skeleton className="h-11 rounded-[14px]" />
            <Skeleton className="h-11 rounded-[14px]" />
          </div>
          <Skeleton className="h-72 rounded-[22px]" />
        </div>
      }
    >
      <UniversalImportStudio />
    </React.Suspense>
  );
}
