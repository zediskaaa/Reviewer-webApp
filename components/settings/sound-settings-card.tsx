"use client";

import * as React from "react";
import {
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  FlashcardsIcon,
  MemorizeIcon,
  PracticeQuizIcon,
  SoundIcon,
  UnsavedIcon,
  type FolionIconComponent,
} from "@/components/icons/folion-icons";
import { useWorkspaceAuth } from "@/components/providers/workspace-provider";
import { useLocalStudy } from "@/hooks/use-local-study";
import {
  DEFAULT_SOUND_PREFERENCES,
  resetSoundPreferences,
  setSoundPreferences,
} from "@/lib/storage/local-store";
import {
  previewSound,
  SOUND_SPECS,
  unlockAudioEngine,
  type SoundEvent,
} from "@/lib/audio/sound-engine";
import { notifySuccess } from "@/lib/ui/toast";
import type { SoundPreferences } from "@/types/storage";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

const PREVIEW_OPTIONS: SoundEvent[] = [
  "appIntro",
  "correct",
  "incorrect",
  "partialCorrect",
  "memorizeWordReveal",
  "memorizeLetterComplete",
  "memorizeDifficultyStep",
  "sequencePickup",
  "sequenceDrop",
  "cardFlip",
  "cardReveal",
  "ratingGood",
  "ratingEasy",
  "sessionComplete",
  "quizComplete",
  "perfectScore",
  "themeSwitch",
  "navTap",
  "timerWarning",
  "timeExpired",
  "success",
  "error",
];

const CATEGORY_TOGGLES: Array<{
  key: keyof Pick<
    SoundPreferences,
    | "startupSound"
    | "studyFeedback"
    | "interfaceSounds"
    | "cardTransitions"
    | "timerWarnings"
  >;
  id: string;
  label: string;
  description: string;
  icon: FolionIconComponent;
}> = [
  {
    key: "startupSound",
    id: "sound-startup",
    label: "Startup sound",
    description: "Signature Folionz chime during application launch",
    icon: MemorizeIcon,
  },
  {
    key: "studyFeedback",
    id: "sound-study-feedback",
    label: "Study feedback",
    description: "Answers, Memorize reveals, sequence drag-and-drop, and completions",
    icon: PracticeQuizIcon,
  },
  {
    key: "interfaceSounds",
    id: "sound-interface",
    label: "Interface sounds",
    description: "Theme switching, navigation taps, bookmarks, saves, and alerts",
    icon: SoundIcon,
  },
  {
    key: "cardTransitions",
    id: "sound-card-transitions",
    label: "Card transitions",
    description: "Textured flashcard flipping and answer reveal sounds",
    icon: FlashcardsIcon,
  },
  {
    key: "timerWarnings",
    id: "sound-timer-warnings",
    label: "Timer warnings",
    description: "Final-minute warning and exam time-expired alerts",
    icon: UnsavedIcon,
  },
];

