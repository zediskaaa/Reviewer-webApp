import * as React from "react";
import { Slot } from "radix-ui";
import { Loader2 } from "lucide-react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-[color,background-color,border-color,opacity,transform] duration-200 ease-out active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 disabled:active:scale-100 cursor-pointer [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "folio-cta rounded-full bg-primary text-primary-foreground hover:bg-primary-hover",
        brand:
          "folio-cta rounded-full bg-primary text-primary-foreground hover:bg-primary-hover",
        soft:
          "rounded-full border border-brand/45 bg-transparent text-brand-text hover:border-brand",
        outline:
          "rounded-full border border-border-strong bg-transparent text-foreground hover:bg-surface-subtle hover:border-foreground/30",
        cancel:
          "rounded-full border border-border-strong bg-transparent text-foreground hover:bg-surface-subtle hover:border-foreground/30 active:bg-surface-subtle/85",
        secondary:
          "rounded-full border border-border-strong bg-transparent text-foreground hover:bg-surface-subtle",
        ghost:
          "rounded-full text-foreground hover:bg-surface-subtle",
        destructive:
          "rounded-full bg-destructive text-destructive-foreground hover:opacity-92",
        destructiveOutline:
          "rounded-full border border-destructive/40 bg-transparent text-destructive-text hover:bg-surface-subtle",
      },
      size: {
        default: "h-11 px-5 py-3",
        sm: "h-9 px-4 text-[13px]",
        lg: "h-12 px-6 text-sm",
        icon: "h-10 w-10 rounded-full p-0",
        iconSm: "h-9 w-9 rounded-full p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
  loadingText?: string;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      loading = false,
      loadingText,
      disabled,
      children,
      type = "button",
      ...props
    },
    ref
  ) => {
    if (asChild) {
      return (
        <Slot.Root
          ref={ref}
          className={cn(buttonVariants({ variant, size, className }))}
          {...props}
        >
          {children}
        </Slot.Root>
      );
    }

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            {loadingText !== undefined ? <span>{loadingText}</span> : children}
          </>
        ) : (
          children
        )}
      </button>
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
