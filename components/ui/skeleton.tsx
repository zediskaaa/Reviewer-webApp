import { cn } from "@/lib/utils";

function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn("folio-skeleton rounded-[12px]", className)}
      {...props}
    />
  );
}

export { Skeleton };
