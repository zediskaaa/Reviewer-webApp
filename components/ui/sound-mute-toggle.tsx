"use client";

import * as React from "react";
import { Volume2, VolumeX } from "lucide-react";
import { useWorkspaceAuth } from "@/components/providers/workspace-provider";
import { useLocalStudy } from "@/hooks/use-local-study";
import { setSoundPreferences } from "@/lib/storage/local-store";
import { unlockAudioEngine } from "@/lib/audio/sound-engine";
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
      setSoundPreferences(userId, {
        ...soundPreferences,
        enabled: true,
        volume: soundPreferences.volume === 0 ? 35 : soundPreferences.volume,
      });
    } else {
      setSoundPreferences(userId, {
        ...soundPreferences,
        enabled: false,
      });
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
          isMuted ? "text-subtle-foreground" : "text-muted-foreground hover:text-foreground",
          className
        )}
      >
        {isMuted ? (
          <VolumeX className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Volume2 className="h-4 w-4" aria-hidden="true" />
        )}
        {showLabel ? <span>{isMuted ? "Muted" : "Sound"}</span> : null}
      </Button>
    </IconTooltip>
  );
}
