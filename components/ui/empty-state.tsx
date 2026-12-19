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
        "folio-stage-enter flex flex-col relative items-start justify-end overflow-hidden rounded-[24px] border border-border bg-card p-7 text-left sm:min-h-[340px] sm:p-9",
        className
      )}
    >
      <Icon
        strokeWidth={0.35}
        className={cn(
          "mb-10 h-32 w-32 text-foreground opacity-20 [&_*]:[stroke-width:1px]! [&_*]:[vector-effect:non-scaling-stroke] sm:absolute sm:-right-8 sm:-top-8 sm:mb-0 sm:h-64 sm:w-64",
          iconClassName
        )}
        aria-hidden="true"
      />
      <h3 className="relative max-w-xl font-editorial text-[32px] sm:text-[44px] font-normal leading-[1.05] tracking-[-0.015em] text-foreground">{title}</h3>
      <p className="relative mt-3 max-w-md text-[15px] text-muted-foreground leading-relaxed">
        {description}
      </p>
      {action ? <div className="relative mt-7">{action}</div> : null}
    </div>
  );
}
