import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border bg-transparent px-3 py-1 text-xs leading-[1.35] font-medium uppercase tracking-[0.12em] whitespace-nowrap transition-colors",
  {
    variants: {
      variant: {
        default: "border-border-strong text-muted-foreground",
        brand: "border-brand/35 text-brand-text",
        highlight: "border-highlight/35 text-highlight-text",
        success: "border-success/35 text-success-text",
        destructive: "border-destructive/35 text-destructive-text",
        outline: "border-border text-muted-foreground",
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
