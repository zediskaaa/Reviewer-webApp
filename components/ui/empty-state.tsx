import * as React from "react";
import type { FolionIconComponent } from "@/components/icons/folion-icons";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon: FolionIconComponent;
  iconClassName?: string;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  icon: Icon,
  iconClassName,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "folio-stage-enter flex flex-col items-center justify-center rounded-[22px] border border-dashed border-border-strong bg-card px-5 py-9 sm:px-6 sm:py-11 text-center",
        className
      )}
    >
      <Icon
        className={cn("mb-3.5 h-10 w-10 text-brand-text/90", iconClassName)}
        aria-hidden="true"
      />
      <h3 className="text-base font-medium text-foreground">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-muted-foreground leading-relaxed">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
