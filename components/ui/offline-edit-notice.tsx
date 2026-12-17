"use client";

import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { cn } from "@/lib/utils";

/**
 * Shown at the top of an editor when the connection drops while it is open.
 * Editors cannot be opened offline (their buttons are hidden), and saving
 * waits for the connection.
 */
export function OfflineEditNotice({ className }: { className?: string }) {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className={cn(
        "flex shrink-0 items-start gap-2 rounded-[12px] border border-highlight/30 bg-highlight-soft px-3 py-2.5 text-xs font-medium text-highlight-text",
        className
      )}
    >
      <WifiOff className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        You went offline. Keep this open: your changes can be saved once
        you&apos;re back online.
      </span>
    </div>
  );
}
