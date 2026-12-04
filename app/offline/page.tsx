"use client";

import * as React from "react";
import { RefreshCw } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-mark";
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
    <main className="flex min-h-[100dvh] items-center justify-center bg-background px-5 py-10 text-foreground">
      <section
        aria-labelledby="offline-heading"
        className="w-full max-w-[400px] rounded-[24px] border border-border bg-card p-7 text-center shadow-sm"
      >
        <div className="mx-auto mb-4 flex justify-center">
          <BrandMark size="lg" />
        </div>

        <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-highlight-soft px-3 py-1 text-xs font-semibold text-highlight-text">
          <OfflineIcon className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Offline</span>
        </div>

        <h1
          id="offline-heading"
          className="text-xl font-semibold tracking-tight text-foreground"
        >
          You&apos;re currently offline
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Check your internet connection to open cloud-synced pages. Locally
          saved drafts and study progress on this device remain safe and will
          reconnect automatically once you&apos;re back online.
        </p>

        <Button
          type="button"
          onClick={handleRetry}
          disabled={retrying}
          loading={retrying}
          loadingText="Reconnecting..."
          className="mt-6 h-11 w-full rounded-full"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Try again
        </Button>
      </section>
    </main>
  );
}
