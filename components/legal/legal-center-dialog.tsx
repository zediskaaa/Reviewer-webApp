"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { LegalCenterView } from "@/components/legal/legal-center";
import { useBackNavigationLayer } from "@/hooks/use-back-navigation-layer";
import { notifyFloatingLayerOpened } from "@/lib/ui/floating-dismiss";
import { LEGAL_DOCUMENTS, type LegalDocId } from "@/lib/legal/policies";

interface LegalCenterDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialDoc?: LegalDocId;
}

export function LegalCenterDialog({
  open,
  onOpenChange,
  initialDoc = "terms",
}: LegalCenterDialogProps) {
  const [overrideDoc, setOverrideDoc] = React.useState<LegalDocId | null>(null);
  const legalLayerId = React.useId();
  const activeDoc = overrideDoc ?? initialDoc;

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        setOverrideDoc(null);
      }
      onOpenChange(nextOpen);
    },
    [onOpenChange]
  );

  React.useEffect(() => {
    if (open) {
      notifyFloatingLayerOpened(legalLayerId);
    }
  }, [open, legalLayerId]);

  useBackNavigationLayer(open, () => {
    handleOpenChange(false);
    return "close";
  });

  const currentTitle = LEGAL_DOCUMENTS[activeDoc].title;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={handleOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="folio-overlay fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="folio-dialog fixed inset-0 z-50 m-auto flex h-[min(90dvh,760px)] w-[calc(100vw-2rem)] max-w-none overflow-hidden rounded-[22px] border border-border bg-card text-card-foreground shadow-2xl focus:outline-none sm:h-[min(86dvh,740px)] sm:w-[calc(100vw-2.5rem)] sm:max-w-[860px] sm:rounded-[24px]"
        >
          <DialogPrimitive.Title className="sr-only">
            {currentTitle} — folionz Legal Center
          </DialogPrimitive.Title>
          <LegalCenterView
            activeDoc={activeDoc}
            onChangeDoc={setOverrideDoc}
            mode="dialog"
            onClose={() => handleOpenChange(false)}
          />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
