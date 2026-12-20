import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import type { EditorView } from "@tiptap/pm/view";
import { createFolioExtensions } from "@/lib/editor/extensions";
import { measureBlockDropPositions, nearestBlockDropPosition } from "@/lib/editor/block-move";
import { createFrameTask } from "@/lib/ui/frame-task";

afterEach(() => vi.unstubAllGlobals());

describe("Image interaction frame budget", () => {
  function frames() {
    const pending = new Map<number, FrameRequestCallback>();
    let id = 0;
    const request = vi.fn((callback: FrameRequestCallback) => { pending.set(++id, callback); return id; });
    vi.stubGlobal("requestAnimationFrame", request);
    vi.stubGlobal("cancelAnimationFrame", (key: number) => pending.delete(key));
    return { pending, request };
  }
  it("coalesces a burst of pointer inputs and paints only the latest value", () => {
    const { pending, request } = frames();
    let value = 0;
    const painted: number[] = [];
    const task = createFrameTask(() => painted.push(value));
    for (value = 1; value <= 500; value++) task.schedule();
    value = 500;
    expect(request).toHaveBeenCalledTimes(1);
    const [id, callback] = [...pending][0]!;
    pending.delete(id);
    callback(16);
    expect(painted).toEqual([500]);
    task.schedule();
    expect(request).toHaveBeenCalledTimes(2);
  });
  it("flushes the last input on release without a later duplicate frame", () => {
    const { pending } = frames();
    const paint = vi.fn();
    const task = createFrameTask(paint);
    task.schedule();
    task.flush();
    task.flush();
    expect(paint).toHaveBeenCalledTimes(1);
    expect(pending.size).toBe(0);
  });
  it("cancels pending work when a gesture ends or its component unmounts", () => {
    const { pending } = frames();
    const paint = vi.fn();
    const task = createFrameTask(paint);
    task.schedule();
    task.cancel();
    task.flush();
    expect(pending.size).toBe(0);
    expect(paint).not.toHaveBeenCalled();
  });
  it("reads each block once, then finds drop targets without any DOM measurements", () => {
    const editor = new Editor({ element: null, extensions: createFolioExtensions(), content: {
      type: "doc", content: [
        { type: "paragraph", content: [{ type: "text", text: "Before" }] },
        { type: "studyImage", attrs: { imageId: "11111111-2222-4333-8444-555555555555" } },
        { type: "paragraph", content: [{ type: "text", text: "After" }] },
        { type: "paragraph", content: [{ type: "text", text: "Last" }] },
      ],
    } });
    class Block {
      constructor(readonly top: number, readonly height: number) {}
      getBoundingClientRect = vi.fn(() => ({ top: this.top, bottom: this.top + this.height, height: this.height }));
    }
    vi.stubGlobal("HTMLElement", Block);
    const blocks = new Map<number, Block>();
    let from = -1;
    editor.state.doc.forEach((node, pos, index) => {
      blocks.set(pos, new Block(100 + index * 80, 60));
      if (node.type.name === "studyImage") from = pos;
    });
    const view = { state: editor.state, dom: new Block(100, 400), nodeDOM: (pos: number) => blocks.get(pos) } as unknown as EditorView;
    const targets = measureBlockDropPositions(view, from);
    expect(targets.length).toBeGreaterThan(1);
    expect(nearestBlockDropPosition(targets, 85, true)?.pos).toBe(from);
    for (let y = 0; y < 400; y++) nearestBlockDropPosition(targets, y, y % 2 === 0);
    for (const block of blocks.values()) expect(block.getBoundingClientRect).toHaveBeenCalledTimes(1);
    expect(nearestBlockDropPosition([], 0, true)).toBeNull();
    editor.destroy();
  });
});
