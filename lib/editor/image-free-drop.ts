export interface DropRect { left: number; top: number; width: number; height: number }

/** Touching edges are allowed; only actual painted content blocks a drop. */
export function canDropImage(rect: DropRect, bounds: DropRect, obstacles: readonly DropRect[]): boolean {
  return rect.left >= bounds.left - 0.5 && rect.top >= bounds.top - 0.5 &&
    rect.left + rect.width <= bounds.left + bounds.width + 0.5 &&
    rect.top + rect.height <= bounds.top + bounds.height + 0.5 &&
    !obstacles.some((other) => rect.left < other.left + other.width - 0.5 &&
      rect.left + rect.width > other.left + 0.5 && rect.top < other.top + other.height - 0.5 &&
      rect.top + rect.height > other.top + 0.5);
}

/** Read painted text lines, rather than the full width of their paragraphs. */
export function measureImageObstacles(root: HTMLElement, source: HTMLElement): DropRect[] {
  const origin = root.getBoundingClientRect();
  const rects: DropRect[] = [];
  const add = (rect: DOMRect) => {
    if (rect.width > 0 && rect.height > 0) rects.push({
      left: rect.left - origin.left, top: rect.top - origin.top, width: rect.width, height: rect.height,
    });
  };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => node.textContent?.trim() && !source.contains(node) &&
      !node.parentElement?.closest("[data-editor-chrome],figure") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
  });
  const range = document.createRange();
  while (walker.nextNode()) {
    range.selectNodeContents(walker.currentNode);
    Array.from(range.getClientRects()).forEach(add);
  }
  root.querySelectorAll<HTMLElement>("figure,table,pre,hr,.folio-callout").forEach((element) => {
    if (element === source || element.contains(source) || source.contains(element)) return;
    const content = element.querySelector("[data-image-frame]") ?? element;
    add(content.getBoundingClientRect());
    element.querySelectorAll("figcaption").forEach((caption) => add(caption.getBoundingClientRect()));
  });
  return rects;
}
