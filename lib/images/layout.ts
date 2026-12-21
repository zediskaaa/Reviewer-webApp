import type { ImageAlignment } from "@/types/database";

/** Tallest an image is shown inside notes, in pixels. */
export const MAX_NOTE_IMAGE_HEIGHT = 540;
const MIN_WIDTH_PERCENT = 20;

export const IMAGE_WIDTH_PRESETS = [25, 50, 75, 100] as const;
const SNAP_DISTANCE = 2;

/** Beside text, an image leaves at least this much of the line to the words. */
export const MAX_WRAPPED_WIDTH_PERCENT = 65;
/** Width an image gets when it moves beside text and was wider. */
const WRAPPED_WIDTH_PERCENT = 50;

export interface ImagePlacement {
  align: ImageAlignment;
  /** Text flows beside the image. Only with left or right alignment. */
  wrap: boolean;
  widthPercent: number;
  /** Start a new image row on this side while allowing text to keep flowing. */
  breakBefore?: boolean;
  /** Visual offset from flow; horizontal value is a container fraction. */
  offsetX?: number;
  offsetY?: number;
}

/** React node-view wrappers use display:contents; percentages resolve against the notes. */
export function imageLayoutContainer(figure: HTMLElement): HTMLElement | null {
  let parent = figure.parentElement;
  while (parent && getComputedStyle(parent).display === "contents") parent = parent.parentElement;
  return parent;
}

export function imagePixelWidth(
  placement: ImagePlacement,
  containerWidth: number,
  size: { width: number; height: number },
  gutter = 8
): number {
  const share = Math.min(clampImageWidth(placement.widthPercent), placement.wrap ? MAX_WRAPPED_WIDTH_PERCENT : 100);
  return Math.max(0, Math.min(containerWidth * share / 100 - (placement.wrap ? gutter : 0), MAX_NOTE_IMAGE_HEIGHT * size.width / size.height));
}

export function placeBesideText(
  image: ImagePlacement,
  side: "left" | "right"
): ImagePlacement {
  return {
    align: side,
    wrap: true,
    widthPercent: image.wrap
      ? image.widthPercent
      : Math.min(image.widthPercent, WRAPPED_WIDTH_PERCENT),
  };
}

export function placeOnOwnLine(image: ImagePlacement): ImagePlacement {
  return { ...image, wrap: false, align: image.wrap ? "center" : image.align,
    ...(image.breakBefore ? { breakBefore: false } : {}) };
}

/** Sideways movement below this is not meant as a change of side. */
const SIDE_THRESHOLD_PX = 24;

/**
 * Where a dragged image is meant to go across the page: toward the left or
 * right edge puts it beside the text, the middle gives it its own line.
 */
export function placementFromDrag(
  image: ImagePlacement,
  /** Middle of the dragged image across the notes, from 0 to 1. */
  center: number,
  movedX: number
): ImagePlacement {
  if (Math.abs(movedX) < SIDE_THRESHOLD_PX) return image;
  if (center < 0.37) return placeBesideText(image, "left");
  if (center > 0.63) return placeBesideText(image, "right");
  return placeOnOwnLine(image);
}

export function clampImageWidth(percent: number): number {
  if (!Number.isFinite(percent)) return 100;
  return Math.min(100, Math.max(MIN_WIDTH_PERCENT, Math.round(percent)));
}

/** Width while dragging the corner: settles on 25, 50, 75 or 100 when close. */
export function snapImageWidth(percent: number): number {
  const width = clampImageWidth(percent);
  return (
    IMAGE_WIDTH_PRESETS.find((preset) => Math.abs(preset - width) <= SNAP_DISTANCE) ?? width
  );
}

/**
 * CSS width of an image's frame. A tall image stops growing at the height
 * limit, and the frame stops with it instead of leaving empty bars beside it.
 */
export function imageFrameWidth(
  percent: number,
  size?: { width: number; height: number } | null,
  wrap = false
): string {
  // Include the text gutter in the requested share of the line. Two 50%
  // images then fit on one row, instead of their margins pushing one down.
  const share = Math.min(clampImageWidth(percent), wrap ? MAX_WRAPPED_WIDTH_PERCENT : 100);
  const width = wrap ? `calc(${share}% - var(--note-image-gap, 0.5rem))` : `${share}%`;
  if (!size || !(size.width > 0) || !(size.height > 0)) return width;
  const widest = Math.round((MAX_NOTE_IMAGE_HEIGHT * size.width) / size.height);
  return `min(${width}, ${widest}px)`;
}
