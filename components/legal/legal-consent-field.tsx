"use client";

import * as React from "react";
import { LegalCenterDialog } from "@/components/legal/legal-center-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import type { LegalDocId } from "@/lib/legal/policies";

interface LegalConsentFieldProps {
  id: string;
  /** Start of the sentence, e.g. "By creating an account". */
  lead: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  error?: string;
}

const LINK_CLASS =
  "font-medium text-brand-text hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm";

/** Terms and Privacy checkbox, shown wherever someone sets up an account. */
export function LegalConsentField({
  id,
  lead,
  checked,
  onCheckedChange,
  disabled = false,
  error,
}: LegalConsentFieldProps) {
  const [legalOpen, setLegalOpen] = React.useState(false);
  const [legalDoc, setLegalDoc] = React.useState<LegalDocId>("terms");
  const errorId = `${id}-error`;

  const openLegal = (doc: LegalDocId) => (event: React.MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setLegalDoc(doc);
    setLegalOpen(true);
  };

  return (
    <div className="space-y-1.5 pt-0.5">
      <div className="flex items-start gap-2.5">
        <Checkbox
          id={id}
          checked={checked}
          onCheckedChange={(next) => onCheckedChange(next === true)}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          className="mt-0.5"
        />
        <label
          htmlFor={id}
          className="text-xs leading-relaxed text-muted-foreground select-none cursor-pointer"
        >
          {lead}, you agree to our{" "}
          <a href="/terms" onClick={openLegal("terms")} className={LINK_CLASS}>
            Terms and Conditions
          </a>{" "}
          and acknowledge our{" "}
          <a
            href="/privacy"
            onClick={openLegal("privacy")}
            className={LINK_CLASS}
          >
            Privacy Policy
          </a>
          .
        </label>
      </div>
      {error ? (
        <p id={errorId} className="pl-7 text-xs text-destructive-text">
          {error}
        </p>
      ) : null}
      <LegalCenterDialog
        open={legalOpen}
        onOpenChange={setLegalOpen}
        initialDoc={legalDoc}
      />
    </div>
  );
}
