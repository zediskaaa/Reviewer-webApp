"use client";

import * as React from "react";
import { AlertTriangle, Check, Sparkles, Wrench } from "lucide-react";
import type { RichTextDoc } from "@/types/database";
import {
  REPAIR_ISSUE_LABELS,
  type ReviewerRepairPlan,
} from "@/lib/import/repair";
import { AdaptiveSheet } from "@/components/ui/adaptive-sheet";
import { ModalActionFooter } from "@/components/ui/modal-action-footer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface ReviewerRepairSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reviewerTitle: string;
  plan: ReviewerRepairPlan;
  applying?: boolean;
  onConfirmRepair: (repaired: {
    content: string;
    content_json: RichTextDoc | null;
    appliedCount: number;
  }) => Promise<void>;
}

export function ReviewerRepairSheet({
  open,
  onOpenChange,
  reviewerTitle,
  plan,
  applying = false,
  onConfirmRepair,
}: ReviewerRepairSheetProps) {
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(
    () => new Set(plan.changes.map((c) => c.id))
  );

  // Sync default selection cleanly whenever the sheet opens or the plan changes
  const planSignature = React.useMemo(
    () =>
      `${open ? "1" : "0"}|${plan.changes.map((c) => `${c.id}:${c.after.length}`).join("|")}`,
    [open, plan.changes]
  );
  const [appliedPlanKey, setAppliedPlanKey] = React.useState(planSignature);
  if (planSignature !== appliedPlanKey) {
    setAppliedPlanKey(planSignature);
    if (open) {
      setSelectedIds(new Set(plan.changes.map((c) => c.id)));
    }
  }

  const toggleId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedCount = selectedIds.size;
  const ambiguousCount = plan.changes.filter((c) => c.ambiguous).length;

  const handleApply = async () => {
    if (selectedCount === 0 || applying) return;
    const result = plan.applySelected(selectedIds);
    await onConfirmRepair(result);
  };

  return (
    <AdaptiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Repair reviewer structure"
      description={`Preview safe formatting cleanup for "${reviewerTitle}". No educational text or study progress is deleted.`}
      size="lg"
      footer={
        <ModalActionFooter>
          <Button
            type="button"
            variant="cancel"
            disabled={applying}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={selectedCount === 0}
            loading={applying}
            loadingText="Applying..."
            onClick={() => void handleApply()}
          >
            <Wrench className="h-4 w-4" aria-hidden="true" />
            Apply {selectedCount} {selectedCount === 1 ? "fix" : "fixes"}
          </Button>
        </ModalActionFooter>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-brand/25 bg-brand-soft/35 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-foreground">
            <Sparkles
              className="h-4 w-4 shrink-0 text-brand-text"
              aria-hidden="true"
            />
            <span>
              <strong>{plan.changes.length}</strong>{" "}
              {plan.changes.length === 1 ? "section" : "sections"} can be
              cleanly separated for Memorize.
              {ambiguousCount > 0
                ? ` Review ${ambiguousCount} labeled explanation ${
                    ambiguousCount === 1 ? "change" : "changes"
                  } below.`
                : ""}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                setSelectedIds(new Set(plan.changes.map((c) => c.id)))
              }
              className="font-medium text-brand-text hover:underline cursor-pointer"
            >
              Select all
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>

        <ul className="space-y-3">
          {plan.changes.map((change) => {
            const checked = selectedIds.has(change.id);
            return (
              <li
                key={change.id}
                className={cn(
                  "rounded-[16px] border p-3.5 transition-colors",
                  checked
                    ? "border-brand/45 bg-card"
                    : "border-border bg-surface-subtle/40 opacity-75"
                )}
              >
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    aria-label={`Include repair for ${change.sectionHeading}`}
                    onClick={() => toggleId(change.id)}
                    className={cn(
                      "mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      checked
                        ? "border-brand bg-brand text-brand-foreground"
                        : "border-border-strong bg-card"
                    )}
                  >
                    {checked ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : null}
                  </button>

                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-xs font-semibold text-foreground break-words">
                        {change.sectionHeading}
                      </p>
                      {change.ambiguous ? (
                        <Badge variant="highlight" className="gap-1 text-[10px]">
                          <AlertTriangle
                            className="h-2.5 w-2.5"
                            aria-hidden="true"
                          />
                          Confirm
                        </Badge>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {change.issueKinds.map((kind) => (
                        <Badge
                          key={kind}
                          variant="outline"
                          className="text-[10px]"
                        >
                          {REPAIR_ISSUE_LABELS[kind]}
                        </Badge>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="rounded-[12px] border border-border bg-surface-subtle/60 p-2.5">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-subtle-foreground">
                          Before
                        </p>
                        <pre className="mt-1 whitespace-pre-wrap break-words font-sans text-[11px] leading-relaxed text-muted-foreground">
                          {change.before}
                        </pre>
                      </div>
                      <div className="rounded-[12px] border border-success/30 bg-success-soft/40 p-2.5">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-success-text">
                          After
                        </p>
                        <pre className="mt-1 whitespace-pre-wrap break-words font-sans text-[11px] leading-relaxed text-foreground">
                          {change.after}
                        </pre>
                      </div>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </AdaptiveSheet>
  );
}
