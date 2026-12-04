"use client";

import * as React from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/providers/theme-provider";
import { Button, type ButtonProps } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/tooltip";
import { playSound, unlockAudioEngine } from "@/lib/audio/sound-engine";
import { extractElementOrigin } from "@/lib/ui/motion";
import { cn } from "@/lib/utils";

const noopSubscribe = () => () => {};

interface ThemeToggleButtonProps {
  size?: ButtonProps["size"];
  className?: string;
  withTooltip?: boolean;
  tooltipSide?: "top" | "bottom" | "left" | "right";
}

/**
 * Refined Dark/Light mode toggle with a smooth rotating & scaling Sun <-> Moon
 * icon transformation and circular theme-reveal origin anchored to the button.
 */
export function ThemeToggleButton({
  size = "icon",
  className,
  withTooltip = false,
  tooltipSide = "bottom",
}: ThemeToggleButtonProps) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const mounted = React.useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );

  const isDark = mounted && resolvedTheme === "dark";
  const label = isDark ? "Switch to light mode" : "Switch to dark mode";

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    unlockAudioEngine();
    playSound("themeSwitch");
    const origin = extractElementOrigin(event.currentTarget, {
      clientX: event.clientX,
      clientY: event.clientY,
    });
    toggleTheme(origin);
  };

  const button = (
    <Button
      type="button"
      variant="outline"
      size={size}
      onClick={handleClick}
      aria-label={label}
      aria-pressed={isDark}
      className={cn("relative overflow-hidden", className)}
    >
      <span
        className="relative inline-flex h-4 w-4 items-center justify-center"
        aria-hidden="true"
      >
        <Sun
          data-theme-icon=""
          className={cn(
            "absolute h-4 w-4 transition-[transform,opacity] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
            isDark
              ? "rotate-0 scale-100 opacity-100"
              : "-rotate-90 scale-50 opacity-0"
          )}
        />
        <Moon
          data-theme-icon=""
          className={cn(
            "absolute h-4 w-4 transition-[transform,opacity] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
            isDark
              ? "rotate-90 scale-50 opacity-0"
              : "rotate-0 scale-100 opacity-100"
          )}
        />
      </span>
    </Button>
  );

  if (!withTooltip) {
    return button;
  }

  return (
    <IconTooltip label={label} side={tooltipSide}>
      {button}
    </IconTooltip>
  );
}
