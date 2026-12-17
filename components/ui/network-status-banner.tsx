"use client";

import * as React from "react";
import { WifiOff } from "lucide-react";
import { notifyInfo } from "@/lib/ui/toast";
import { useOnlineStatus } from "@/hooks/use-online-status";

export function NetworkStatusBanner() {
  const isOnline = useOnlineStatus();
  const wasOfflineRef = React.useRef(false);

  // Offline is read-only: `html[data-offline]` hides every control marked
  // `data-requires-online` (add, edit, delete, Smart Import). See globals.css.
  React.useEffect(() => {
    document.documentElement.toggleAttribute("data-offline", !isOnline);
  }, [isOnline]);

  React.useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
    } else if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      notifyInfo("Back online", {
        description: "Your connection has been restored.",
        id: "network-restored",
      });
    }
  }, [isOnline]);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="folio-page-gutter-x border-b border-highlight/30 bg-highlight-soft py-2 text-xs font-medium text-highlight-text"
    >
      <div className="mx-auto flex max-w-[1320px] items-center justify-center gap-2 text-center">
        <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          You&apos;re offline. Your downloaded reviewers, quizzes, flashcards and Memorize still work. Adding and editing need a connection.
        </span>
      </div>
    </div>
  );
}
