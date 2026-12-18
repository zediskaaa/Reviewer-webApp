import { History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Offers to restore an unsaved local draft. On phones the two buttons share
 * the full width under the message; from `sm` up they sit on its right.
 */
export function DraftRecoveryBanner({
  savedAt,
  onRestore,
  onDismiss,
  className,
}: {
  savedAt: number | string;
  onRestore: () => void;
  onDismiss: () => void;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-2xl border border-brand/30 bg-brand-soft/40 px-3.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between sm:py-2.5",
        className
      )}
    >
      <span className="flex items-center justify-center gap-2 text-foreground sm:justify-start">
        <History className="h-4 w-4 shrink-0 text-brand-text" aria-hidden="true" />
        <span>
          Unsaved local draft found from{" "}
          {new Date(savedAt).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
          .
        </span>
      </span>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center">
        <Button
          type="button"
          size="sm"
          className="h-11 w-full text-xs sm:h-8 sm:w-auto"
          onClick={onRestore}
        >
          Restore draft
        </Button>
        <Button
          type="button"
          variant="cancel"
          size="sm"
          className="h-11 w-full text-xs sm:h-8 sm:w-auto"
          onClick={onDismiss}
        >
          Dismiss
        </Button>
      </div>
    </div>
  );
}
