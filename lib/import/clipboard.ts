/**
 * Cross-platform clipboard & file export utilities engineered for iOS Safari,
 * iPadOS Safari, Android Chrome, Android Capacitor WebView, and desktop browsers.
 * Never throws unhandled permission errors when browser APIs are restricted.
 */

export interface CopyResult {
  ok: boolean;
  method: "clipboard-api" | "exec-command" | "blocked";
}

export interface ReadClipboardResult {
  ok: boolean;
  text: string;
  restricted: boolean;
}

export async function copyTextWithFallback(text: string): Promise<CopyResult> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { ok: false, method: "blocked" };
  }

  // 1. Modern async Clipboard API (preferred on HTTPS & modern Safari/Chrome)
  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return { ok: true, method: "clipboard-api" };
    } catch {
      // Fall through to iOS/WebView-compatible selection copy
    }
  }

  // 2. iOS Safari & Android WebView fallback via offscreen 16px readonly textarea
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.setAttribute("aria-hidden", "true");
    textarea.style.position = "fixed";
    textarea.style.top = "0";
    textarea.style.left = "-9999px";
    textarea.style.width = "1px";
    textarea.style.height = "1px";
    textarea.style.opacity = "0";
    // 16px prevents iOS Safari from zooming when focusing the temporary node
    textarea.style.fontSize = "16px";

    document.body.appendChild(textarea);

    const activeElement = document.activeElement as HTMLElement | null;
    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, text.length);

    const copied = document.execCommand("copy");
    document.body.removeChild(textarea);

    if (activeElement && typeof activeElement.focus === "function") {
      activeElement.focus({ preventScroll: true });
    }

    if (copied) {
      return { ok: true, method: "exec-command" };
    }
  } catch {
    // Fall through to manual copy instruction
  }

  return { ok: false, method: "blocked" };
}

export async function readClipboardTextWithFallback(): Promise<ReadClipboardResult> {
  if (
    typeof navigator === "undefined" ||
    !navigator.clipboard ||
    typeof navigator.clipboard.readText !== "function"
  ) {
    return { ok: false, text: "", restricted: true };
  }

  try {
    const text = await navigator.clipboard.readText();
    return { ok: true, text: text ?? "", restricted: false };
  } catch {
    // iOS Safari, Firefox, and locked Android WebViews restrict programmatic readText
    return { ok: false, text: "", restricted: true };
  }
}

export interface ExportTextFileResult {
  ok: boolean;
  method: "download" | "share" | "copy-fallback";
}

/**
 * Exports a sample JSON/TXT file cleanly across desktop browsers, iOS Safari,
 * Android Chrome, and Android Capacitor WebView (using Web Share API or clipboard
 * fallback when blob downloads are restricted).
 */
export async function exportTextFileWithFallback(
  filename: string,
  content: string,
  mimeType: string
): Promise<ExportTextFileResult> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { ok: false, method: "copy-fallback" };
  }

  const isCapacitorNative = Boolean(
    (
      window as Window & {
        Capacitor?: { isNativePlatform?: () => boolean };
      }
    ).Capacitor?.isNativePlatform?.()
  );

  // On native Android WebView (where `<a download>` on blob URLs is often ignored),
  // try the native share sheet first if File sharing is supported, then clipboard copy.
  if (
    isCapacitorNative &&
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof File === "function"
  ) {
    try {
      const file = new File([content], filename, { type: mimeType });
      if (
        typeof navigator.canShare !== "function" ||
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: filename,
          files: [file],
        });
        return { ok: true, method: "share" };
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return { ok: false, method: "share" };
      }
      // Fall through to standard anchor / copy fallback
    }
  }

  if (!isCapacitorNative) {
    try {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      anchor.rel = "noopener";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      // Delay revoke slightly for iOS Safari / Android Chrome download handoff
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      return { ok: true, method: "download" };
    } catch {
      // Fall through to copy fallback
    }
  }

  const copied = await copyTextWithFallback(content);
  return { ok: copied.ok, method: "copy-fallback" };
}
