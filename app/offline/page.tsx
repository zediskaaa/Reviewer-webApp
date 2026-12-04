"use client";

import * as React from "react";
import { RefreshCw } from "lucide-react";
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
        className="w-full max-w-[380px] rounded-[24px] border border-border bg-card px-6 py-8 text-center shadow-sm"
      >
        <div className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-text">
          <OfflineIcon className="h-3.5 w-3.5" aria-hidden="true" />
          <span>No internet connection</span>
        </div>

        <h1
          id="offline-heading"
          className="text-xl font-semibold tracking-tight text-foreground"
        >
          Unable to reach Folionz
        </h1>

        <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
          Check your Wi-Fi or mobile data connection. Your locally saved drafts
          and study progress remain safe on this device and will reconnect
          automatically once you&apos;re back online.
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
