import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex min-w-0 max-w-full items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap transition-colors",
  {
    variants: {
      variant: {
        default: "bg-surface-subtle text-foreground border border-border",
        brand: "bg-brand-soft text-brand-text",
        highlight: "bg-highlight-soft text-highlight-text",
        success: "bg-success-soft text-success-text",
        destructive: "bg-destructive-soft text-destructive-text",
        outline: "border border-border text-muted-foreground bg-transparent",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

/**
 * Pill label. Text never spills past its container: it is cut with an
 * ellipsis, and a plain-text badge shows its full text as a tooltip.
 */
/** Joins neighbouring text pieces so each run truncates as one span. */
function wrapTextRuns(children: React.ReactNode): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let run = "";
  const flush = () => {
    if (!run) return;
    out.push(
      <span key={`t${out.length}`} className="truncate">
        {run}
      </span>
    );
    run = "";
  };
  React.Children.forEach(children, (child) => {
    if (typeof child === "string" || typeof child === "number") {
      run += String(child);
    } else {
      flush();
      if (child !== null && child !== undefined && typeof child !== "boolean") {
        out.push(child);
      }
    }
  });
  flush();
  return out;
}

function onlyText(children: React.ReactNode): string | undefined {
  const parts = React.Children.toArray(children);
  if (parts.length === 0) return undefined;
  if (!parts.every((p) => typeof p === "string" || typeof p === "number")) {
    return undefined;
  }
  return parts.join("");
}

function Badge({ className, variant, children, title, ...props }: BadgeProps) {
  return (
    <span
      className={cn(badgeVariants({ variant }), className)}
      title={title ?? onlyText(children)}
      {...props}
    >
      {wrapTextRuns(children)}
    </span>
  );
}

export { Badge, badgeVariants };
