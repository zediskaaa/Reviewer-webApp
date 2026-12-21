import { describe, expect, it } from "vitest";
import { canDropImage } from "@/lib/editor/image-free-drop";
import { Editor } from "@tiptap/core";
import { createFolioExtensions } from "@/lib/editor/extensions";
import { moveBlock } from "@/lib/editor/block-move";
import { sanitizeRichTextDoc } from "@/lib/rich-text/schema";

describe("Free image drops", () => {
  const bounds = { left: 0, top: 0, width: 375, height: 800 };
  const obstacle = { left: 260, top: 20, width: 80, height: 200 };
  it("accepts arbitrary empty coordinates, even alongside another image", () => {
    for (const left of [1, 32, 79, 137]) {
      expect(canDropImage({ left, top: 57, width: 100, height: 100 }, bounds, [obstacle])).toBe(true);
    }
  });
  it("rejects overlap and out-of-bounds drops using the full image rectangle", () => {
    expect(canDropImage({ left: 200, top: 57, width: 100, height: 100 }, bounds, [obstacle])).toBe(false);
    expect(canDropImage({ left: 300, top: 400, width: 100, height: 100 }, bounds, [])).toBe(false);
    expect(canDropImage({ left: 0, top: -10, width: 100, height: 100 }, bounds, [])).toBe(false);
    expect(canDropImage({ left: 0, top: 750, width: 100, height: 100 }, bounds, [])).toBe(false);
    expect(canDropImage({ left: 160, top: 20, width: 100, height: 100 }, bounds, [obstacle])).toBe(true);
  });
  it("saves and reloads precise offsets without reordering or changing siblings", () => {
    const image = { type: "studyImage", attrs: { imageId: "11111111-2222-4333-8444-555555555555" } };
    const editor = new Editor({ element: null, extensions: createFolioExtensions(), content: {
      type: "doc", content: [image, { type: "paragraph", content: [{ type: "text", text: "Keep me here" }] }, image],
    } });
    const before = editor.getJSON();
    editor.view.dispatch(moveBlock(editor.state, 0, 0, { offsetX: .123456, offsetY: 87.5 })!);
    const saved = sanitizeRichTextDoc(editor.getJSON())!;
    expect(saved.content.slice(1)).toEqual(sanitizeRichTextDoc(before)!.content.slice(1));
    const loaded = new Editor({ element: null, extensions: createFolioExtensions(), content: saved });
    expect(loaded.state.doc.firstChild?.attrs).toMatchObject({ offsetX: .123456, offsetY: 87.5 });
    loaded.destroy();
    editor.destroy();
  });
});
