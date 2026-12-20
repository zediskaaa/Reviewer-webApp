"use client";

import * as React from "react";
import {
  TABLE_PICKER_COLUMNS,
  TABLE_PICKER_ROWS,
  clampTableSize,
  tableSizeAtPoint,
  type TableSize,
} from "@/lib/editor/table-size";
import { cn } from "@/lib/utils";

const CELLS = Array.from(
  { length: TABLE_PICKER_COLUMNS * TABLE_PICKER_ROWS },
  (_, index): TableSize => ({
    cols: (index % TABLE_PICKER_COLUMNS) + 1,
    rows: Math.floor(index / TABLE_PICKER_COLUMNS) + 1,
  })
);

const ARROW_STEPS: Record<string, TableSize> = {
  ArrowLeft: { cols: -1, rows: 0 },
  ArrowRight: { cols: 1, rows: 0 },
  ArrowUp: { cols: 0, rows: -1 },
  ArrowDown: { cols: 0, rows: 1 },
};

function describeSize({ cols, rows }: TableSize): string {
  return `${cols} ${cols === 1 ? "column" : "columns"} × ${rows} ${rows === 1 ? "row" : "rows"}`;
}

/**
 * Grid for choosing the size of a new table. Point with a mouse and click,
 * press and drag with a finger, or use the arrow keys and Enter.
 */
export function TableSizePicker({
  onPick,
  onBeforeInteract,
}: {
  onPick: (size: TableSize) => void;
  onBeforeInteract?: () => void;
}) {
  const [size, setSize] = React.useState<TableSize>({ cols: 1, rows: 1 });
  const gridRef = React.useRef<HTMLDivElement>(null);
  const pressedRef = React.useRef(false);

  const sizeAt = (event: React.PointerEvent) => {
    const rect = gridRef.current?.getBoundingClientRect();
    return rect ? tableSizeAtPoint(rect, event.clientX, event.clientY) : null;
  };

  return (
    <div className="mb-2 rounded-[12px] border border-border bg-surface-subtle p-2.5">
      <div
        ref={gridRef}
        role="group"
        aria-label="Table size"
        // A finger drag chooses the size instead of scrolling the panel.
        className="grid touch-none select-none"
        style={{ gridTemplateColumns: `repeat(${TABLE_PICKER_COLUMNS}, minmax(0, 1fr))` }}
        onMouseDown={(event) => {
          // Keeps the cursor in the notes, where the table will go.
          event.preventDefault();
          onBeforeInteract?.();
        }}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          onBeforeInteract?.();
          pressedRef.current = true;
          const next = sizeAt(event);
          if (next) setSize(next);
        }}
        onPointerMove={(event) => {
          if (event.pointerType !== "mouse" && !pressedRef.current) return;
          const next = sizeAt(event);
          if (next && (next.cols !== size.cols || next.rows !== size.rows)) setSize(next);
        }}
        onPointerUp={(event) => {
          if (!pressedRef.current) return;
          pressedRef.current = false;
          onBeforeInteract?.();
          // Letting go well outside the grid cancels.
          const next = sizeAt(event);
          if (next) onPick(next);
        }}
        onPointerCancel={() => {
          pressedRef.current = false;
        }}
        onPointerLeave={() => {
          pressedRef.current = false;
        }}
        onKeyDown={(event) => {
          const step = ARROW_STEPS[event.key];
          if (!step) return;
          event.preventDefault();
          const next = clampTableSize({
            cols: size.cols + step.cols,
            rows: size.rows + step.rows,
          });
          setSize(next);
          const index = (next.rows - 1) * TABLE_PICKER_COLUMNS + next.cols - 1;
          gridRef.current?.querySelectorAll("button")[index]?.focus();
        }}
      >
        {CELLS.map((cell) => {
          const filled = cell.cols <= size.cols && cell.rows <= size.rows;
          const current = cell.cols === size.cols && cell.rows === size.rows;
          return (
            <button
              key={`${cell.cols}-${cell.rows}`}
              type="button"
              tabIndex={current ? 0 : -1}
              aria-label={`Insert table, ${describeSize(cell)}`}
              onClick={(event) => {
                // Pointers already chose on release; this is Enter, Space or a screen reader.
                if (event.detail === 0) onPick(cell);
              }}
              className="group h-8 cursor-pointer p-[2px] focus-visible:outline-none"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "block h-full w-full rounded-[5px] border group-focus-visible:ring-2 group-focus-visible:ring-ring",
                  filled ? "border-brand bg-brand/30" : "border-border-strong"
                )}
              />
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-center text-xs font-medium tabular-nums text-foreground">
        {describeSize(size)}
      </p>
    </div>
  );
}
