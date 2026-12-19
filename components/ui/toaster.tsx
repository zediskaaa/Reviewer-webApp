"use client";

import * as React from "react";
import { Toaster as SonnerToaster } from "sonner";
import { Loader2 } from "lucide-react";
import {
  ErrorIcon,
  InfoIcon,
  SuccessIcon,
  WarningIcon,
} from "@/components/icons/folion-icons";
import { useTheme } from "@/components/providers/theme-provider";
import { registerToasterMount } from "@/lib/ui/toast";

const noopSubscribe = () => () => {};

export function AppToaster() {
  const { resolvedTheme } = useTheme();
  const mounted = React.useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );

  React.useEffect(() => registerToasterMount(), []);

  return (
    <SonnerToaster
      theme={mounted ? resolvedTheme : "system"}
      // Top-center keeps toasts clear of bottom action buttons (Next, Check answer,
      // Submit) and below the notch / status bar on mobile.
      position="top-center"
      visibleToasts={1}
      expand={false}
      gap={10}
      offset={{ top: "calc(var(--folion-safe-top, 0px) + 20px)" }}
      mobileOffset={{
        top: "calc(var(--folion-safe-top, 0px) + 12px)",
        left: 12,
        right: 12,
      }}
      icons={{
        success: (
          <SuccessIcon
            className="h-[18px] w-[18px] text-success shrink-0"
            aria-hidden="true"
          />
        ),
        error: (
          <ErrorIcon
            className="h-[18px] w-[18px] text-destructive shrink-0"
            aria-hidden="true"
          />
        ),
        warning: (
          <WarningIcon
            className="h-[18px] w-[18px] text-highlight shrink-0"
            aria-hidden="true"
          />
        ),
        info: (
          <InfoIcon
            className="h-[18px] w-[18px] text-brand-text shrink-0"
            aria-hidden="true"
          />
        ),
        loading: (
          <Loader2
            className="h-4 w-4 animate-spin text-brand shrink-0"
            aria-hidden="true"
          />
        ),
      }}
      toastOptions={{
        classNames: {
          toast:
            "!rounded-[12px] !border !border-border-strong !bg-card !shadow-none !text-foreground !font-sans !px-4 !py-3.5 !gap-3 !items-start",
          title: "!text-sm !font-medium !leading-snug !text-foreground",
          description: "!text-xs !leading-relaxed !text-muted-foreground !mt-0.5",
          actionButton:
            "!rounded-full !bg-primary !text-primary-foreground !text-xs !font-medium",
          cancelButton:
            "!rounded-full !bg-surface-subtle !text-muted-foreground !text-xs !font-medium",
        },
      }}
    />
  );
}
