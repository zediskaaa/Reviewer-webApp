"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { OfflineIcon } from "@/components/icons/folion-icons";

export default function OfflinePage() {
  const [retrying, setRetrying] = React.useState(false);

  const handleRetry = React.useCallback(() => {
    setRetrying(true);
    window.location.replace("/");
  }, []);

  React.useEffect(() => {
    const onOnline = () => {
      window.location.replace("/");
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  return (
    <main className="folio-page-gutter-x flex min-h-[100dvh] items-center justify-center bg-background pt-[calc(2.5rem+var(--folion-safe-top))] pb-[calc(2.5rem+var(--folion-safe-bottom))] text-foreground">
      <section
        aria-labelledby="offline-heading"
        className="w-full max-w-[440px]"
      >
        <div className="folio-label mb-4 inline-flex items-center gap-2">
          <OfflineIcon className="h-3.5 w-3.5" aria-hidden="true" />
          <span>No internet connection</span>
        </div>

        <h1
          id="offline-heading"
          className="font-editorial text-[34px] sm:text-[44px] font-normal leading-[1.05] tracking-[-0.015em] text-foreground"
        >
          This page isn&apos;t saved yet
        </h1>

        <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
          It opens once you&apos;re back online. Your downloaded reviewers,
          flashcards, and quizzes still work offline from Home.
        </p>

        <Button
          type="button"
          onClick={handleRetry}
          disabled={retrying}
          loading={retrying}
          loadingText="Opening..."
          className="folio-cta mt-7"
        >
          Back to Home
        </Button>
      </section>
    </main>
  );
}