export function SoundSettingsCard({
  embedded = false,
}: {
  embedded?: boolean;
} = {}) {
  const { userId } = useWorkspaceAuth();
  const { soundPreferences: prefs } = useLocalStudy();
  const [previewEvent, setPreviewEvent] = React.useState<SoundEvent>("correct");

  const updatePref = <K extends keyof SoundPreferences>(
    key: K,
    value: SoundPreferences[K]
  ) => {
    unlockAudioEngine();
    setSoundPreferences(userId, { ...prefs, [key]: value });
  };

  const handleRestoreDefaults = () => {
    unlockAudioEngine();
    resetSoundPreferences(userId);
    notifySuccess("Sound settings restored to defaults");
  };

  const handlePreview = () => {
    unlockAudioEngine();
    previewSound(previewEvent);
  };

  const isDefault =
    prefs.enabled === DEFAULT_SOUND_PREFERENCES.enabled &&
    prefs.volume === DEFAULT_SOUND_PREFERENCES.volume &&
    prefs.startupSound === DEFAULT_SOUND_PREFERENCES.startupSound &&
    prefs.studyFeedback === DEFAULT_SOUND_PREFERENCES.studyFeedback &&
    prefs.interfaceSounds === DEFAULT_SOUND_PREFERENCES.interfaceSounds &&
    prefs.cardTransitions === DEFAULT_SOUND_PREFERENCES.cardTransitions &&
    prefs.timerWarnings === DEFAULT_SOUND_PREFERENCES.timerWarnings;

  const isSilent = !prefs.enabled || prefs.volume === 0;

  const body = (
    <div className="space-y-4">
      {/* Master Sound Effects Toggle */}
      <div className="flex items-center justify-between gap-4">
        <Label
          htmlFor="sound-master-enabled"
          className="text-sm font-medium text-foreground cursor-pointer"
        >
          Sound effects
        </Label>
        <Switch
          id="sound-master-enabled"
          checked={prefs.enabled}
          onCheckedChange={(checked) => updatePref("enabled", checked)}
        />
      </div>

      {/* Master Volume Slider + Compact Preview */}
      <div
        className={cn(
          "space-y-3 border-t border-border pt-5 transition-opacity duration-150",
          !prefs.enabled && "opacity-55"
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <Label
            htmlFor="sound-master-volume"
            className="inline-flex items-center gap-2 text-sm font-medium text-foreground"
          >
            {isSilent ? (
              <VolumeX
                className="h-4 w-4 text-subtle-foreground"
                aria-hidden="true"
              />
            ) : (
              <Volume2
                className="h-4 w-4 text-brand-text"
                aria-hidden="true"
              />
            )}
            Master volume
          </Label>
          <span className="text-sm font-semibold tabular-nums text-brand-text">
            {prefs.volume}%
          </span>
        </div>

        <div className="flex items-center py-1">
          <input
            id="sound-master-volume"
            type="range"
            min={0}
            max={100}
            step={1}
            value={prefs.volume}
            disabled={!prefs.enabled}
            onChange={(e) => updatePref("volume", Number(e.target.value))}
            aria-label="Master sound volume"
            aria-valuetext={`${prefs.volume} percent`}
            className="folion-range-slider w-full cursor-pointer disabled:cursor-not-allowed"
            style={
              {
                "--range-progress": `${prefs.volume}%`,
              } as React.CSSProperties
            }
          />
        </div>

        {/* Compact Preview Control */}
        <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
          <Select
            value={previewEvent}
            onValueChange={(v) => setPreviewEvent(v as SoundEvent)}
          >
            <SelectTrigger
              aria-label="Choose sound to preview"
              className="h-11 sm:h-10 w-full sm:max-w-[260px] text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PREVIEW_OPTIONS.map((evt) => (
                <SelectItem key={evt} value={evt}>
                  {SOUND_SPECS[evt].label} — {SOUND_SPECS[evt].description}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handlePreview}
            disabled={prefs.volume === 0}
            className="h-11 sm:h-10 w-full sm:w-auto shrink-0"
          >
            <Play className="h-3.5 w-3.5 text-brand-text" aria-hidden="true" />
            Preview sound
          </Button>
        </div>
      </div>

      {/* Category Toggles */}
      <div
        className={cn(
          "space-y-4 border-t border-border pt-5 transition-opacity duration-150",
          !prefs.enabled && "opacity-55"
        )}
      >
        {CATEGORY_TOGGLES.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.key}
              className="flex items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3 min-w-0">
                <Icon
                  className="mt-0.5 h-[18px] w-[18px] shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <Label
                    htmlFor={item.id}
                    className={cn(
                      "text-sm font-medium text-foreground",
                      prefs.enabled ? "cursor-pointer" : "cursor-not-allowed"
                    )}
                  >
                    {item.label}
                  </Label>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>
              <Switch
                id={item.id}
                checked={prefs[item.key]}
                disabled={!prefs.enabled}
                onCheckedChange={(checked) => updatePref(item.key, checked)}
              />
            </div>
          );
        })}
      </div>

      {/* Restore Defaults */}
      <div className="border-t border-border pt-4">
        <Button
          type="button"
          variant="outline"
          onClick={handleRestoreDefaults}
          disabled={isDefault}
          className="w-full min-h-[44px]"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Restore defaults
        </Button>
      </div>
    </div>
  );

  if (embedded) return body;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2.5">
          <SoundIcon className="h-6 w-6 shrink-0 text-brand-text" aria-hidden="true" />
          <CardTitle>Sound &amp; Feedback</CardTitle>
        </div>
      </CardHeader>

      <CardContent>{body}</CardContent>
    </Card>
  );
}
