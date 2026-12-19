"use client";

import * as React from "react";
import { Volume2, VolumeX } from "lucide-react";
import { useWorkspaceAuth } from "@/components/providers/workspace-provider";
import { useLocalStudy } from "@/hooks/use-local-study";
import {
  DEFAULT_SOUND_PREFERENCES,
  setSoundPreferences,
} from "@/lib/storage/local-store";
import {
  playSound,
  soundEngine,
  unlockAudioEngine,
} from "@/lib/audio/sound-engine";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface SoundMuteToggleProps {
  variant?: "ghost" | "outline";
  size?: "iconSm" | "sm";
  showLabel?: boolean;
  className?: string;
}

/**
 * Compact, accessible mute/unmute toggle for active Quiz and Flashcard sessions.
 * Persists immediately to user-scoped LocalStorage without touching Supabase.
 */
export function SoundMuteToggle({
  variant = "ghost",
  size = "iconSm",
  showLabel = false,
  className,
}: SoundMuteToggleProps) {
  const { userId } = useWorkspaceAuth();
  const { soundPreferences } = useLocalStudy();

  const isMuted = !soundPreferences.enabled || soundPreferences.volume === 0;
  const label = isMuted ? "Unmute sound effects" : "Mute sound effects";

  const handleToggle = () => {
    if (isMuted) {
      unlockAudioEngine();
      const nextPrefs = {
        ...soundPreferences,
        enabled: true,
        volume:
          soundPreferences.volume === 0
            ? DEFAULT_SOUND_PREFERENCES.volume
            : soundPreferences.volume,
      };
      setSoundPreferences(userId, nextPrefs);
      soundEngine.configure(nextPrefs);
      playSound("navTap");
    } else {
      const nextPrefs = {
        ...soundPreferences,
        enabled: false,
      };
      soundEngine.configure(nextPrefs);
      setSoundPreferences(userId, nextPrefs);
    }
  };

  return (
    <IconTooltip label={label}>
      <Button
        type="button"
        variant={variant}
        size={size}
        onClick={handleToggle}
        aria-label={label}
        aria-pressed={isMuted}
        className={cn(
          "relative rounded-full transition-[color,background-color,transform] duration-150 active:scale-95",
          isMuted
            ? "text-subtle-foreground hover:bg-surface-subtle hover:text-muted-foreground"
            : "text-brand-text hover:bg-surface-subtle hover:text-brand-text",
          className
        )}
      >
        <span
          className="relative inline-flex h-[18px] w-[18px] items-center justify-center"
          aria-hidden="true"
        >
          <Volume2
            className={cn(
              "absolute h-[18px] w-[18px] transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
              isMuted ? "scale-75 opacity-0" : "scale-100 opacity-100"
            )}
          />
          <VolumeX
            className={cn(
              "absolute h-[18px] w-[18px] transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
              isMuted ? "scale-100 opacity-100" : "scale-75 opacity-0"
            )}
          />
        </span>
        {showLabel ? <span>{isMuted ? "Muted" : "Sound"}</span> : null}
      </Button>
    </IconTooltip>
  );
}
