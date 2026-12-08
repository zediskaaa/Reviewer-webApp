"use client";

import * as React from "react";
import { Check, ChevronRight, Palette, Pipette, RotateCcw, X } from "lucide-react";
import { SubjectsIcon } from "@/components/icons/folion-icons";
import {
  SUBJECT_COLOR_GROUPS,
  findSubjectColorPreset,
  getSubjectBadgeTintStyle,
  getSubjectCardSurfaceStyle,
  getSubjectColorLabel,
  normalizeSubjectHexColor,
} from "@/lib/subjects/colors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface SubjectColorFieldProps {
  value: string | null;
  onChange: (nextColor: string | null) => void;
  previewTitle?: string;
  hasCoverImage?: boolean;
  disabled?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function SubjectColorField({
  value,
  onChange,
  previewTitle,
  hasCoverImage = false,
  disabled = false,
  open: controlledOpen,
  onOpenChange,
}: SubjectColorFieldProps) {
  const [internalOpen, setInternalOpen] = React.useState(false);
  const pickerOpen = controlledOpen ?? internalOpen;

  const setPickerOpen = React.useCallback(
    (next: boolean) => {
      if (controlledOpen === undefined) {
        setInternalOpen(next);
      }
      onOpenChange?.(next);
    },
    [controlledOpen, onOpenChange]
  );

  const normalizedValue = normalizeSubjectHexColor(value);
  const activePreset = findSubjectColorPreset(normalizedValue);

  // Draft state inside the Color Selection Modal so users can preview freely before applying
  const [draftColor, setDraftColor] = React.useState<string | null>(
    normalizedValue
  );
  const [hexInput, setHexInput] = React.useState<string>(
    normalizedValue ?? ""
  );

  const openModal = () => {
    if (disabled) return;
    setDraftColor(normalizedValue);
    setHexInput(normalizedValue ?? "");
    setPickerOpen(true);
  };

  const handleSelectSwatch = (hex: string) => {
    setDraftColor(hex);
    setHexInput(hex);
  };

  const handleHexInputChange = (raw: string) => {
    setHexInput(raw);
    const cleaned = raw.trim();
    if (!cleaned) {
      setDraftColor(null);
      return;
    }
    const parsed = normalizeSubjectHexColor(cleaned);
    if (parsed) {
      setDraftColor(parsed);
    }
  };

  const handleNativeColorChange = (raw: string) => {
    const parsed = normalizeSubjectHexColor(raw);
    if (parsed) {
      setDraftColor(parsed);
      setHexInput(parsed);
    }
  };

  const handleApply = () => {
    onChange(draftColor);
    setPickerOpen(false);
  };

  const handleClearInModal = () => {
    setDraftColor(null);
    setHexInput("");
  };

  const draftLabel = getSubjectColorLabel(draftColor);
  const draftSurfaceStyle = getSubjectCardSurfaceStyle(draftColor, false);
  const draftBadgeStyle = getSubjectBadgeTintStyle(draftColor, false);
  const hexInvalid =
    hexInput.trim().length > 0 && !normalizeSubjectHexColor(hexInput);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="subj-color-trigger">Subject color</Label>
        <span className="text-xs text-muted-foreground">Optional</span>
      </div>

      {/* Compact single-button trigger inside Create / Edit Subject dialog */}
      <div className="flex items-center gap-2">
        <button
          id="subj-color-trigger"
          type="button"
          disabled={disabled}
          onClick={openModal}
          className={cn(
            "flex min-h-[44px] w-full min-w-0 items-center justify-between gap-2.5 rounded-[14px] border border-border bg-card px-3.5 py-2 text-left transition-colors hover:border-border-strong hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer disabled:pointer-events-none disabled:opacity-60"
          )}
        >
          <span className="flex min-w-0 items-center gap-2.5">
            {normalizedValue ? (
              <span
                aria-hidden="true"
                style={{ backgroundColor: normalizedValue }}
                className="h-5 w-5 shrink-0 rounded-full border border-black/15 shadow-xs dark:border-white/20"
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-muted-foreground"
              >
                <Palette className="h-3.5 w-3.5" />
              </span>
            )}
            <span className="min-w-0 truncate text-sm font-medium text-foreground">
              {normalizedValue
                ? activePreset
                  ? activePreset.name
                  : normalizedValue
                : "Choose color"}
            </span>
            {normalizedValue && activePreset ? (
              <span className="hidden sm:inline shrink-0 text-xs font-mono text-subtle-foreground">
                {normalizedValue}
              </span>
            ) : null}
          </span>

          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground">
            <span>{normalizedValue ? "Change" : "Pick"}</span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </button>

        {normalizedValue ? (
          <Button
            type="button"
            variant="outline"
            size="iconSm"
            disabled={disabled}
            aria-label="Remove subject color"
            title="Reset to default color"
            onClick={() => onChange(null)}
            className="h-[44px] w-[44px] shrink-0 rounded-[14px] text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        ) : null}
      </div>

      {/* Dedicated Color Selection Modal */}
      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent
          className="max-h-[90dvh] max-w-md overflow-y-auto p-4 sm:p-5"
          onEscapeKeyDown={(event) => {
            event.stopPropagation();
          }}
        >
          <DialogHeader>
            <DialogTitle>Choose subject color</DialogTitle>
            <DialogDescription>
              Pick from 36 curated shades or enter any custom hex color. Leave
              unset to use the default theme.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* Live Preview Card */}
            <div
              style={draftSurfaceStyle}
              className="relative overflow-hidden rounded-[16px] border border-border bg-card px-4 py-3.5 transition-colors duration-200"
            >
              {draftColor ? (
                <div
                  aria-hidden="true"
                  style={{ backgroundColor: draftColor }}
                  className="absolute inset-x-0 top-0 h-[3.5px]"
                />
              ) : null}
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <SubjectsIcon
                    style={draftColor ? { color: draftColor } : undefined}
                    className={cn(
                      "h-6 w-6 shrink-0 transition-colors",
                      !draftColor && "text-brand-text"
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {previewTitle?.trim() || "Subject preview"}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {draftColor
                        ? `${draftLabel}${findSubjectColorPreset(draftColor) ? ` · ${draftColor}` : ""}`
                        : "Default card appearance"}
                    </p>
                  </div>
                </div>
                <span
                  style={draftBadgeStyle}
                  className={cn(
                    "shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                    !draftColor &&
                      "border-border bg-surface-subtle text-muted-foreground"
                  )}
                >
                  Preview
                </span>
              </div>
              {hasCoverImage && draftColor ? (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Cover image is active — this color adds a subtle top accent
                  and icon highlight.
                </p>
              ) : null}
            </div>

            {/* 36 Curated Swatches organized into 6 families */}
            <div className="space-y-3">
              {SUBJECT_COLOR_GROUPS.map((group) => (
                <div key={group.id} className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-subtle-foreground">
                    {group.label}
                  </p>
                  <div
                    role="group"
                    aria-label={group.label}
                    className="grid grid-cols-6 gap-2"
                  >
                    {group.colors.map((preset) => {
                      const selected = draftColor === preset.hex;
                      return (
                        <button
                          key={preset.hex}
                          type="button"
                          aria-label={`${preset.name} (${preset.hex})`}
                          aria-pressed={selected}
                          title={`${preset.name} · ${preset.hex}`}
                          onClick={() => handleSelectSwatch(preset.hex)}
                          style={{ backgroundColor: preset.hex }}
                          className={cn(
                            "relative flex h-10 w-full items-center justify-center rounded-[12px] border border-black/10 transition-transform duration-150 hover:scale-[1.06] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card cursor-pointer dark:border-white/15 sm:h-9",
                            selected &&
                              "ring-2 ring-foreground ring-offset-2 ring-offset-card scale-[1.04]"
                          )}
                        >
                          {selected ? (
                            <Check
                              className="h-4 w-4 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
                              strokeWidth={2.75}
                              aria-hidden="true"
                            />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Custom Color Wheel + Hex Input + Optional Reset */}
            <div className="space-y-2 rounded-[15px] border border-border bg-surface-subtle/45 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-subtle-foreground">
                  Custom color
                </span>
                {draftColor ? (
                  <button
                    type="button"
                    onClick={handleClearInModal}
                    className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-card hover:text-foreground cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    No color
                  </button>
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                <label
                  htmlFor="subj-custom-color-wheel"
                  title="Open custom color wheel"
                  className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[11px] border border-border bg-card shadow-2xs cursor-pointer focus-within:ring-2 focus-within:ring-ring"
                  style={
                    draftColor ? { backgroundColor: draftColor } : undefined
                  }
                >
                  <Pipette
                    className={cn(
                      "h-4 w-4 pointer-events-none",
                      draftColor
                        ? "text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
                        : "text-muted-foreground"
                    )}
                    aria-hidden="true"
                  />
                  <input
                    id="subj-custom-color-wheel"
                    type="color"
                    aria-label="Pick any custom color"
                    value={draftColor ?? "#5B3FD6"}
                    onChange={(e) => handleNativeColorChange(e.target.value)}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </label>

                <Input
                  value={hexInput}
                  onChange={(e) => handleHexInputChange(e.target.value)}
                  placeholder="#5B3FD6"
                  maxLength={7}
                  aria-label="Custom hex color code"
                  aria-invalid={hexInvalid}
                  className="h-10 font-mono text-sm uppercase"
                />
              </div>

              {hexInvalid ? (
                <p className="text-[11px] text-destructive-text">
                  Enter a valid 3- or 6-digit hex code (e.g., #5B3FD6).
                </p>
              ) : null}
            </div>
          </div>

          <DialogFooter className="pt-1">
            <Button
              type="button"
              variant="cancel"
              onClick={() => setPickerOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={hexInvalid}
              onClick={handleApply}
            >
              {draftColor ? "Apply color" : "Use default"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
