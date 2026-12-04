"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import {
  DeleteIcon,
  WarningIcon,
  type FolionIconComponent,
} from "@/components/icons/folion-icons";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { useBackNavigationLayer } from "@/hooks/use-back-navigation-layer";
import { notifyFloatingLayerOpened } from "@/lib/ui/floating-dismiss";
import { playSound } from "@/lib/audio/sound-engine";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";
import { cn } from "@/lib/utils";

export type ConfirmTone = "destructive" | "warning" | "default";

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  loadingLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
  icon?: FolionIconComponent;
  /** Optional typed confirmation keyword (e.g. "DELETE") for exceptionally destructive operations */
  confirmKeyword?: string;
  confirmKeywordHint?: string;
  /** Async or sync confirmation handler. Throw or return an error string to keep the dialog open with inline feedback. */
  onConfirm: () => Promise<void | string | { ok: boolean; error?: string }> | void;
  /** Optional external pending flag if caller manages loading state directly */
  loading?: boolean;
}

const TONE_ICON_STYLES: Record<ConfirmTone, string> = {
  destructive: "text-destructive-text",
  warning: "text-highlight-text",
  default: "text-brand-text",
};

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  loadingLabel,
  cancelLabel = "Cancel",
  tone = "default",
  icon,
  confirmKeyword,
  confirmKeywordHint,
  onConfirm,
  loading: externalLoading = false,
}: ConfirmDialogProps) {
  const [internalLoading, setInternalLoading] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [typedValue, setTypedValue] = React.useState("");
  const cancelButtonRef = React.useRef<HTMLButtonElement>(null);
  const keywordInputRef = React.useRef<HTMLInputElement>(null);
  const executingRef = React.useRef(false);
  const dialogLayerId = React.useId();

  const isPending = internalLoading || externalLoading;
  const isDestructive = tone === "destructive";
  const Icon = icon ?? (isDestructive ? DeleteIcon : WarningIcon);

  const keywordMatches =
    !confirmKeyword || typedValue.trim() === confirmKeyword;

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      // Prevent accidental dismissal while a critical operation is pending
      if (isPending && !nextOpen) return;
      if (!nextOpen) {
        setErrorMessage(null);
        setTypedValue("");
      }
      onOpenChange(nextOpen);
    },
    [isPending, onOpenChange]
  );

  React.useEffect(() => {
    if (open) {
      notifyFloatingLayerOpened(dialogLayerId);
      if (isDestructive) {
        playSound("warning", {
          dedupeKey: `confirm-destructive:${dialogLayerId}`,
          dedupeWindowMs: 400,
        });
      }
    }
  }, [open, dialogLayerId, isDestructive]);

  useBackNavigationLayer(open, () => {
    if (isPending) return "stay";
    handleOpenChange(false);
    return "close";
  });

  const handleConfirmClick = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (isPending || executingRef.current || !keywordMatches) return;

    executingRef.current = true;
    setInternalLoading(true);
    setErrorMessage(null);

    try {
      const outcome = await onConfirm();

      if (typeof outcome === "string" && outcome.trim()) {
        playSound("error");
        setErrorMessage(getFriendlyErrorMessage(outcome));
        return;
      }

      if (
        outcome &&
        typeof outcome === "object" &&
        "ok" in outcome &&
        outcome.ok === false
      ) {
        playSound("error");
        setErrorMessage(
          getFriendlyErrorMessage(
            outcome.error,
            "Unable to complete this action. Please try again."
          )
        );
        return;
      }

      setTypedValue("");
      setErrorMessage(null);
      onOpenChange(false);
    } catch (err) {
      playSound("error");
      setErrorMessage(
        getFriendlyErrorMessage(
          err,
          "Unable to complete this action. Please check your connection and try again."
        )
      );
    } finally {
      executingRef.current = false;
      setInternalLoading(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent
        onEscapeKeyDown={(event) => {
          if (isPending) event.preventDefault();
        }}
        onOpenAutoFocus={(event) => {
          // Default focus to the safer Cancel action for destructive dialogs,
          // or the typed-confirmation input when explicit typing is required.
          if (confirmKeyword && keywordInputRef.current) {
            event.preventDefault();
            keywordInputRef.current.focus();
          } else if (isDestructive && cancelButtonRef.current) {
            event.preventDefault();
            cancelButtonRef.current.focus();
          }
        }}
        className="max-w-[440px]"
      >
        <AlertDialogHeader className="gap-2.5">
          <Icon
            className={cn("h-8 w-8", TONE_ICON_STYLES[tone])}
            aria-hidden="true"
          />
          <div className="space-y-1.5">
            <AlertDialogTitle className="text-[19px] font-semibold tracking-tight text-foreground">
              {title}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm leading-relaxed text-muted-foreground">
              {description}
            </AlertDialogDescription>
          </div>
        </AlertDialogHeader>

        {confirmKeyword ? (
          <div className="space-y-2 pt-1">
            <label
              htmlFor="confirm-dialog-keyword"
              className="block text-xs font-medium text-muted-foreground"
            >
              {confirmKeywordHint ?? (
                <>
                  Type{" "}
                  <code className="rounded-md bg-surface-subtle px-1.5 py-0.5 font-semibold text-foreground border border-border">
                    {confirmKeyword}
                  </code>{" "}
                  to confirm:
                </>
              )}
            </label>
            <Input
              ref={keywordInputRef}
              id="confirm-dialog-keyword"
              value={typedValue}
              onChange={(e) => setTypedValue(e.target.value)}
              placeholder={confirmKeyword}
              autoComplete="off"
              disabled={isPending}
            />
          </div>
        ) : null}

        {errorMessage ? (
          <div
            role="alert"
            className="rounded-[14px] border border-destructive/30 bg-destructive-soft px-3.5 py-2.5 text-sm text-destructive-text"
          >
            {errorMessage}
          </div>
        ) : null}

        <AlertDialogFooter>
          <AlertDialogCancel ref={cancelButtonRef} disabled={isPending}>
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction
            destructive={isDestructive}
            onClick={(e) => void handleConfirmClick(e)}
            disabled={isPending || !keywordMatches}
            aria-busy={isPending || undefined}
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>{loadingLabel ?? "Processing..."}</span>
              </>
            ) : (
              confirmLabel
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
