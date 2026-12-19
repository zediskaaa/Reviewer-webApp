import * as React from "react";
import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => (
    <input
      type={type}
      ref={ref}
      className={cn(
        "flex h-11 w-full rounded-[12px] border border-input bg-card px-3.5 py-2 text-[15px] text-foreground placeholder:text-subtle-foreground transition-[color,background-color,border-color,box-shadow] duration-150 enabled:hover:border-border-strong focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:border-brand aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:ring-destructive/40 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
);
Input.displayName = "Input";

export { Input };
