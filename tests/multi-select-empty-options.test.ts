import { describe, expect, it } from "vitest";
import {
  formatSelectionSummary,
  groupAndFilterOptions,
  moveEmptyOptionsLast,
  resolveSelectedIds,
  selectAllItems,
} from "@/lib/ui/multi-select";

describe("moveEmptyOptionsLast", () => {
  const options = moveEmptyOptionsLast([
    { id: "a", label: "A", count: 0 },
    { id: "b", label: "B", count: 65 },
    { id: "c", label: "C", count: 0 },
    { id: "d", label: "D", count: 2 },
  ]);

  it("lists empty options last and keeps the order otherwise", () => {
    expect(options.map((o) => o.id)).toEqual(["b", "d", "a", "c"]);
  });

  it("never selects empty options, even with everything selected", () => {
    const eligible = groupAndFilterOptions(options, "")[0]!.eligibleIds;
    expect(resolveSelectedIds(selectAllItems(), eligible)).toEqual(["b", "d"]);
    expect(
      formatSelectionSummary({
        selection: selectAllItems(),
        options,
        allLabel: "All types",
        emptyLabel: "Select types",
        singularNoun: "type",
        pluralNoun: "types",
      }).badge
    ).toBe("2 of 2 selected");
  });

  it("keeps options selectable while their count is unknown", () => {
    const [only] = moveEmptyOptionsLast([{ id: "a", label: "A" }]);
    expect(only!.disabled).toBeUndefined();
  });
});
