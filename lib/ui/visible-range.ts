/**
 * The vertical part of the screen where an element's surroundings can be seen:
 * not scrolled out of view, and not under a header that stays at the top.
 */
export function getVisibleRange(element: HTMLElement): { top: number; bottom: number } {
  let top = 0;
  let bottom = window.innerHeight;
  let outermost: HTMLElement | null = null;
  for (let el = element.parentElement; el; el = el.parentElement) {
    if (getComputedStyle(el).overflowY === "visible") continue;
    const rect = el.getBoundingClientRect();
    top = Math.max(top, rect.top);
    bottom = Math.min(bottom, rect.bottom);
    outermost = el;
    if (el.getAttribute("role") === "dialog") break;
  }
  for (const header of outermost?.querySelectorAll<HTMLElement>("[class*='sticky']") ?? []) {
    if (getComputedStyle(header).position !== "sticky" || header.contains(element)) continue;
    const rect = header.getBoundingClientRect();
    if (rect.height > 0 && rect.top <= top + 2 && rect.bottom > top) top = rect.bottom;
  }
  return { top, bottom };
}
