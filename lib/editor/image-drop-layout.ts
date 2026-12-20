import type { EditorView } from "@tiptap/pm/view";
import { imageFrameWidth, type ImagePlacement } from "@/lib/images/layout";
import type { BlockDropPosition } from "@/lib/editor/block-move";

export interface ImageDropRect { left: number; top: number; width: number; height: number }

/** An inert layout copy predicts float collisions without changing the live note.
 * Only measure it when the candidate changes, never on every pointer event. */
export function createImageDropLayout(
  view: EditorView, from: number, targets: readonly BlockDropPosition[],
  size: { width: number; height: number }
) {
  const root = view.dom.cloneNode(true) as HTMLElement;
  const map = new Map<Node, Node>();
  const pair = (original: Node, copy: Node) => {
    map.set(original, copy);
    original.childNodes.forEach((child, index) => pair(child, copy.childNodes[index]!));
  };
  pair(view.dom, root);
  const original = view.nodeDOM(from);
  const source = original ? map.get(original) as HTMLElement | undefined : undefined;
  if (!source) return null;
  const anchors = new Map<number, { parent: Node; before: Node | null }>();
  for (const { pos } of targets) {
    if (anchors.has(pos)) continue;
    const point = view.domAtPos(pos);
    const parent = map.get(point.node);
    let before = map.get(point.node.childNodes[point.offset]!) ?? null;
    if (before === source) before = source.nextSibling;
    if (parent) anchors.set(pos, { parent, before });
  }
  // Layout skeletons retain image dimensions without duplicate image loading.
  root.querySelectorAll<HTMLImageElement>("img").forEach((image) => {
    const skeleton = document.createElement("span");
    skeleton.style.cssText = `display:block;width:100%;aspect-ratio:${image.width || size.width}/${image.height || size.height}`;
    image.replaceWith(skeleton);
  });
  root.querySelectorAll("[data-editor-chrome],.folio-image-size-indicator,[id]").forEach((el) => {
    if (el.hasAttribute("data-editor-chrome") || el.classList.contains("folio-image-size-indicator")) el.remove();
    else el.removeAttribute("id");
  });
  const figure = source.matches("figure") ? source : source.querySelector<HTMLElement>("figure");
  const frame = figure?.querySelector<HTMLElement>("[data-image-frame]") ?? figure?.querySelector<HTMLElement>("[data-image-box] > div");
  if (!figure || !frame) return null;
  const host = document.createElement("div");
  host.className = "folio-image-layout-measure folio-tiptap-surface";
  host.setAttribute("aria-hidden", "true");
  host.inert = true;
  const width = view.dom.getBoundingClientRect().width;
  const style = getComputedStyle(view.dom);
  host.style.width = `${width}px`;
  root.style.width = `${width}px`;
  root.style.maxWidth = "none";
  root.style.font = style.font;
  root.style.letterSpacing = style.letterSpacing;
  root.style.margin = "0";
  host.append(root);
  view.dom.parentElement?.append(host);
  const cache = new Map<string, ImageDropRect>();
  return {
    measure(pos: number, placement: ImagePlacement): ImageDropRect | null {
      const key = `${pos}/${placement.align}/${placement.wrap}/${placement.widthPercent}/${Boolean(placement.breakBefore)}`;
      const cached = cache.get(key);
      if (cached) return cached;
      const anchor = anchors.get(pos);
      if (!anchor) return null;
      anchor.parent.insertBefore(source, anchor.before);
      figure.dataset.imageAlign = placement.align;
      if (placement.wrap) figure.dataset.imageWrap = "";
      else delete figure.dataset.imageWrap;
      figure.style.width = placement.wrap ? imageFrameWidth(placement.widthPercent, size, true) : "100%";
      figure.style.cssFloat = placement.wrap ? placement.align : "none";
      figure.style.clear = placement.wrap ? (placement.breakBefore ? placement.align : "none") : "both";
      figure.style.margin = placement.wrap
        ? placement.align === "left"
          ? "var(--note-image-space, 0.25rem) var(--note-image-gap, 0.5rem) var(--note-image-space, 0.25rem) 0"
          : "var(--note-image-space, 0.25rem) 0 var(--note-image-space, 0.25rem) var(--note-image-gap, 0.5rem)"
        : "var(--note-image-gap, 0.5rem) 0";
      frame.style.width = placement.wrap ? "100%" : imageFrameWidth(placement.widthPercent, size);
      frame.style.marginLeft = placement.wrap || placement.align === "left" ? "0" : "auto";
      frame.style.marginRight = placement.wrap || placement.align === "right" ? "0" : "auto";
      const origin = root.getBoundingClientRect();
      const rect = frame.getBoundingClientRect();
      const result = { left: rect.left - origin.left, top: rect.top - origin.top, width: rect.width, height: rect.height };
      cache.set(key, result);
      return result;
    },
    destroy: () => host.remove(),
  };
}
