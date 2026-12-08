"use client";

import * as React from "react";
import { Check, ChevronRight, Palette, RotateCcw, X } from "lucide-react";
import { SubjectsIcon } from "@/components/icons/folion-icons";
import {
  SUBJECT_QUICK_SWATCHES,
  findSubjectColorPreset,
  getSubjectCardSurfaceStyle,
  getSubjectColorLabel,
  hexToHsv,
  hsvToHex,
  normalizeSubjectHexColor,
  type HsvColor,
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

const DEFAULT_PICKER_HEX = "#5B3FD6";

const HUE_GRADIENT =
  "linear-gradient(to right, #FF0000 0%, #FFFF00 17%, #00FF00 33%, #00FFFF 50%, #0000FF 67%, #FF00FF 83%, #FF0000 100%)";

interface SubjectColorFieldProps {
  value: string | null;
  onChange: (nextColor: string | null) => void;
  previewTitle?: string;
  hasCoverImage?: boolean;
  disabled?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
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

  const [draftColor, setDraftColor] = React.useState<string | null>(
    normalizedValue
  );
  const [hsv, setHsv] = React.useState<HsvColor>(() =>
    hexToHsv(normalizedValue ?? DEFAULT_PICKER_HEX)
  );
  const [hexInput, setHexInput] = React.useState<string>(
    normalizedValue ?? ""
  );
  const [draggingSv, setDraggingSv] = React.useState(false);
  const [draggingHue, setDraggingHue] = React.useState(false);

  const svRef = React.useRef<HTMLDivElement | null>(null);
  const hueRef = React.useRef<HTMLDivElement | null>(null);

  const openModal = () => {
    if (disabled) return;
    setDraftColor(normalizedValue);
    setHsv(hexToHsv(normalizedValue ?? DEFAULT_PICKER_HEX));
    setHexInput(normalizedValue ?? "");
    setPickerOpen(true);
  };

  const applyHsvChange = React.useCallback((nextHsv: HsvColor) => {
    const nextHex = hsvToHex(nextHsv);
    setHsv(nextHsv);
    setDraftColor(nextHex);
    setHexInput(nextHex);
  }, []);

  const updateSvFromClientPoint = React.useCallback(
    (clientX: number, clientY: number) => {
      const rect = svRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      const s = Math.round(
        clamp(((clientX - rect.left) / rect.width) * 100, 0, 100)
      );
      const v = Math.round(
        clamp((1 - (clientY - rect.top) / rect.height) * 100, 0, 100)
      );
      applyHsvChange({ h: hsv.h, s, v });
    },
    [applyHsvChange, hsv.h]
  );

  const updateHueFromClientX = React.useCallback(
    (clientX: number) => {
      const rect = hueRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const h = Math.round(
        clamp(((clientX - rect.left) / rect.width) * 359, 0, 359)
      );
      // If no color selected yet and user drags hue, default to a crisp balanced saturation/value
      const baseS = draftColor ? hsv.s : 74;
      const baseV = draftColor ? hsv.v : 84;
      applyHsvChange({ h, s: baseS, v: baseV });
    },
    [applyHsvChange, draftColor, hsv.s, hsv.v]
  );

  const handleSvPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingSv(true);
    updateSvFromClientPoint(e.clientX, e.clientY);
  };

  const handleSvPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingSv) return;
    updateSvFromClientPoint(e.clientX, e.clientY);
  };

  const handleSvPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingSv) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDraggingSv(false);
  };

  const handleHuePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingHue(true);
    updateHueFromClientX(e.clientX);
  };

  const handleHuePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingHue) return;
    updateHueFromClientX(e.clientX);
  };

  const handleHuePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingHue) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDraggingHue(false);
  };

  const handleSvKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 1 : 5;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      applyHsvChange({ ...hsv, s: clamp(hsv.s + step, 0, 100) });
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      applyHsvChange({ ...hsv, s: clamp(hsv.s - step, 0, 100) });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      applyHsvChange({ ...hsv, v: clamp(hsv.v + step, 0, 100) });
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      applyHsvChange({ ...hsv, v: clamp(hsv.v - step, 0, 100) });
    }
  };

  const handleHueKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 1 : 10;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      applyHsvChange({ ...hsv, h: (hsv.h + step) % 360 });
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      applyHsvChange({ ...hsv, h: (hsv.h - step + 360) % 360 });
    }
  };

  const handleSelectSwatch = (hex: string) => {
    setDraftColor(hex);
    setHsv(hexToHsv(hex));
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
      setHsv(hexToHsv(parsed));
    }
  };

  const handleClearInModal = () => {
    setDraftColor(null);
    setHexInput("");
  };

  const handleApply = () => {
    onChange(draftColor);
    setPickerOpen(false);
  };

  const activeCanvasColor = draftColor ?? hsvToHex(hsv);
  const draftLabel = getSubjectColorLabel(draftColor);
  const draftPreset = findSubjectColorPreset(draftColor);
  const draftSurfaceStyle = getSubjectCardSurfaceStyle(draftColor, false);
  const hexInvalid =
    hexInput.trim().length > 0 && !normalizeSubjectHexColor(hexInput);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="subj-color-trigger">Subject color</Label>
        <span className="text-xs text-muted-foreground">Optional</span>
      </div>

      {/* Compact single-button trigger inside Create / Edit Subject dialog */}
      <div className="flex min-w-0 items-center gap-2">
        <button
          id="subj-color-trigger"
          type="button"
          disabled={disabled}
          onClick={openModal}
          className="flex min-h-[44px] w-full min-w-0 flex-1 items-center justify-between gap-2.5 rounded-[14px] border border-border bg-card px-3.5 py-2 text-left transition-colors hover:border-border-strong hover:bg-surface-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer disabled:pointer-events-none disabled:opacity-60"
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

      {/* Dedicated Premium Responsive Color Picker Modal */}
      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent
          className="w-[calc(100%-1.5rem)] max-w-[392px] sm:max-w-[408px] max-h-[92dvh] overflow-y-auto overflow-x-hidden p-4 sm:p-5"
          onEscapeKeyDown={(event) => {
            event.stopPropagation();
          }}
        >
          <DialogHeader className="min-w-0 pr-8">
            <DialogTitle>Subject color</DialogTitle>
            <DialogDescription className="sr-only">
              Choose an optional color for this subject.
            </DialogDescription>
          </DialogHeader>

          <div className="min-w-0 w-full space-y-3.5">
            {/* Compact Live Card Preview */}
            <div
              style={draftSurfaceStyle}
              className="relative min-w-0 w-full overflow-hidden rounded-[15px] border border-border bg-card px-3.5 py-3 transition-colors duration-150"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <SubjectsIcon
                  style={draftColor ? { color: draftColor } : undefined}
                  className={cn(
                    "h-6 w-6 shrink-0 transition-colors",
                    !draftColor && "text-brand-text"
                  )}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {previewTitle?.trim() || "Subject preview"}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {draftColor
                      ? draftPreset
                        ? `${draftLabel} · ${draftColor}`
                        : draftColor
                      : "Default appearance"}
                  </p>
                </div>
              </div>
              {hasCoverImage && draftColor ? (
                <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">
                  Cover photo is active — color accents the subject overview
                  indicator.
                </p>
              ) : null}
            </div>

            {/* Interactive 2D Saturation / Brightness Spectrum */}
            <div className="min-w-0 w-full space-y-3">
              <div
                ref={svRef}
                role="slider"
                tabIndex={0}
                aria-label="Color saturation and brightness"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={hsv.s}
                aria-valuetext={`Saturation ${hsv.s}%, brightness ${hsv.v}%`}
                onPointerDown={handleSvPointerDown}
                onPointerMove={handleSvPointerMove}
                onPointerUp={handleSvPointerEnd}
                onPointerCancel={handleSvPointerEnd}
                onKeyDown={handleSvKeyDown}
                style={{ backgroundColor: `hsl(${hsv.h}, 100%, 50%)` }}
                className="relative h-[160px] sm:h-[176px] w-full overflow-hidden rounded-[16px] ring-1 ring-inset ring-black/10 dark:ring-white/15 select-none touch-none cursor-crosshair focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(to right, #FFFFFF 0%, rgba(255,255,255,0) 100%)",
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(to bottom, rgba(0,0,0,0) 0%, #000000 100%)",
                  }}
                />
                <span
                  aria-hidden="true"
                  style={{
                    left: `${hsv.s}%`,
                    top: `${100 - hsv.v}%`,
                    backgroundColor: activeCanvasColor,
                  }}
                  className={cn(
                    "pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 h-5 w-5 rounded-full border-[2.5px] border-white shadow-[0_1px_6px_rgba(0,0,0,0.45)] transition-transform duration-100",
                    draggingSv && "scale-125"
                  )}
                />
              </div>

              {/* Full-Spectrum Hue Slider */}
              <div
                ref={hueRef}
                role="slider"
                tabIndex={0}
                aria-label="Color hue"
                aria-valuemin={0}
                aria-valuemax={359}
                aria-valuenow={hsv.h}
                aria-valuetext={`Hue ${hsv.h} degrees`}
                onPointerDown={handleHuePointerDown}
                onPointerMove={handleHuePointerMove}
                onPointerUp={handleHuePointerEnd}
                onPointerCancel={handleHuePointerEnd}
                onKeyDown={handleHueKeyDown}
                style={{ background: HUE_GRADIENT }}
                className="relative h-4 w-full rounded-full ring-1 ring-inset ring-black/10 dark:ring-white/15 select-none touch-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
              >
                <span
                  aria-hidden="true"
                  style={{
                    left: `${(hsv.h / 359) * 100}%`,
                    backgroundColor: `hsl(${hsv.h}, 100%, 50%)`,
                  }}
                  className={cn(
                    "pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-5 w-5 rounded-full border-[2.5px] border-white shadow-[0_1px_5px_rgba(0,0,0,0.4)] transition-transform duration-100",
                    draggingHue && "scale-115"
                  )}
                />
              </div>
            </div>

            {/* Active Swatch + Editable Hex Code + Quick Reset */}
            <div className="space-y-1.5">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden="true"
                  style={
                    draftColor ? { backgroundColor: draftColor } : undefined
                  }
                  className={cn(
                    "h-10 w-10 shrink-0 rounded-[12px] border shadow-2xs transition-colors",
                    draftColor
                      ? "border-black/10 dark:border-white/15"
                      : "border-dashed border-border-strong bg-surface-subtle/60"
                  )}
                />
                <Input
                  value={hexInput}
                  onChange={(e) => handleHexInputChange(e.target.value)}
                  placeholder="#5B3FD6"
                  maxLength={7}
                  aria-label="Hex color code"
                  aria-invalid={hexInvalid}
                  className="h-10 min-w-0 flex-1 font-mono text-sm uppercase"
                />
                {draftColor ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleClearInModal}
                    className="h-10 shrink-0 rounded-[12px] px-3 text-xs text-muted-foreground hover:text-foreground"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reset
                  </Button>
                ) : null}
              </div>
              {hexInvalid ? (
                <p className="text-[11px] text-destructive-text">
                  Enter a valid 3- or 6-digit hex code (e.g., #5B3FD6).
                </p>
              ) : null}
            </div>

            {/* Compact Quick Swatches */}
            <div className="min-w-0 w-full space-y-2">
              <p className="text-[11px] font-medium text-subtle-foreground">
                Quick accents
              </p>
              <div
                role="group"
                aria-label="Quick color accents"
                className="grid grid-cols-6 gap-2 sm:grid-cols-12 sm:gap-1.5"
              >
                {SUBJECT_QUICK_SWATCHES.map((preset) => {
                  const selected = draftColor === preset.hex;
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      aria-label={`${preset.name} (${preset.hex})`}
                      aria-pressed={selected}
                      title={preset.name}
                      onClick={() => handleSelectSwatch(preset.hex)}
                      style={{ backgroundColor: preset.hex }}
                      className={cn(
                        "relative flex h-8 w-full items-center justify-center rounded-full border border-black/10 transition-transform duration-150 hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card cursor-pointer dark:border-white/15 sm:h-7",
                        selected &&
                          "ring-2 ring-foreground ring-offset-2 ring-offset-card scale-105"
                      )}
                    >
                      {selected ? (
                        <Check
                          className="h-3.5 w-3.5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
                          strokeWidth={2.75}
                          aria-hidden="true"
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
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
