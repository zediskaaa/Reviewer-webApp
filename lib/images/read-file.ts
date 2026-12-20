import { MAX_RAW_UPLOAD_BYTES, detectImageMimeFromMagicBytes, formatLimitBytes } from "@/lib/images/config";

export class ImageFileReadError extends Error {
  constructor() {
    super("This file is no longer available. Select it again from Photos or Files.");
    this.name = "ImageFileReadError";
  }
}

function checkAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException("File selection cancelled.", "AbortError");
}

/** Read a native/provider-backed file before its picker permission is released.
 * FileReader covers mobile providers that cannot service Blob.arrayBuffer(). */
export async function readImageFileBytes(file: Blob, signal?: AbortSignal): Promise<ArrayBuffer> {
  checkAborted(signal);
  try {
    const bytes = await file.arrayBuffer();
    checkAborted(signal);
    return bytes;
  } catch {
    checkAborted(signal);
  }
  if (typeof FileReader === "undefined") throw new ImageFileReadError();
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    const cleanup = () => signal?.removeEventListener("abort", abort);
    const abort = () => { cleanup(); reader.abort(); reject(new DOMException("File selection cancelled.", "AbortError")); };
    reader.onload = () => {
      cleanup();
      if (signal?.aborted) { reject(new DOMException("File selection cancelled.", "AbortError")); return; }
      if (reader.result instanceof ArrayBuffer) resolve(reader.result);
      else reject(new ImageFileReadError());
    };
    reader.onerror = () => { cleanup(); reject(new ImageFileReadError()); };
    reader.onabort = () => { cleanup(); reject(new DOMException("File selection cancelled.", "AbortError")); };
    signal?.addEventListener("abort", abort, { once: true });
    try { reader.readAsArrayBuffer(file); }
    catch { cleanup(); reject(new ImageFileReadError()); }
  });
}

/** Detach queued uploads from temporary Android/iOS file-provider handles. */
export async function materializeImageFile(file: File, signal?: AbortSignal): Promise<File> {
  if (file.size <= 0) throw new Error("The selected image file is empty.");
  if (file.size > MAX_RAW_UPLOAD_BYTES) throw new Error(`Choose an image under ${formatLimitBytes(MAX_RAW_UPLOAD_BYTES)}.`);
  const bytes = await readImageFileBytes(file, signal);
  checkAborted(signal);
  if (bytes.byteLength !== file.size) throw new ImageFileReadError();
  const mime = detectImageMimeFromMagicBytes(new Uint8Array(bytes, 0, Math.min(16, bytes.byteLength)));
  if (!mime) throw new Error("Unsupported file format. Select a JPEG, PNG, or WebP image.");
  return new File([bytes], file.name, { type: mime, lastModified: file.lastModified });
}
