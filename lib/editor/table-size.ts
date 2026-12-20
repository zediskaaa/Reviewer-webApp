/** Largest table the size grid offers; rows and columns can be added later. */
export const TABLE_PICKER_COLUMNS = 8;
export const TABLE_PICKER_ROWS = 6;

/** How far outside the grid a drag may end and still count, in pixels. */
const DRAG_TOLERANCE_PX = 24;

export interface TableSize {
  cols: number;
  rows: number;
}

export function clampTableSize({ cols, rows }: TableSize): TableSize {
  return {
    cols: Math.min(Math.max(cols, 1), TABLE_PICKER_COLUMNS),
    rows: Math.min(Math.max(rows, 1), TABLE_PICKER_ROWS),
  };
}

/** The size under the pointer, or null when it is well outside the grid. */
export function tableSizeAtPoint(
  rect: { left: number; top: number; width: number; height: number },
  x: number,
  y: number
): TableSize | null {
  const dx = x - rect.left;
  const dy = y - rect.top;
  if (
    dx < -DRAG_TOLERANCE_PX ||
    dy < -DRAG_TOLERANCE_PX ||
    dx > rect.width + DRAG_TOLERANCE_PX ||
    dy > rect.height + DRAG_TOLERANCE_PX
  ) {
    return null;
  }
  return clampTableSize({
    cols: Math.ceil((dx / rect.width) * TABLE_PICKER_COLUMNS),
    rows: Math.ceil((dy / rect.height) * TABLE_PICKER_ROWS),
  });
}
