import Image from "next/image";
import { cn } from "@/lib/utils";

interface BrandMarkProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_STYLES = {
  sm: { px: 32, box: "h-8 w-8 rounded-[10px]" },
  md: { px: 36, box: "h-9 w-9 rounded-[11px]" },
  lg: { px: 42, box: "h-[42px] w-[42px] rounded-[13px]" },
} as const;

export function BrandMark({ size = "md", className }: BrandMarkProps) {
  const spec = SIZE_STYLES[size];
  return (
    <span
      data-folion-brand-mark=""
      className={cn(
        "relative inline-flex shrink-0 overflow-hidden ring-1 ring-black/10 dark:ring-white/15 shadow-xs",
        spec.box,
        className
      )}
    >
      <Image
        src="/folion-logo.png"
        alt="folionz"
        width={spec.px}
        height={spec.px}
        priority
        className="h-full w-full object-cover"
      />
    </span>
  );
}
