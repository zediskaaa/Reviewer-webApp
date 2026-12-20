import { describe, expect, it } from "vitest";
import { clampTableSize, tableSizeAtPoint } from "@/lib/editor/table-size";

describe("Table size grid", () => {
  // 8 columns of 40px and 6 rows of 32px.
  const rect = { left: 100, top: 50, width: 320, height: 192 };

  it("reads the size under the pointer", () => {
    expect(tableSizeAtPoint(rect, 101, 51)).toEqual({ cols: 1, rows: 1 });
    expect(tableSizeAtPoint(rect, 100 + 90, 50 + 40)).toEqual({ cols: 3, rows: 2 });
    expect(tableSizeAtPoint(rect, 419, 241)).toEqual({ cols: 8, rows: 6 });
  });

  it("keeps the largest size just past the edge and cancels well outside", () => {
    expect(tableSizeAtPoint(rect, 430, 250)).toEqual({ cols: 8, rows: 6 });
    expect(tableSizeAtPoint(rect, 90, 45)).toEqual({ cols: 1, rows: 1 });
    expect(tableSizeAtPoint(rect, 500, 100)).toBeNull();
    expect(tableSizeAtPoint(rect, 200, 400)).toBeNull();
  });

  it("never goes below one cell with the arrow keys", () => {
    expect(clampTableSize({ cols: 0, rows: 7 })).toEqual({ cols: 1, rows: 6 });
  });
});
