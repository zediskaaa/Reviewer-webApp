import type { Metadata } from "next";
import { Suspense } from "react";
import { MemorizeWorkspace } from "@/components/memorize/memorize-workspace";

export const metadata: Metadata = {
  title: "Memorize",
};

export default function MemorizePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-4xl space-y-4">
          <div className="folio-skeleton h-9 w-44 rounded-[12px]" />
          <div className="folio-skeleton h-24 w-full rounded-[24px]" />
          <div className="folio-skeleton h-48 w-full rounded-[24px]" />
        </div>
      }
    >
      <MemorizeWorkspace />
    </Suspense>
  );
}
